import { handle } from '../../cf-worker/src/index.js'

export function onRequest({ request, env }) {
  return handle(request, env)
}
