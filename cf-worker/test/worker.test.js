import { Miniflare, convertV4MiniflareOptions } from 'miniflare'
import { test } from 'node:test'
import assert from 'node:assert/strict'
import { readFile } from 'node:fs/promises'
import { createHash } from 'node:crypto'

test('Worker + D1: bootstrap, legacy migration, Telegram, privacy and admin calls', async (t) => {
  const bindings = {
    ADMIN_PASSWORD: 'first-login',
    JWT_SECRET: crypto.randomUUID(),
    TG_BOT_TOKEN: 'fake',
    TG_CHAT_ID: 'mock',
  }
  const removals = []
  let rejectDelete = true
  let convertToSticker = false
  const detectionFlags = []
  const mf = new Miniflare(
    convertV4MiniflareOptions({
      modules: ['index', 'core', 'auth', 'management', 'files'].map((file) => ({
        type: 'ESModule',
        path: 'src/' + file + '.js',
      })),
      compatibilityDate: '2026-06-07',
      d1Databases: ['DB'],
      bindings,
      outboundService: async (req) => {
        const url = new URL(req.url)
        if (url.hostname !== 'api.telegram.org') return new Response(null, { status: 404 })
        if (url.pathname.endsWith('/sendDocument')) {
          const data = await req.formData()
          detectionFlags.push(data.get('disable_content_type_detection'))
          if (convertToSticker)
            return Response.json({
              ok: true,
              result: { chat: { id: -12345 }, message_id: 68, sticker: { file_id: 'converted' } },
            })
          return Response.json({
            ok: true,
            result: {
              chat: { id: -12345 },
              message_id: 67,
              document: { file_id: 'original', thumbnail: { file_id: 'small' } },
            },
          })
        }
        if (url.pathname.endsWith('/deleteMessage')) {
          removals.push(Object.fromEntries(await req.formData()))
          return Response.json({ ok: !rejectDelete, result: !rejectDelete })
        }
        if (url.pathname.endsWith('/getFile'))
          return Response.json({
            ok: true,
            result: { file_path: (await req.formData()).get('file_id') },
          })
        if (url.pathname.endsWith('/small')) return new Response('RIFF1234WEBP')
        return new Response(url.pathname.split('/').at(-1))
      },
    }),
  )
  t.after(() => mf.dispose())
  const db = await mf.getD1Database('DB')
  const schema = await readFile('schema.sql', 'utf8')
  for (const sql of schema
    .replace(/--.*$/gm, '')
    .split(';')
    .filter((s) => s.trim()))
    await db.prepare(sql.trim()).run()
  const hash = 'sha256$' + createHash('sha256').update('legacy-pass').digest('base64')
  await db.prepare("INSERT INTO users(username,password,role) VALUES('old',?,'admin')").bind(hash).run()
  let token = ''
  async function request(path, method = 'GET', body, status = 200, auth = true) {
    const headers = auth && token ? { Authorization: 'Bearer ' + token } : {}
    if (body && !(body instanceof FormData)) {
      body = JSON.stringify(body)
      headers['Content-Type'] = 'application/json'
    }
    if (body instanceof FormData) {
      const serialized = new Response(body)
      headers['Content-Type'] = serialized.headers.get('content-type')
      body = await serialized.arrayBuffer()
    }
    const r = await mf.dispatchFetch('https://drive.example/api' + path, { method, headers, body })
    const text = await r.text()
    assert.equal(r.status, status, path + ' ' + text.slice(0, 200))
    return r.headers.get('Content-Type')?.includes('application/json') ? JSON.parse(text) : text
  }
  await request('/auth/admin/login', 'POST', { username: 'old', password: 'legacy-pass' })
  assert.equal(
    (await db.prepare("SELECT password FROM users WHERE username='old'").first()).password.startsWith(
      'pbkdf2$',
    ),
    true,
  )
  token = (
    await request('/auth/admin/login', 'POST', { username: 'admin', password: bindings.ADMIN_PASSWORD })
  ).token
  assert.equal((await request('/auth/me')).role, 'super_admin')
  assert.equal((await request('/settings')).max_file_size, '20')
  await request('/admin/settings', 'PUT', { tg_enabled: '1' })
  const parent = await request('/folders', 'POST', { name: '示例' })
  const fd = new FormData()
  fd.set('folder_id', parent.id)
  fd.set('files', new Blob(['abc'], { type: 'image/png' }), 'sample.png')
  const {
    files: [file],
  } = await request('/files/upload', 'POST', fd)
  assert.ok(file.id)
  assert.equal((await request('/files?folder_id=' + parent.id)).pagination.total, 1)
  assert.equal((await request('/admin/logs')).logs[0].file_id, file.id)
  assert.equal((await request('/admin/dashboard')).totalFiles, 1)
  assert.equal(await request('/files/' + file.id + '/raw'), 'original')
  const thumb = await mf.dispatchFetch('https://drive.example/api/files/' + file.id + '/thumbnail')
  assert.equal(thumb.headers.get('content-type'), 'image/webp')
  assert.equal(await thumb.text(), 'RIFF1234WEBP')
  await request('/admin/folders/' + parent.id + '/private', 'PUT', { is_private: true })
  await request('/files/' + file.id + '/raw', 'GET', null, 404, false)
  assert.equal((await request('/files?admin=1', 'GET', null, 200, false)).pagination.total, 0)
  assert.equal((await request('/admin/files?visibility=private')).pagination.total, 1)
  assert.equal((await request('/admin/files/batch-delete', 'POST', { ids: [file.id] })).count, 1)
  assert.equal(removals.length, 0)
  const {
    files: [second],
  } = await request('/files/upload', 'POST', fd)
  const del = '/admin/files/' + second.id + '?telegram=1'
  const rootToken = token
  token = (await request('/auth/admin/login', 'POST', { username: 'old', password: 'legacy-pass' }))
    .token
  await request(del, 'DELETE', null, 403)
  token = rootToken
  assert.equal(removals.length, 0)
  await request(del, 'DELETE', null, 502)
  assert.equal((await request('/files/' + second.id)).id, second.id)
  assert.equal((await request('/files/' + second.id)).storage_path, undefined)
  rejectDelete = false
  assert.equal((await request(del, 'DELETE')).telegram_deleted, true)
  assert.deepEqual(removals, [
    { chat_id: '-12345', message_id: '67' },
    { chat_id: '-12345', message_id: '67' },
  ])
  await request('/files/' + second.id, 'GET', null, 404)
  const {
    files: [legacy],
  } = await request('/files/upload', 'POST', fd)
  await db.prepare("UPDATE files SET storage_path='tg-thumb:small' WHERE id=?").bind(legacy.id).run()
  assert.equal(await request('/files/' + legacy.id + '/thumbnail'), 'RIFF1234WEBP')
  await request('/admin/files/' + legacy.id + '?telegram=1', 'DELETE', null, 409)
  await request('/admin/files/' + legacy.id, 'DELETE')
  assert.equal(removals.length, 2)
  fd.set('files', new Blob(['webp'], { type: 'image/webp' }), 'sample.webp')
  convertToSticker = true
  await request('/files/upload', 'POST', fd, 502)
  assert.deepEqual(removals.at(-1), { chat_id: '-12345', message_id: '68' })
  assert.ok(detectionFlags.length > 0 && detectionFlags.every((flag) => flag === 'true'))
  assert.equal((await request('/admin/files')).pagination.total, 0)
  await request('/admin/folders/' + parent.id, 'DELETE')
})
