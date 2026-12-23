import { ref, watch, onUnmounted } from 'vue'
import api from '../api'
import { useAppStore } from '../stores/app'

export function useList(key, filters = {}) {
  const app = useAppStore(),
    rows = ref([]),
    pagination = ref(),
    loading = ref(false),
    failed = ref(false),
    selected = ref([])
  let active, timer
  async function load(page = 1) {
    clearTimeout(timer)
    active?.abort()
    const ctrl = (active = new AbortController())
    selected.value = []
    loading.value = true
    failed.value = false
    try {
      const data = await api.get('/admin/' + key, { params: { ...filters, page }, signal: ctrl.signal })
      if (ctrl.signal.aborted) return
      if (!data[key].length && page > 1) return load(Math.max(data.pagination.total_pages, 1))
      rows.value = data[key]
      pagination.value = data.pagination
    } catch (e) {
      if (!ctrl.signal.aborted) {
        failed.value = true
        app.error(e)
      }
    } finally {
      if (!ctrl.signal.aborted) loading.value = false
    }
  }
  function refresh() {
    return load(pagination.value?.page)
  }
  watch(
    () => ({ ...filters }),
    () => {
      active?.abort()
      selected.value = []
      loading.value = true
      clearTimeout(timer)
      timer = setTimeout(() => load(), 250)
    },
  )
  onUnmounted(() => {
    clearTimeout(timer)
    active?.abort()
  })
  load()
  return { rows, pagination, selected, loading, load, refresh, failed }
}
