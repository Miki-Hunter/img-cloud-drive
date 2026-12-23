import { check, id, name, hidden, paged, superOnly } from './core.js'

export async function settings({ db, env }) {
  const rows = await db.all('SELECT key,value FROM settings')
  const data = Object.fromEntries(rows.map((r) => [r.key, r.value]))
  if (env.TG_BOT_TOKEN) data.tg_bot_token = env.TG_BOT_TOKEN
  if (env.TG_CHAT_ID) data.tg_chat_id = env.TG_CHAT_ID
  data.max_file_size = String(Math.min(Number(data.max_file_size) || 50, env.local ? 50 : 20))
  return data
}

const publicKeys = [
  'site_name',
  'site_logo',
  'site_description',
  'github_url',
  'footer_text',
  'allow_anonymous_upload',
  'allow_register',
  'language',
  'max_file_size',
  'default_private',
]
export async function manageSettings(ctx) {
  const { db, env, body, user, method, path } = ctx
  const data = await settings(ctx)
  if (path === '/settings') return Object.fromEntries(publicKeys.map((k) => [k, data[k]]))
  superOnly(user)
  if (method === 'GET') {
    const { tg_bot_token, ...rest } = data
    return {
      ...rest,
      tg_bot_token_masked: tg_bot_token ? '••••••••' : '',
      token_env: !!env.TG_BOT_TOKEN,
      chat_env: !!env.TG_CHAT_ID,
      size_limit: env.local ? 50 : 20,
    }
  }
  const entries = Object.entries(body).filter(([k, v]) => {
    if (k === 'tg_bot_token') return !!v && !env.TG_BOT_TOKEN
    if (k === 'tg_chat_id') return !env.TG_CHAT_ID
    return publicKeys.includes(k) || k === 'tg_enabled'
  })
  for (const [k, v] of entries) {
    check(['number', 'string'].includes(typeof v) && String(v).length <= 1024)
    if (k === 'max_file_size')
      check(Number.isInteger(+v) && +v >= 1 && +v <= (env.local ? 50 : 20), '超出文件大小限制')
    if (k === 'github_url' && v) check(/^https?:\/\//i.test(v), '请输入有效网址')
    if (k === 'site_name') check(String(v).trim(), '站点名称不能为空')
    data[k] = String(v)
  }
  check(data.tg_enabled !== '1' || (data.tg_bot_token && data.tg_chat_id), '请填写 Telegram 配置')
  if (entries.length)
    await db.batch(
      entries.map(([k, v]) =>
        db.stmt(
          `INSERT INTO settings(key,value) VALUES(?,?)
    ON CONFLICT(key) DO UPDATE SET value=excluded.value,updated_at=datetime('now')`,
          k,
          String(v),
        ),
      ),
    )
  return { success: true }
}

export async function folders(ctx, match) {
  const { db, query, path, user, method, body } = ctx
  const isAdmin = !!user
  const fid = match && id(match[1])
  const scope = isAdmin ? '1' : `f.id NOT IN (${hidden})`
  if (method === 'GET') {
    if (fid) {
      const folder = await db.one(`SELECT * FROM folders f WHERE f.id=? AND ${scope}`, fid)
      check(folder, '文件夹不存在', 404)
      if (path.endsWith('/breadcrumb')) {
        const crumbs = [],
          visited = new Set()
        let node = folder
        while (node && !visited.has(node.id)) {
          visited.add(node.id)
          crumbs.unshift({ id: node.id, name: node.name })
          node =
            node.parent_id &&
            (await db.one('SELECT id,name,parent_id FROM folders WHERE id=?', node.parent_id))
        }
        return crumbs
      }
      const parent =
        folder.parent_id && (await db.one('SELECT id,name FROM folders WHERE id=?', folder.parent_id))
      return { ...folder, parent }
    }
    const filter = path === '/folders'
    const rows = await db.all(
      `SELECT f.*,
        CASE WHEN f.id IN (${hidden}) THEN 1 ELSE 0 END AS hidden,
        (SELECT COUNT(*) FROM files WHERE folder_id=f.id ${isAdmin ? '' : 'AND is_private=0'}) file_count
        FROM folders f WHERE f.name!='root' AND ${scope} ${filter ? 'AND f.parent_id IS ?' : ''} ORDER BY f.name COLLATE NOCASE`,
      ...(filter ? [query.parent_id ? id(query.parent_id) : null] : []),
    )
    if (path !== '/folders/tree') return rows
    const map = new Map(rows.map((r) => [r.id, { ...r, children: [] }]))
    const roots = []
    for (const node of map.values()) (map.get(node.parent_id)?.children || roots).push(node)
    return roots
  }
  check(user, '请先登录', 401)
  const folder = fid && (await db.one("SELECT * FROM folders WHERE id=? AND name!='root'", fid))
  if (fid) check(folder, '文件夹不存在', 404)
  if (method === 'DELETE') {
    const r = await db.run(
      'DELETE FROM folders WHERE id=? AND NOT EXISTS(SELECT 1 FROM files WHERE folder_id=?) AND NOT EXISTS(SELECT 1 FROM folders WHERE parent_id=?)',
      fid,
      fid,
      fid,
    )
    check(r.meta.changes, '文件夹非空')
  } else if (path.endsWith('/private')) {
    await db.run('UPDATE folders SET is_private=? WHERE id=?', body.is_private ? 1 : 0, fid)
  } else {
    const title = name(body.name)
    check(title !== 'root', 'root 为保留名称')
    const parent = folder ? folder.parent_id : body.parent_id ? id(body.parent_id) : null
    if (parent)
      check(
        await db.one("SELECT id FROM folders WHERE id=? AND name!='root'", parent),
        '父文件夹不存在',
        404,
      )
    const unique = 'NOT EXISTS (SELECT 1 FROM folders WHERE name=? AND parent_id IS ? AND id!=?)'
    const r = folder
      ? await db.run(
          `UPDATE folders SET name=? WHERE id=? AND ${unique}`,
          title,
          fid,
          title,
          parent,
          fid,
        )
      : await db.run(
          `INSERT INTO folders(name,parent_id,is_private,description) SELECT ?,?,?,? WHERE ${unique}`,
          title,
          parent,
          body.is_private ? 1 : 0,
          String(body.description || '').slice(0, 512),
          title,
          parent,
          0,
        )
    check(r.meta.changes, '同级目录已存在同名文件夹', 409)
    return db.one('SELECT * FROM folders WHERE id=?', fid || r.meta.last_row_id)
  }
  return { success: true }
}

export async function dashboard({ db, env }) {
  const [counts, weekly, types] = await db.batch([
    db.stmt(`SELECT count(*) AS totalFiles,coalesce(sum(size),0) AS totalSize,
      (SELECT count(*) FROM users) AS totalUsers,(SELECT count(*) FROM folders WHERE name!='root') AS totalFolders,
      count(CASE WHEN tg_file_id!='' THEN 1 END) AS synced FROM files`),
    db.stmt(`SELECT date(created_at,'+8 hours') AS date,count(*) AS count,sum(file_size) AS bytes FROM upload_logs
      WHERE created_at>=datetime('now','+8 hours','start of day','-6 days','-8 hours') GROUP BY date ORDER BY date`),
    db.stmt(`SELECT CASE WHEN mime_type LIKE 'image/%' THEN 'image' WHEN mime_type LIKE 'video/%' THEN 'video'
      WHEN mime_type LIKE 'audio/%' THEN 'audio' ELSE 'other' END AS type, count(*) AS count FROM files GROUP BY type ORDER BY count DESC`),
  ])
  const days = Array.from({ length: 7 }, (_, i) => {
    const date = new Date(Date.now() + 28800000 - (6 - i) * 86400000).toISOString().slice(0, 10)
    return weekly.results.find((r) => r.date === date) || { date, count: 0, bytes: 0 }
  })
  return {
    ...counts.results[0],
    todayUploads: days[6].count,
    todaySize: days[6].bytes,
    weeklyUploads: days,
    typeDistribution: types.results,
    storage: env.local ? 'SQLite' : 'D1',
  }
}

export function logs(ctx) {
  const { ip = '', username = '' } = ctx.query
  return paged(ctx, 'logs', {
    from: 'upload_logs l',
    fields: 'l.*,fo.name AS folder_name',
    joins: 'LEFT JOIN folders fo ON l.folder_id=fo.id',
    where: "coalesce(l.uploader_ip,'') LIKE ? AND coalesce(l.username,'') LIKE ?",
    params: ['%' + ip + '%', '%' + username + '%'],
    order: 'l.created_at DESC,l.id DESC',
  })
}
