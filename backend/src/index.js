import express from 'express'
import { rateLimit } from 'express-rate-limit'
import { randomBytes } from 'node:crypto'
import { Readable } from 'node:stream'
import { pipeline } from 'node:stream/promises'
import { fileURLToPath, pathToFileURL } from 'node:url'
import { resolve, join } from 'node:path'
import { existsSync, readFileSync } from 'node:fs'
import { createServer } from 'node:https'
import bcrypt from 'bcryptjs'
import { openDatabase } from './models/database.js'
import { diskStorage } from './storage.js'
import { handle } from '../../cf-worker/src/index.js'

const base = fileURLToPath(new URL('../', import.meta.url))
export function createApp(options = process.env) {
  const production = options.NODE_ENV === 'production'
  if (production && (!options.JWT_SECRET || !options.ADMIN_PASSWORD))
    throw Error('Set JWT_SECRET and ADMIN_PASSWORD')
  const file = resolve(base, options.DB_PATH || 'database/cloud-drive.db')
  const old = resolve(base, '../database/cloud-drive.db')
  if (!options.DB_PATH && !existsSync(file) && existsSync(old))
    throw Error('Legacy database found. Set DB_PATH and UPLOAD_DIR before starting.')
  const root = resolve(base, options.UPLOAD_DIR || 'uploads')
  const DB = openDatabase(file)
  const username = options.ADMIN_USERNAME || 'admin'
  if (!DB.prepare('SELECT id FROM users WHERE username=?').bind(username).first()) {
    const password = options.ADMIN_PASSWORD || randomBytes(16).toString('base64url')
    if (password.length < 8 || Buffer.byteLength(password) > 72)
      throw Error('ADMIN_PASSWORD must be 8 characters or more and at most 72 bytes')
    DB.prepare(
      "INSERT INTO users(username,password,nickname,role) VALUES(?,?,'超级管理员','super_admin')",
    )
      .bind(username, bcrypt.hashSync(password, 11))
      .run()
    if (!options.ADMIN_PASSWORD) console.log('First login only:', username, password)
  }
  const env = {
    DB,
    JWT_SECRET: options.JWT_SECRET || randomBytes(32).toString('hex'),
    ADMIN_USERNAME: username,
    TG_BOT_TOKEN: options.TG_BOT_TOKEN,
    TG_CHAT_ID: options.TG_CHAT_ID,
  }
  const app = express()
  app.disable('x-powered-by')
  app.use('/api/auth', rateLimit({ windowMs: 60000, limit: 20, message: { error: '请稍后再试' } }))
  app.use('/api', rateLimit({ windowMs: 60000, limit: 600, message: { error: '请稍后再试' } }))
  app.use('/api', express.json({ limit: '64kb' }), async (req, res) => {
    const local = diskStorage(req, res, root)
    try {
      const origin = options.PUBLIC_ORIGIN || req.protocol + '://' + req.get('host')
      const request = new Request(origin + req.originalUrl, {
        method: req.method,
        headers: req.headers,
        body: req.body === undefined ? undefined : JSON.stringify(req.body),
      })
      const response = await handle(request, { ...env, local })
      res.status(response.status).set(Object.fromEntries(response.headers))
      if (response.body) await pipeline(Readable.fromWeb(response.body), res)
      else res.end()
    } finally {
      await local.cleanup()
    }
  })
  const dist = join(base, '../frontend/dist')
  app.use(express.static(dist))
  app.get('/{*splat}', (req, res) => res.sendFile(join(dist, 'index.html')))
  app.use((error, req, res, next) => {
    if (res.headersSent) return next(error)
    res.status(error.status || 500).json({ error: '请求失败' })
  })
  return { app, DB }
}

if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) {
  const { app, DB } = createApp()
  const { PORT = 3000, HOST = '127.0.0.1', HTTPS, HTTPS_PORT = 3001 } = process.env
  const servers = [
    app.listen(Number(PORT), HOST, (err) => {
      if (err) throw err
      console.log(`Cloud Drive http://${HOST}:${PORT}`)
    }),
  ]
  if (HTTPS === 'true')
    servers.push(
      createServer(
        {
          key: readFileSync(join(base, 'config/key.pem')),
          cert: readFileSync(join(base, 'config/cert.pem')),
        },
        app,
      ).listen(Number(HTTPS_PORT), HOST),
    )
  const close = () =>
    Promise.all(servers.map((s) => new Promise((done) => s.close(done)))).then(() => DB.close())
  process.once('SIGINT', close)
  process.once('SIGTERM', close)
}
