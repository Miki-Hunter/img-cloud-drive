import axios from 'axios'
import { useAuthStore } from '../stores/auth'
export const base = window.__API_BASE__ || '/api'
const api = axios.create({ baseURL: base, timeout: 90000 })
api.interceptors.request.use((config) => {
  const token = useAuthStore().token
  if (token && config.url !== '/auth/admin/login') config.headers.Authorization = 'Bearer ' + token
  return config
})
api.interceptors.response.use(
  (r) => r.data,
  (err) => {
    const auth = useAuthStore()
    if (
      err.response?.status === 401 &&
      auth.token &&
      err.config.headers.Authorization === 'Bearer ' + auth.token
    ) {
      auth.logout()
      window.location.hash = '#/login'
    }
    return Promise.reject(err.response?.data || err)
  },
)
export default api
