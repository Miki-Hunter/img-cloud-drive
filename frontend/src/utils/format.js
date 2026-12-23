import api, { base } from '../api'
export function size(n = 0) {
  const unit = Math.min(4, Math.floor(Math.log(Math.max(1, n)) / Math.log(1024)))
  return parseFloat((n / 1024 ** unit).toFixed(1)) + ' ' + ['B', 'KB', 'MB', 'GB', 'TB'][unit]
}
export function time(v) {
  if (!v) return '—'
  const date = new Date(v.replace(' ', 'T') + 'Z')
  return isNaN(date) ? v : new Date(+date + 28800000).toISOString().slice(0, 16).replace('T', ' ')
}
export function link(f, kind = 'raw') {
  return new URL(base + '/files/' + f.id + '/' + kind, location.origin).href
}
export async function download(f) {
  const a = document.createElement('a')
  a.download = f.original_name
  a.href = f.is_private
    ? URL.createObjectURL(await api.get('/files/' + f.id + '/download', { responseType: 'blob' }))
    : link(f, 'download')
  a.click()
  if (f.is_private) setTimeout(() => URL.revokeObjectURL(a.href), 30000)
}
export function kind(f) {
  return ['image', 'video', 'audio'].includes(f.mime_type.split('/')[0])
    ? f.mime_type.split('/')[0]
    : 'other'
}
