import { defineStore } from 'pinia'
import { computed, ref } from 'vue'
import api from '../api'
import i18n from '../i18n'
import { useAuthStore } from './auth'
export const useAppStore = defineStore('app', () => {
  const settings = ref({}),
    folders = ref([]),
    toast = ref(''),
    pending = ref([])
  const title = computed(() => settings.value.site_name?.replace(/^📷\s*/, '') || 'Cloud Drive')
  const canUpload = computed(
    () => useAuthStore().isAdmin || settings.value.allow_anonymous_upload === '1',
  )
  const paths = computed(() => {
    const map = new Map(folders.value.map((f) => [f.id, f]))
    return folders.value
      .map((f) => {
        const names = [],
          seen = new Set()
        let p = f
        while (p && !seen.has(p.id)) {
          names.unshift(p.name)
          seen.add(p.id)
          p = map.get(p.parent_id)
        }
        return { ...f, label: names.join(' / ') }
      })
      .sort((a, b) => a.label.localeCompare(b.label))
  })
  let timer,
    seq = 0
  function notify(text) {
    toast.value = text
    clearTimeout(timer)
    timer = setTimeout(() => (toast.value = ''), 3000)
  }
  function error(e) {
    notify(e?.error || i18n.global.t('ui.error'))
  }
  async function fetchSettings() {
    try {
      settings.value = await api.get('/settings')
      document.title = title.value
    } catch (e) {
      error(e)
    }
  }
  async function fetchFolders() {
    const key = ++seq
    try {
      const data = await api.get('/all-folders')
      if (key === seq) folders.value = data
    } catch (e) {
      error(e)
    }
  }
  async function copy(value) {
    try {
      await navigator.clipboard.writeText(value)
      notify(i18n.global.t('gallery.copied'))
    } catch {
      notify(i18n.global.t('ui.copyError'))
    }
  }
  return {
    settings,
    folders,
    paths,
    title,
    canUpload,
    pending,
    toast,
    notify,
    error,
    fetchFolders,
    fetchSettings,
    copy,
  }
})
