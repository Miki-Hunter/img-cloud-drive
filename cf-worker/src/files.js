import { check, id, name, hidden, visible, fileFields, links, paged, superOnly } from './core.js'
import { settings } from './management.js'

export async function list(ctx) {
  const { query: q, user, origin, path } = ctx
  const where = [user ? '1' : visible],
    params = []
  const keyword = (q.q || q.keyword || '').trim()
  if (keyword) {
    where.push('(instr(lower(f.original_name),lower(?)) OR instr(lower(f.name),lower(?)))')
    params.push(keyword, keyword)
  } else if (path === '/files/search') where.push('0')
  if (q.folder_id === 'root') where.push('f.folder_id IS NULL')
  else if (q.folder_id) {
    where.push('f.folder_id=?')
    params.push(id(q.folder_id))
  }
  if (['image', 'video', 'audio'].includes(q.type)) {
    where.push('f.mime_type LIKE ?')
    params.push(q.type + '/%')
  }
  if (q.type === 'other')
    where.push(
      "f.mime_type NOT LIKE 'image/%' AND f.mime_type NOT LIKE 'video/%' AND f.mime_type NOT LIKE 'audio/%'",
    )
  if (user && q.visibility === 'private') where.push(`NOT (${visible})`)
  if (user && q.visibility === 'public') where.push(visible)
  const field =
    q.sort === 'name' ? 'original_name COLLATE NOCASE' : q.sort === 'size' ? 'size' : 'created_at'
  const order = q.order === 'asc' ? 'ASC' : 'DESC'
  const result = await paged(ctx, 'files', {
    from: 'files f',
    fields:
      fileFields +
      `,fo.name AS folder_name${user ? ",u.username AS uploader_username,u.nickname AS uploader_name,f.is_private AS own_private, f.tg_file_id!='' AS tg_synced" : ''}`,
    joins:
      'LEFT JOIN folders fo ON fo.id=f.folder_id' +
      (user ? ' LEFT JOIN users u ON u.id=f.uploader_id' : ''),
    where: where.join(' AND '),
    params,
    order: `f.${field} ${order}, f.id ${order}`,
  })
  result.files = result.files.map((f) => links(f, origin))
  return result
}

// Only use identifiers returned together by sendDocument, never client-supplied message IDs.
function telegramLocation(path) {
  if (path?.startsWith('tg-thumb:')) return { thumbnail: path.slice(9) }
  if (!path?.startsWith('tg-msg:')) return {}
  const [chat, message, thumbnail] = path.slice(7).split(':')
  return { chat, message, thumbnail }
}

async function deleteTelegramCopy(ctx, fileId) {
  superOnly(ctx.user)
  check(!ctx.env.local, '仅支持云端文件', 409)
  const file = await ctx.db.one('SELECT storage_path FROM files WHERE id=?', fileId)
  check(file, '文件不存在', 404)
  const { chat, message } = telegramLocation(file.storage_path)
  check(
    /^-?[1-9]\d*$/.test(chat) && /^[1-9]\d*$/.test(message),
    '缺少 Telegram 消息定位信息，未删除',
    409,
  )
  const token = (await settings(ctx)).tg_bot_token
  check(token, '未配置 Telegram', 503)
  const removed = await tg(
    token,
    'deleteMessage',
    new URLSearchParams({ chat_id: chat, message_id: message }),
  )
  check(removed === true, 'Telegram 未确认删除，已保留网盘记录', 502)
}

export async function modify(ctx, match) {
  const { db, body, method, path, env } = ctx
  if (match?.[2] === 'rename') {
    const r = await db.run('UPDATE files SET original_name=? WHERE id=?', name(body.name), id(match[1]))
    check(r.meta.changes, '文件不存在', 404)
    return { success: true }
  }
  const input = method === 'DELETE' ? [match[1]] : body.ids
  check(Array.isArray(input) && input.length > 0 && input.length <= 80, '请选择 1 至 80 个文件')
  const ids = [...new Set(input.map(id))]
  const placeholders = ids.map(() => '?').join(',')
  if (path.endsWith('/batch-update')) {
    let field, value
    if ('folder_id' in body) {
      field = 'folder_id'
      value = body.folder_id === null ? null : id(body.folder_id)
      if (value)
        check(
          await db.one("SELECT id FROM folders WHERE id=? AND name!='root'", value),
          '文件夹不存在',
          404,
        )
    } else {
      check([0, 1].includes(body.is_private))
      field = 'is_private'
      value = body.is_private
    }
    // Moving something out of a hidden folder must not publish it by accident.
    const retain =
      field === 'folder_id'
        ? `, is_private=CASE WHEN folder_id IN (${hidden}) THEN 1 ELSE is_private END`
        : ''
    const r = await db.run(
      `UPDATE files SET ${field}=?${retain} WHERE id IN (${placeholders})`,
      value,
      ...ids,
    )
    return { count: r.meta.changes }
  }
  const deleteMessage = ctx.query.telegram === '1'
  if (deleteMessage) {
    check(method === 'DELETE', '仅支持单文件删除')
    await deleteTelegramCopy(ctx, ids[0])
  }
  const removed = await db.all(
    `DELETE FROM files WHERE id IN (${placeholders}) RETURNING storage_path`,
    ...ids,
  )
  if (method === 'DELETE') check(removed.length, '文件不存在', 404)
  const cleanup = env.local ? await env.local.remove(removed.map((f) => f.storage_path)) : 0
  return { count: removed.length, cleanup, telegram_deleted: deleteMessage }
}

const types = new Set([
  'image/jpeg',
  'image/png',
  'image/gif',
  'image/webp',
  'image/avif',
  'image/svg+xml',
  'image/bmp',
  'image/tiff',
  'application/pdf',
  'text/plain',
  'application/zip',
  'application/x-zip-compressed',
  'video/mp4',
  'video/webm',
  'audio/mpeg',
  'audio/ogg',
  'audio/wav',
])
async function tg(token, action, body) {
  try {
    const r = await fetch(`https://api.telegram.org/bot${token}/${action}`, {
      method: body ? 'POST' : 'GET',
      body,
      signal: AbortSignal.timeout(45000),
    })
    const data = await r.json()
    if (r.ok && data.ok) return data.result
  } catch {}
  check(false, 'Telegram 请求失败，请检查 Bot 配置及网络', 502)
}
export async function testTelegram(ctx) {
  superOnly(ctx.user)
  const config = await settings(ctx)
  const token = ctx.env.TG_BOT_TOKEN || ctx.body.tg_bot_token || config.tg_bot_token
  const chat = ctx.env.TG_CHAT_ID || ctx.body.tg_chat_id || config.tg_chat_id
  check(token && chat, '请填写 Bot Token 和 Chat ID')
  const bot = await tg(token, 'getMe')
  await tg(token, 'getChat', new URLSearchParams({ chat_id: chat }))
  return { success: true, bot: { username: bot.username } }
}
export async function upload(ctx) {
  const { db, request, origin, user, env } = ctx
  const ip = env.local?.ip || request.headers.get('CF-Connecting-IP') || ''
  const conf = await settings(ctx)
  check(user || conf.allow_anonymous_upload === '1', '暂未开放匿名上传', 403)
  const useTG = !!(conf.tg_enabled === '1' && conf.tg_bot_token && conf.tg_chat_id)
  check(env.local || useTG, '请先配置 Telegram 存储', 503)
  check(+request.headers.get('Content-Length') <= (env.local ? 101 : 21) * 1048576, '请求过大', 413)
  const fd = env.local
    ? await env.local.parse(+conf.max_file_size)
    : await request.formData().catch(() => check(false, '表单格式错误'))
  const files = fd.getAll('files')
  check(files.length > 0 && files.length <= 20, '请选择 1 至 20 个文件')
  const folder = fd.get('folder_id') ? id(fd.get('folder_id')) : null
  let privateFolder = false
  if (folder) {
    const f = await db.one(
      `SELECT id,id IN (${hidden}) AS hidden FROM folders WHERE id=? AND name!='root'`,
      folder,
    )
    check(f && (user || !f.hidden), '文件夹不存在', 404)
    privateFolder = !!f.hidden
  }
  if (!user) {
    const recent = await db.one(
      "SELECT count(*) AS n FROM files WHERE uploader_ip=? AND created_at>datetime('now','-1 hour')",
      ip,
    )
    check(recent.n + files.length <= 50, '上传过于频繁，请稍后再试', 429)
  }
  for (const file of files) {
    check(file.size && types.has(file.type), '文件为空或类型不支持', 415)
    check(file.size <= conf.max_file_size * 1048576, '文件过大', 413)
    name(file.name)
  }
  const priv = Number(
    (user ? (fd.get('is_private') ?? conf.default_private) : conf.default_private) === '1',
  )
  const staged = []
  const queries = []
  for (const file of files) {
    const ext = file.name.match(/\.[a-z0-9]{1,10}$/i)?.[0].toLowerCase() || ''
    const key = crypto.randomUUID() + ext
    let tgId = '',
      thumbnailId = '',
      messagePath = ''
    if (useTG) {
      const form = new FormData()
      form.set('chat_id', conf.tg_chat_id)
      // Otherwise Telegram can turn a WebP into a sticker instead of a document.
      form.set('disable_content_type_detection', 'true')
      form.set('document', file, file.name)
      try {
        const result = await tg(conf.tg_bot_token, 'sendDocument', form)
        tgId = result?.document?.file_id || ''
        thumbnailId = result?.document?.thumbnail?.file_id || ''
        if (result?.chat?.id && result.message_id) {
          messagePath = `tg-msg:${result.chat.id}:${result.message_id}:${thumbnailId}`
          if (!tgId) {
            // Never leave a converted message behind when this upload cannot be indexed.
            const target = new URLSearchParams({
              chat_id: result.chat.id,
              message_id: result.message_id,
            })
            await tg(conf.tg_bot_token, 'deleteMessage', target).catch(() => {
              console.warn('Could not remove converted Telegram upload', result.message_id)
            })
          }
        }
      } catch (e) {
        if (!env.local) throw e
      }
    }
    check(env.local || tgId, '文件未保存至 Telegram', 502)
    // D1 uses storage_path for the private Telegram locator. No schema migration is required.
    const path = env.local
      ? env.local.pathOf(file)
      : messagePath || (thumbnailId ? 'tg-thumb:' + thumbnailId : '')
    const uid = user?.id || null
    queries.push(
      db.stmt(
        `INSERT INTO files(name,original_name,storage_path,tg_file_id,size,mime_type,ext,folder_id,is_private,uploader_ip,uploader_id,created_at)
      VALUES(?,?,?,?,?,?,?,?,?,?,?,datetime('now'))`,
        key,
        file.name,
        path,
        tgId,
        file.size,
        file.type,
        ext,
        folder,
        priv,
        ip,
        uid,
      ),
    )
    queries.push(
      db.stmt(
        `INSERT INTO upload_logs(file_id,file_name,file_size,mime_type,folder_id,uploader_ip,uploader_id,username,user_agent,referer,created_at)
      SELECT id,original_name,size,mime_type,folder_id,uploader_ip,uploader_id,?,?,?,datetime('now') FROM files WHERE name=?`,
        user?.username || '',
        request.headers.get('User-Agent') || '',
        request.headers.get('Referer') || '',
        key,
      ),
    )
    staged.push({
      name: key,
      original_name: file.name,
      size: file.size,
      mime_type: file.type,
      tg_synced: !!tgId,
      is_private: Number(privateFolder || priv),
    })
  }
  const results = await db.batch(queries)
  env.local?.commit()
  return {
    files: staged.map((f, i) => links({ ...f, id: results[i * 2].meta.last_row_id }, origin)),
    count: staged.length,
    sync_failed: useTG && staged.some((f) => !f.tg_synced),
  }
}

// Telegram may label a WebP preview as .jpg and serve it as application/octet-stream.
// Only inspect Telegram-generated thumbnails. Original files are streamed unchanged.
function thumbnailType(bytes) {
  if (bytes[0] === 0xff && bytes[1] === 0xd8 && bytes[2] === 0xff) return 'image/jpeg'
  const signature = String.fromCharCode(...bytes.subarray(0, 12))
  if (signature.startsWith('RIFF') && signature.slice(8) === 'WEBP') return 'image/webp'
  if (signature.startsWith('\x89PNG\r\n\x1a\n')) return 'image/png'
  return 'application/octet-stream'
}

export async function read(ctx, match) {
  const { user, db, env, origin, request } = ctx
  const kind = match[2]
  const record = await db.one(
    `SELECT ${fileFields}, f.storage_path,f.tg_file_id FROM files f WHERE f.id=?${user ? '' : ' AND ' + visible}`,
    id(match[1]),
  )
  check(record, '文件不存在', 404)
  const { storage_path, tg_file_id, ...file } = record
  if (!kind) return links(file, origin)
  const headers = new Headers({
    'Content-Type': types.has(file.mime_type) ? file.mime_type : 'application/octet-stream',
    'Cache-Control': file.is_private ? 'private, no-store' : 'no-cache, must-revalidate',
    'Content-Security-Policy': "default-src 'none'; style-src 'unsafe-inline'; sandbox",
    'X-Content-Type-Options': 'nosniff',
    'Content-Disposition': `${kind === 'download' ? 'attachment' : 'inline'}; filename*=UTF-8''${encodeURIComponent(file.original_name)}`,
  })
  if (env.local && storage_path) {
    const local = await env.local.read(storage_path, kind, file, headers, request)
    if (local) return local
  }
  check(tg_file_id, '文件不可用', 404)
  const thumb = kind === 'thumbnail' && telegramLocation(storage_path).thumbnail
  const tag = `"tg-${file.id}-${file.size}-${thumb ? 'thumb2' : 'original'}"`
  headers.set('ETag', tag)
  if (!file.is_private && request.headers.get('If-None-Match') === tag)
    return new Response(null, { status: 304, headers })
  const token =
    env.TG_BOT_TOKEN || (await db.one("SELECT value FROM settings WHERE key='tg_bot_token'"))?.value
  check(token, '未配置 Telegram', 503)
  const getInfo = (file_id) => tg(token, 'getFile', new URLSearchParams({ file_id }))
  let info = thumb && (await getInfo(thumb).catch(() => null))
  const preview = !!info?.file_path
  if (!preview) info = await getInfo(tg_file_id)
  check(info.file_path, '文件不可用', 502)
  const remote = await fetch(`https://api.telegram.org/file/bot${token}/${info.file_path}`, {
    signal: AbortSignal.timeout(60000),
    headers: !preview && request.headers.has('Range') ? { Range: request.headers.get('Range') } : {},
  })
  check(remote.ok, 'Telegram 文件读取失败', 502)
  if (preview) {
    const bytes = new Uint8Array(await remote.arrayBuffer())
    headers.set('Content-Type', thumbnailType(bytes))
    return new Response(bytes, { headers })
  }
  for (const key of ['Content-Range', 'Accept-Ranges'])
    if (remote.headers.has(key)) headers.set(key, remote.headers.get(key))
  return new Response(remote.body, { status: remote.status, headers })
}
