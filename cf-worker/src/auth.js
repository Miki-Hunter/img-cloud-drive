import { check, id, paged, superOnly } from './core.js'
const encode = (s) => new TextEncoder().encode(s)
const base64 = (bytes) => btoa(String.fromCharCode(...new Uint8Array(bytes)))
const url64 = (bytes) => base64(bytes).replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, '')
const decode = (s) =>
  Uint8Array.from(atob(s.replace(/-/g, '+').replace(/_/g, '/')), (c) => c.charCodeAt(0))
const now = () => Math.floor(Date.now() / 1000)

async function key(secret, user) {
  // Password changes invalidate all previous sessions.
  return crypto.subtle.importKey(
    'raw',
    encode(JSON.stringify([secret, user.password])),
    { name: 'HMAC', hash: 'SHA-256' },
    false,
    ['sign', 'verify'],
  )
}
async function sign(secret, user) {
  const data =
    url64(encode('{"alg":"HS256","typ":"JWT"}')) +
    '.' +
    url64(encode(JSON.stringify({ id: user.id, exp: now() + 604800 })))
  return data + '.' + url64(await crypto.subtle.sign('HMAC', await key(secret, user), encode(data)))
}
function profile({ id, username, nickname, role, status, created_at }) {
  return { id, username, nickname, role, status, created_at }
}
export async function authenticate({ db, env, request }) {
  const token = request.headers.get('Authorization')?.match(/^Bearer (.+)$/i)?.[1]
  if (!token) return null
  check(env.JWT_SECRET, '缺少 JWT_SECRET', 503)
  let payload, sig
  const parts = token.split('.')
  try {
    payload = JSON.parse(new TextDecoder().decode(decode(parts[1])))
    sig = decode(parts[2])
  } catch {
    return null
  }
  if (parts.length !== 3 || !Number.isSafeInteger(payload?.id) || !(payload.exp > now())) return null
  const u = await db.one('SELECT * FROM users WHERE id=? AND status=1', payload.id)
  if (
    !u ||
    !(await crypto.subtle.verify(
      'HMAC',
      await key(env.JWT_SECRET, u),
      sig,
      encode(parts.slice(0, 2).join('.')),
    ))
  )
    return null
  return profile(u)
}

// Local deployments use bcrypt. Workers use the native Web Crypto API.
async function derive(password, salt = crypto.randomUUID()) {
  const material = await crypto.subtle.importKey('raw', encode(password), 'PBKDF2', false, [
    'deriveBits',
  ])
  const hash = await crypto.subtle.deriveBits(
    { name: 'PBKDF2', salt: encode(salt), hash: 'SHA-256', iterations: 100000 },
    material,
    256,
  )
  return ['pbkdf2', salt, base64(hash)].join('$')
}
async function matches(env, p, h) {
  if (h.startsWith('sha256$'))
    return 'sha256$' + base64(await crypto.subtle.digest('SHA-256', encode(p))) === h
  if (h.startsWith('pbkdf2$')) return (await derive(p, h.split('$')[1])) === h
  return env.local && env.local.compare(p, h)
}
function hash(env, p) {
  return env.local ? env.local.hash(p) : derive(p)
}
function passwordValid(p) {
  check(
    typeof p === 'string' && p.length >= 8 && encode(p).length <= 72,
    '密码至少 8 位且不超过 72 字节',
  )
}
const denied = '用户名或密码错误'
export async function login({ db, env, body }) {
  check(env.JWT_SECRET, '缺少 JWT_SECRET', 503)
  const { username, password } = body
  check(
    typeof username === 'string' && typeof password === 'string' && password && password.length <= 256,
  )
  let user = await db.one('SELECT * FROM users WHERE username=?', username)
  if (!user || user.password === '$2b$10$placeholder') {
    check(username === (env.ADMIN_USERNAME || 'admin') && password === env.ADMIN_PASSWORD, denied, 401)
    passwordValid(password)
    const h = await hash(env, password)
    if (!user)
      await db.run(
        "INSERT OR IGNORE INTO users(username,password,nickname,role) VALUES(?,?,'超级管理员','super_admin')",
        username,
        h,
      )
    else
      await db.run(
        "UPDATE users SET password=? WHERE id=? AND role='super_admin' AND password=?",
        h,
        user.id,
        user.password,
      )
    user = await db.one('SELECT * FROM users WHERE username=?', username)
  }
  check(
    user?.status === 1 &&
      ['super_admin', 'admin'].includes(user.role) &&
      (await matches(env, password, user.password)),
    denied,
    401,
  )
  if (user.password.startsWith('sha256$')) {
    const upgraded = await hash(env, password)
    await db.run(
      'UPDATE users SET password=? WHERE id=? AND password=?',
      upgraded,
      user.id,
      user.password,
    )
    user.password = upgraded
  }
  return { token: await sign(env.JWT_SECRET, user), user: profile(user) }
}
export async function users(ctx, match) {
  const { db, env, user, method, body, query, path } = ctx
  if (method === 'GET') {
    const keyword = '%' + (query.keyword || '') + '%'
    return paged(ctx, 'users', {
      from: 'users u',
      fields: `id,username,nickname,role,status,created_at,
      (SELECT COUNT(*) FROM files WHERE uploader_id=u.id) file_count,
      (SELECT MAX(created_at) FROM files WHERE uploader_id=u.id) last_upload`,
      where: 'username LIKE ? OR nickname LIKE ?',
      params: [keyword, keyword],
      order: "role='super_admin' DESC,id DESC",
    })
  }
  const register = path === '/auth/register'
  if (register)
    check(
      (await db.one("SELECT value FROM settings WHERE key='allow_register'"))?.value === '1',
      '暂未开放注册',
      403,
    )
  else if (match?.[2] !== 'password') superOnly(user)
  if (method === 'POST') {
    const { username, password, nickname } = body
    check(
      typeof username === 'string' &&
        username.trim() &&
        username.length <= 64 &&
        username === username.trim(),
      '用户名无效',
    )
    passwordValid(password)
    check(username !== (env.ADMIN_USERNAME || 'admin'), '用户名已存在', 409)
    const role = register || body.role === 'user' ? 'user' : 'admin'
    const result = await db.run(
      'INSERT OR IGNORE INTO users(username,password,nickname,role) VALUES(?,?,?,?)',
      username,
      await hash(env, password),
      String(nickname || username).slice(0, 64),
      role,
    )
    check(result.meta.changes, '用户名已存在', 409)
  } else {
    const uid = id(match[1])
    const target = await db.one('SELECT role FROM users WHERE id=?', uid)
    check(target, '用户不存在', 404)
    if (match[2] === 'password') {
      check(uid === user.id || user.role === 'super_admin', '无权修改', 403)
      passwordValid(body.password)
      await db.run(
        "UPDATE users SET password=?,updated_at=datetime('now') WHERE id=?",
        await hash(env, body.password),
        uid,
      )
    } else {
      check(target.role !== 'super_admin', '无法删除或禁用超级管理员')
      if (method === 'DELETE') await db.run('DELETE FROM users WHERE id=?', uid)
      else
        await db.run(
          "UPDATE users SET status=?,updated_at=datetime('now') WHERE id=?",
          body.status ? 1 : 0,
          uid,
        )
    }
  }
  return { success: true }
}
