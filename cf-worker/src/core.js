export class ApiError extends Error {
  constructor(status, message) {
    super(message)
    this.status = status
  }
}
export function check(ok, message = '参数错误', status = 400) {
  if (!ok) throw new ApiError(status, message)
}
export function json(data, status = 200) {
  return Response.json(data, { status, headers: { 'Cache-Control': 'no-store' } })
}
export function id(value) {
  const n = Number(value)
  check(Number.isSafeInteger(n) && n > 0, '无效的 ID')
  return n
}
export function name(value) {
  check(
    typeof value === 'string' && value.trim() && value.length <= 255 && !/[\x00-\x1f\\/]/.test(value),
    '名称无效',
  )
  return value.trim()
}
export function dbFor(db) {
  function stmt(sql, ...args) {
    const q = db.prepare(sql)
    return args.length ? q.bind(...args) : q
  }
  return {
    stmt,
    one: (...args) => stmt(...args).first(),
    run: (...args) => stmt(...args).run(),
    all: async (...args) => (await stmt(...args).all()).results,
    batch: (queries) => db.batch(queries),
  }
}
export async function paged(
  { db, query },
  key,
  { from, fields, joins = '', where = '1', params = [], order },
) {
  const page = Math.min(1000000, id(query.page || 1))
  const size = Math.min(80, id(query.page_size || 24))
  const [count, rows] = await db.batch([
    db.stmt(`SELECT count(*) AS total FROM ${from} WHERE ${where}`, ...params),
    db.stmt(
      `SELECT ${fields} FROM ${from} ${joins} WHERE ${where} ORDER BY ${order} LIMIT ? OFFSET ?`,
      ...params,
      size,
      (page - 1) * size,
    ),
  ])
  const { total } = count.results[0]
  return {
    [key]: rows.results,
    pagination: { page, page_size: size, total, total_pages: Math.ceil(total / size) },
  }
}

// A private ancestor hides the whole subtree. UNION also terminates on legacy cycles.
export const hidden = `WITH RECURSIVE hidden(id) AS (
  SELECT id FROM folders WHERE is_private=1
  UNION SELECT f.id FROM folders f JOIN hidden h ON f.parent_id=h.id
) SELECT id FROM hidden`
export const visible = `f.is_private=0 AND (f.folder_id IS NULL OR f.folder_id NOT IN (${hidden}))`
export const fileFields = `f.id,f.original_name,f.name,f.size,f.mime_type,f.ext,f.folder_id,
  f.width,f.height,f.created_at, CASE WHEN ${visible} THEN 0 ELSE 1 END AS is_private`
export function links(f, origin) {
  const raw = origin + '/api/files/' + f.id + '/raw'
  const safe = f.original_name.replace(/[&"<>]/g, (c) => '&#' + c.charCodeAt(0) + ';')
  return {
    ...f,
    url: raw.replace(/raw$/, 'download'),
    raw_url: raw,
    thumbnail_url: raw.replace(/raw$/, 'thumbnail'),
    markdown: `![${f.original_name.replace(/[\\[\]]/g, '\\$&')}](${raw})`,
    html: `<img src="${raw}" alt="${safe}" />`,
    bbcode: `[img]${raw}[/img]`,
  }
}
export function admin(user) {
  check(user, '请先登录', 401)
  check(['admin', 'super_admin'].includes(user.role), '权限不足', 403)
}
export function superOnly(user) {
  admin(user)
  check(user.role === 'super_admin', '仅超级管理员可操作', 403)
}
