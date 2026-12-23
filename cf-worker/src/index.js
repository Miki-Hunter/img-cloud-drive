import { ApiError, admin, check, dbFor, json } from './core.js'
import { authenticate, login, users } from './auth.js'
import { folders, logs, manageSettings, dashboard } from './management.js'
import { list, upload, read, modify, testTelegram } from './files.js'

async function route(ctx) {
  const { path, method, request, db } = ctx
  const get = method === 'GET',
    post = method === 'POST',
    put = method === 'PUT',
    del = method === 'DELETE'
  if (get && path === '/health') {
    await db.one('SELECT 1 FROM settings LIMIT 1')
    return { status: 'ok', time: new Date().toISOString() }
  }
  if (get && path === '/settings') return manageSettings(ctx)
  if ((post || put) && path !== '/files/upload') {
    check(+request.headers.get('Content-Length') <= 65536, '请求过大', 413)
    ctx.body = await request.json()
    check(ctx.body && typeof ctx.body === 'object' && !Array.isArray(ctx.body))
  }
  if (post && path === '/auth/admin/login') return login(ctx)
  if (post && path === '/auth/register') return users(ctx)
  ctx.user = await authenticate(ctx)
  if (request.headers.has('Authorization')) check(ctx.user, '请重新登录', 401)
  if (get && path === '/auth/me') {
    admin(ctx.user)
    return ctx.user
  }
  if (post && path === '/files/upload') return upload(ctx)
  if (get && ['/files', '/files/search'].includes(path)) return list(ctx)
  const file = path.match(/^\/files\/(\d+)(?:\/(raw|thumbnail|download))?$/)
  if (get && file) return read(ctx, file)
  const folder = path.match(/^\/folders\/(\d+)(?:\/breadcrumb)?$/)
  if (
    (get && (folder || ['/folders', '/folders/tree', '/all-folders'].includes(path))) ||
    (post && path === '/folders')
  )
    return folders(ctx, folder)
  check(path.startsWith('/admin/'), '接口不存在', 404)
  admin(ctx.user)
  if (get && path === '/admin/dashboard') return dashboard(ctx)
  if (get && path === '/admin/files') return list(ctx)
  if (get && path === '/admin/logs') return logs(ctx)
  if ((get || put) && path === '/admin/settings') return manageSettings(ctx)
  if (post && path === '/admin/test-telegram') return testTelegram(ctx)
  const action = path.match(
    /^\/admin\/(?:users|files|folders)\/(\d+)(?:\/(password|status|rename|private))?$/,
  )
  const remove = del && action && !action[2]
  if ((get || post) && path === '/admin/users') return users(ctx)
  if (post && ['/admin/files/batch-update', '/admin/files/batch-delete'].includes(path))
    return modify(ctx)
  if (
    action &&
    path.startsWith('/admin/users/') &&
    (remove || (put && ['password', 'status'].includes(action[2])))
  )
    return users(ctx, action)
  if (
    action &&
    path.startsWith('/admin/folders/') &&
    (remove || (put && ['rename', 'private'].includes(action[2])))
  )
    return folders(ctx, action)
  if (action && path.startsWith('/admin/files/') && (remove || (put && action[2] === 'rename')))
    return modify(ctx, action)
  throw new ApiError(404, '接口不存在')
}

async function respond(request, env) {
  const url = new URL(request.url)
  try {
    const result = await route({
      request,
      env,
      db: dbFor(env.DB),
      origin: url.origin,
      query: Object.fromEntries(url.searchParams),
      path: url.pathname.replace(/^\/api/, '').replace(/\/$/, ''),
      method: request.method === 'HEAD' ? 'GET' : request.method,
    })
    return result instanceof Response ? result : json(result)
  } catch (e) {
    if (e instanceof ApiError) return json({ error: e.message }, e.status)
    if (e instanceof SyntaxError) return json({ error: '请求格式错误' }, 400)
    console.error('API error', request.method, url.pathname, e.name, e.code)
    return json({ error: '服务器内部错误' }, 500)
  }
}
export async function handle(request, env) {
  const response =
    request.method === 'OPTIONS' ? new Response(null, { status: 204 }) : await respond(request, env)
  // API sessions use bearer tokens only, with no cross-origin cookies.
  if (!env.local) {
    response.headers.set('Access-Control-Allow-Origin', '*')
    response.headers.set('Access-Control-Allow-Headers', 'Content-Type, Authorization, Range')
    response.headers.set('Access-Control-Allow-Methods', 'GET, POST, PUT, DELETE, OPTIONS')
  }
  return response
}
export default { fetch: handle }
