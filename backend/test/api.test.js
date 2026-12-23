import test from 'node:test'
import assert from 'node:assert/strict'
import { mkdtemp, rm, readdir } from 'node:fs/promises'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import sharp from 'sharp'
import { createApp } from '../src/index.js'
import { handle } from '../../cf-worker/src/index.js'

const password = 'for-testing-only'
async function fixture(t) {
  const dir = await mkdtemp(join(tmpdir(), 'drive-test-'))
  const options = {
    ADMIN_PASSWORD: password,
    JWT_SECRET: crypto.randomUUID(),
    DB_PATH: join(dir, 'test.db'),
    UPLOAD_DIR: join(dir, 'uploads'),
  }
  const { app, DB } = createApp(options)
  const server = app.listen(0, '127.0.0.1')
  await new Promise((ok) => server.once('listening', ok))
  t.after(async () => {
    await new Promise((ok) => server.close(ok))
    DB.close()
    await rm(dir, { recursive: true, force: true })
  })
  const origin = 'http://127.0.0.1:' + server.address().port + '/api'
  const request = async (path, method = 'GET', body, token, status = 200) => {
    const headers = token ? { Authorization: 'Bearer ' + token } : {}
    if (body && !(body instanceof FormData)) {
      body = JSON.stringify(body)
      headers['Content-Type'] = 'application/json'
    }
    const res = await fetch(origin + path, { method, headers, body })
    if (res.status !== status) assert.fail(path + ' ' + res.status + ' ' + (await res.text()))
    return res.headers.get('Content-Type')?.includes('application/json') ? res.json() : res
  }
  const { token } = await request('/auth/admin/login', 'POST', { username: 'admin', password })
  const post = (path, body) => request(path, 'POST', body, token)
  const put = (path, body) => request(path, 'PUT', body, token)
  const get = (path) => request(path, 'GET', null, token)
  return { request, token, post, put, get, DB, options }
}
async function form(folder) {
  const fd = new FormData()
  fd.set(
    'files',
    new Blob(
      [
        await sharp({ create: { width: 900, height: 500, channels: 3, background: 'red' } })
          .png()
          .toBuffer(),
      ],
      { type: 'image/png' },
    ),
    '云端.png',
  )
  if (folder) fd.set('folder_id', folder)
  return fd
}

test('nested privacy protects all URLs and follows moves', async (t) => {
  const { request, token, post, get, put } = await fixture(t)
  await request('/files/upload', 'POST', await form(), null, 403)
  await request('/folders', 'POST', { name: 'private' }, null, 401)
  const root = await post('/folders', { name: 'private', is_private: 1 })
  const folder = await post('/folders', { name: 'child', parent_id: root.id })
  const {
    files: [f],
  } = await post('/files/upload', await form(folder.id))
  assert.equal(f.original_name, '云端.png')
  for (const path of ['/files?admin=1', '/files/search?q=云'])
    assert.equal((await request(path)).files.length, 0)
  assert.equal((await request('/all-folders?admin=1')).length, 0)
  for (const suffix of ['', '/raw', '/thumbnail', '/download'])
    await request('/files/' + f.id + suffix, 'GET', null, null, 404)
  const thumb = await get('/files/' + f.id + '/thumbnail')
  assert.equal(thumb.headers.get('Content-Type'), 'image/webp')
  assert.equal((await sharp(await thumb.arrayBuffer()).metadata()).width, 560)
  await post('/admin/files/batch-update', { ids: [f.id], folder_id: null })
  assert.equal((await request('/files')).files.length, 0)
  await post('/admin/files/batch-update', { ids: [f.id], is_private: 0 })
  await put('/admin/files/' + f.id + '/rename', { name: 'new.png' })
  const { files } = await request('/files/search?q=new')
  assert.equal(files.length, 1)
  for (const k of ['storage_path', 'tg_file_id', 'uploader_ip']) assert.ok(!(k in files[0]))
  assert.equal((await get('/admin/dashboard')).todayUploads, 1)
  assert.equal((await get('/admin/logs')).logs[0].username, 'admin')
  await request('/admin/files/batch-delete', 'POST', { ids: [-1] }, token, 400)
  assert.equal((await post('/admin/files/batch-delete', { ids: [f.id, f.id, 999] })).count, 1)
  await request('/files/' + f.id + '/raw', 'GET', null, null, 404)
})

test('disabled accounts, secret masking, settings validation and bounded queries', async (t) => {
  const { request, token, post, get, put } = await fixture(t)
  await post('/admin/users', { username: 'viewer', password })
  const other = await request('/auth/admin/login', 'POST', { username: 'viewer', password })
  await request('/admin/settings', 'GET', null, other.token, 403)
  await put('/admin/users/' + other.user.id + '/status', { status: 0 })
  await request('/admin/dashboard', 'GET', null, other.token, 401)
  await request('/auth/admin/login', 'POST', { username: 'viewer', password }, null, 401)
  await put('/admin/settings', { tg_bot_token: 'fake', tg_chat_id: 'fake' })
  await put('/admin/settings', { tg_bot_token: '', site_name: 'Test' })
  assert.ok((await get('/admin/settings')).tg_bot_token_masked)
  assert.equal((await get('/admin/settings')).tg_bot_token, undefined)
  assert.equal((await request('/settings')).tg_chat_id, undefined)
  await request('/admin/settings', 'PUT', { max_file_size: 100 }, token, 400)
  await request('/files?page_size=-1', 'GET', null, null, 400)
  assert.equal((await request('/files?page_size=900')).pagination.page_size, 80)
  await put('/admin/users/1/password', { password: 'changed-password' })
  await request('/admin/dashboard', 'GET', null, token, 401)
  await request('/auth/admin/login', 'POST', { username: 'admin', password }, null, 401)
})

test('upload and log roll back as a unit and remove staging files', async (t) => {
  const { DB, request, token, options } = await fixture(t)
  DB.prepare(
    "CREATE TRIGGER fail BEFORE INSERT ON upload_logs BEGIN SELECT RAISE(ABORT,'test'); END",
  ).run()
  await request('/files/upload', 'POST', await form(), token, 500)
  assert.equal((await request('/files')).pagination.total, 0)
  assert.equal((await readdir(options.UPLOAD_DIR, { recursive: true })).length, 1)
})

test('anonymous uploads follow server settings and validate the destination', async (t) => {
  const { request, put, post } = await fixture(t)
  await put('/admin/settings', { allow_anonymous_upload: '1', max_file_size: 1, default_private: '1' })
  const folder = await post('/folders', { name: 'staff', is_private: 1 })
  await request('/files/upload', 'POST', await form(folder.id), null, 404)
  const large = new FormData()
  large.set('files', new Blob([new Uint8Array(1048577)], { type: 'image/jpeg' }), 'large.jpg')
  await request('/files/upload', 'POST', large, null, 413)
  const fd = await form()
  fd.set('is_private', '0')
  const {
    files: [f],
  } = await request('/files/upload', 'POST', fd)
  assert.equal(f.is_private, 1)
  await request('/files/' + f.id + '/raw', 'GET', null, null, 404)
})

test('parallel uploads have unique IDs, matching logs and deterministic pagination', async (t) => {
  const { post, get, request } = await fixture(t)
  const uploads = await Promise.all(
    Array.from({ length: 18 }, async () => post('/files/upload', await form())),
  )
  const ids = new Set(uploads.map((r) => r.files[0].id))
  assert.equal(ids.size, 18)
  const logs = await get('/admin/logs')
  assert.deepEqual(new Set(logs.logs.map((l) => l.file_id)), ids)
  const pages = await Promise.all(
    [1, 2, 3].map((i) => request('/files?sort=name&page_size=6&page=' + i)),
  )
  const sorted = pages.flatMap((p) => p.files.map((f) => f.id))
  assert.deepEqual(
    sorted,
    [...ids].sort((a, b) => b - a),
  )
  const updated = await post('/admin/files/batch-update', { ids: sorted, is_private: 1 })
  assert.equal(updated.count, 18)
  assert.equal((await request('/files')).pagination.total, 0)
})

test('edge storage refuses missing configuration and Telegram failures', async (t) => {
  const { DB, options, token, put } = await fixture(t)
  const edge = async () =>
    handle(
      new Request('https://example.test/api/files/upload', {
        method: 'POST',
        headers: { Authorization: 'Bearer ' + token },
        body: await form(),
      }),
      { DB, JWT_SECRET: options.JWT_SECRET },
    )
  assert.equal((await edge()).status, 503)
  await put('/admin/settings', { tg_enabled: '1', tg_bot_token: 'fake', tg_chat_id: 'fake' })
  t.mock.method(globalThis, 'fetch', async () => Response.json({ ok: false }))
  assert.equal((await edge()).status, 502)
  assert.equal(DB.prepare('SELECT count(*) n FROM files').first().n, 0)
})
