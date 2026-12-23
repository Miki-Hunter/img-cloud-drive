import { mkdir, stat, unlink, rename } from 'node:fs/promises'
import { openAsBlob, createReadStream } from 'node:fs'
import { resolve, join, relative, isAbsolute } from 'node:path'
import { Readable } from 'node:stream'
import { randomUUID } from 'node:crypto'
import { isUtf8 } from 'node:buffer'
import bcrypt from 'bcryptjs'
import multer from 'multer'
import sharp from 'sharp'
import { ApiError } from '../../cf-worker/src/core.js'

const pending = new Map()
export function diskStorage(req, res, root) {
  const paths = new Map()
  let saved = false
  function safe(key) {
    if (!key) return
    const path = resolve(root, key)
    const rel = relative(root, path)
    if (!rel || rel.startsWith('..') || isAbsolute(rel)) return
    return path
  }
  // Original versions wrote "uploads/..." relative to the backend working directory.
  function legacy(key) {
    return safe(key.replace(/^\.?[\\/]?uploads[\\/]/, ''))
  }
  async function remove(keys) {
    const jobs = keys
      .map((key) => legacy(key))
      .filter(Boolean)
      .flatMap((p) => [p, p + '.webp'])
    const results = await Promise.allSettled(jobs.map((p) => unlink(p)))
    const failed = results.filter((r) => r.status === 'rejected' && r.reason.code !== 'ENOENT')
    if (failed.length) console.error('Failed to remove local files:', failed.length)
    return failed.length
  }
  return {
    ip: req.ip,
    hash: (p) => bcrypt.hash(p, 11),
    compare: bcrypt.compare,
    async parse(mb) {
      const dir = join(root, new Date().toISOString().slice(0, 7))
      await mkdir(dir, { recursive: true })
      const parse = multer({
        dest: dir,
        limits: { fileSize: mb * 1048576 + 1, files: 20, fields: 5, fieldSize: 1024 },
      }).array('files', 20)
      await new Promise((ok, fail) =>
        parse(req, res, (e) =>
          e
            ? fail(new ApiError(e.code === 'LIMIT_FILE_SIZE' ? 413 : 400, '请检查文件大小或表单格式'))
            : ok(),
        ),
      )
      const data = new FormData()
      for (const item of req.files || []) {
        const raw = Buffer.from(item.originalname, 'latin1')
        const filename = isUtf8(raw) ? raw.toString() : item.originalname
        const file = new File([await openAsBlob(item.path)], filename, { type: item.mimetype })
        paths.set(file, relative(root, item.path).replaceAll('\\', '/'))
        data.append('files', file)
      }
      for (const k of ['folder_id', 'is_private']) if (req.body?.[k]) data.set(k, req.body[k])
      return data
    },
    pathOf: (file) => paths.get(file),
    commit: () => {
      saved = true
    },
    cleanup: async () => {
      if (!saved) await remove((req.files || []).map((f) => f.path))
    },
    remove,
    async read(key, kind, file, headers, request) {
      let path = legacy(key)
      if (!path) return null
      let info = await stat(path).catch(() => null)
      if (!info?.isFile()) return null
      if (kind === 'thumbnail' && /^image\/(jpeg|png|webp|gif|avif|tiff)$/.test(file.mime_type)) {
        const thumb = path + '.webp'
        let small = await stat(thumb).catch(() => null)
        if (!small) {
          if (!pending.has(thumb)) {
            const temp = thumb + '.' + randomUUID() + '.tmp'
            pending.set(
              thumb,
              sharp(path, { limitInputPixels: 64000000 })
                .rotate()
                .resize(560, 560, { fit: 'inside', withoutEnlargement: true })
                .webp({ quality: 80 })
                .toFile(temp)
                .then(() => rename(temp, thumb))
                .catch(() => unlink(temp).catch(() => {}))
                .finally(() => pending.delete(thumb)),
            )
          }
          await pending.get(thumb)
          small = await stat(thumb).catch(() => null)
        }
        if (small?.size) {
          path = thumb
          info = small
          headers.set('Content-Type', 'image/webp')
        }
      }
      const tag = `"${file.id}-${info.size}-${Math.floor(info.mtimeMs)}"`
      headers.set('ETag', tag)
      headers.set('Accept-Ranges', 'bytes')
      if (request.headers.get('If-None-Match') === tag)
        return new Response(null, { status: 304, headers })
      let start = 0,
        end = info.size - 1
      const range = request.headers.get('Range')?.match(/^bytes=(\d+)-(\d*)$/)
      if (range) {
        start = Number(range[1])
        if (range[2]) end = Math.min(end, Number(range[2]))
        if (start > end)
          return new Response(null, {
            status: 416,
            headers: { 'Content-Range': 'bytes */' + info.size },
          })
        headers.set('Content-Range', `bytes ${start}-${end}/${info.size}`)
      }
      headers.set('Content-Length', String(end - start + 1))
      const stream =
        request.method === 'HEAD' ? null : Readable.toWeb(createReadStream(path, { start, end }))
      return new Response(stream, { status: range ? 206 : 200, headers })
    },
  }
}
