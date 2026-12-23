<template>
  <div class="shell">
    <div v-if="open" class="scrim" @click="open = false"></div>
    <aside :class="{ open }">
      <RouterLink class="brand row" to="/"
        ><img src="/favicon.svg" width="35" height="35" alt="" /><strong class="ellipsis">{{
          app.title
        }}</strong></RouterLink
      >
      <RouterLink :to="admin ? '/' : uploadPath" class="btn primary main-action"
        ><ArrowLeft v-if="admin" /><Plus v-else />{{
          admin ? t('ui.back') : t('upload.title')
        }}</RouterLink
      >
      <nav>
        <template v-if="admin">
          <h4>{{ t('admin.title') }}</h4>
          <RouterLink
            v-for="[key, icon] of sections"
            :key="key"
            class="nav"
            :to="'/admin/' + key"
            active-class="active"
          >
            <component :is="icon" />{{ t('admin.' + key) }}
          </RouterLink>
        </template>
        <template v-else>
          <h4>{{ t('ui.library') }}</h4>
          <RouterLink
            v-for="[key, icon] of library"
            :key="key"
            :to="key ? '/?type=' + key : '/'"
            class="nav"
            :class="{
              active:
                !route.query.visibility &&
                !route.params.folderId &&
                ['/', '/gallery'].includes(route.path) &&
                (route.query.type || '') === key,
            }"
          >
            <component :is="icon" />{{ key ? t('ui.' + key) : t('gallery.allFiles') }}
          </RouterLink>
          <RouterLink
            v-if="auth.isAdmin"
            class="nav"
            :class="{ active: route.query.visibility === 'private' }"
            to="/?visibility=private"
            ><LockKeyhole />{{ t('ui.private') }}</RouterLink
          >
          <div class="divider"></div>
          <h4 class="row">
            <span class="grow">{{ t('home.folders') }}</span>
            <button
              v-if="auth.isAdmin"
              class="icon"
              :title="t('admin.newFolder')"
              @click="creating = true"
            >
              <FolderPlus />
            </button>
          </h4>
          <RouterLink
            v-for="f of app.paths"
            :key="f.id"
            :to="'/gallery/' + f.id"
            class="nav folder-link"
            active-class="active"
            :title="f.label"
          >
            <Folder /><span class="grow ellipsis">{{ f.label }}</span
            ><LockKeyhole v-if="f.hidden" :size="14" /><small v-else>{{ f.file_count }}</small>
          </RouterLink>
          <p v-if="!app.folders.length" class="empty-nav">{{ t('home.noFolders') }}</p>
        </template>
      </nav>
      <div class="account">
        <RouterLink v-if="auth.isAdmin && !admin" to="/admin" class="nav"
          ><LayoutDashboard />{{ t('admin.title') }}<ChevronRight class="right"
        /></RouterLink>
        <RouterLink v-if="!auth.isAdmin" to="/login" class="nav"
          ><LogIn />{{ t('login.title') }}</RouterLink
        >
        <button v-else class="nav" @click="logout"><LogOut />{{ t('nav.logout') }}</button>
        <small v-if="app.settings.footer_text">{{ app.settings.footer_text }}</small>
      </div>
    </aside>
    <div class="workspace">
      <header class="top row">
        <button class="icon mobile" :aria-label="t('ui.menu')" @click="open = true"><Menu /></button>
        <form class="search row" @submit.prevent="search">
          <Search /><input
            v-model="keyword"
            ref="input"
            type="search"
            :placeholder="t('admin.searchFile')"
            :aria-label="t('search.title')"
            @keydown.esc="input.blur()"
          /><kbd>Ctrl K</kbd>
        </form>
        <span class="grow"></span>
        <a
          v-if="/^https?:\/\//.test(app.settings.github_url)"
          class="icon github"
          :href="app.settings.github_url"
          target="_blank"
          rel="noopener"
          title="GitHub"
          ><svg viewBox="0 0 24 24" width="20" fill="currentColor">
            <path
              d="M12 0C5.37 0 0 5.37 0 12c0 5.3 3.44 9.8 8.2 11.39.6.11.82-.26.82-.58l-.02-2.24c-3.34.73-4.04-1.41-4.04-1.41-.54-1.39-1.33-1.76-1.33-1.76-1.09-.75.08-.73.08-.73 1.2.08 1.84 1.24 1.84 1.24 1.07 1.83 2.81 1.3 3.5.99.11-.78.42-1.3.76-1.6-2.67-.3-5.47-1.33-5.47-5.93 0-1.31.47-2.38 1.24-3.22-.13-.3-.54-1.52.11-3.18 0 0 1.01-.32 3.3 1.23a11.5 11.5 0 0 1 6 0c2.29-1.55 3.3-1.23 3.3-1.23.65 1.66.24 2.88.12 3.18.77.84 1.23 1.91 1.23 3.22 0 4.61-2.8 5.62-5.48 5.92.43.37.81 1.1.81 2.22l-.01 3.3c0 .32.22.7.83.58A12 12 0 0 0 12 0z"
            /></svg
        ></a>
        <button
          class="icon"
          :title="t('ui.language')"
          @click="locale = locale === 'en' ? 'zh-CN' : 'en'"
        >
          <Languages />
        </button>
        <button class="icon" :title="t('ui.theme')" @click="theme.toggle()">
          <Sun v-if="theme.isDark" /><Moon v-else />
        </button>
        <RouterLink
          :to="auth.isAdmin ? '/admin' : '/login'"
          class="profile row"
          :title="auth.nickname || t('nav.login')"
          ><span class="avatar"><UserRound v-if="!auth.isAdmin" />{{ auth.nickname?.[0] }}</span
          ><b class="ellipsis">{{ auth.nickname || t('nav.login') }}</b></RouterLink
        >
      </header>
      <main><RouterView :key="auth.token" /></main>
    </div>
    <div role="status" v-if="app.toast" class="toast">{{ app.toast }}</div>
    <NewFolder
      v-if="creating"
      :parent="Number(route.params.folderId) || null"
      @close="creating = false"
    />
    <div v-if="dragging" class="drop-cover"><CloudUpload :size="56" />{{ t('ui.gridHint') }}</div>
  </div>
</template>
<script setup>
import { ref, computed, watch, onMounted, onUnmounted } from 'vue'
import { useRouter, useRoute } from 'vue-router'
import { useI18n } from 'vue-i18n'
import {
  Folder,
  FolderPlus,
  LayoutGrid,
  Images,
  Film,
  Music,
  Files,
  Plus,
  ArrowLeft,
  LogIn,
  LogOut,
  Search,
  Languages,
  Menu,
  Sun,
  Moon,
  UserRound,
  LayoutDashboard,
  LockKeyhole,
  ChevronRight,
  CloudUpload,
  Users,
  History,
  Settings,
} from '@lucide/vue'
import { useTheme } from './stores/theme'
import { useAuthStore } from './stores/auth'
import { useAppStore } from './stores/app'
import NewFolder from './components/NewFolder.vue'
const theme = useTheme(),
  auth = useAuthStore(),
  app = useAppStore(),
  route = useRoute(),
  router = useRouter()
const { t, locale } = useI18n()
const open = ref(false),
  keyword = ref(''),
  input = ref(),
  creating = ref(false),
  dragging = ref(false)
const admin = computed(() => route.path.startsWith('/admin'))
const uploadPath = computed(() => ({
  path: '/upload',
  query: route.params.folderId ? { folder: route.params.folderId } : {},
}))
const sections = computed(() => [
  ['dashboard', LayoutDashboard],
  ['files', Files],
  ['folders', Folder],
  ['users', Users],
  ['logs', History],
  ...(auth.isSuperAdmin ? [['settings', Settings]] : []),
])
const library = [
  ['', LayoutGrid],
  ['image', Images],
  ['video', Film],
  ['audio', Music],
  ['other', Files],
]
theme.init()
watch(
  locale,
  (lang) => {
    localStorage.setItem('locale', lang)
    document.documentElement.lang = lang
  },
  { immediate: true },
)
watch(
  () => route.fullPath,
  () => {
    open.value = false
    app.toast = ''
    keyword.value = route.query.q || ''
  },
  { immediate: true },
)
watch(
  () => auth.token,
  () => {
    app.folders = []
    app.fetchFolders()
  },
  { immediate: true },
)
function logout() {
  auth.logout()
  app.pending = []
  router.push('/')
}
function search() {
  router.push({ path: '/', query: keyword.value.trim() ? { q: keyword.value.trim() } : {} })
  input.value.blur()
}
function key(e) {
  if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === 'k') {
    e.preventDefault()
    input.value.focus()
    input.value.select()
  }
  if (e.key === 'Escape') open.value = false
}
function drag(e) {
  if (!e.dataTransfer.types.includes('Files')) return
  e.preventDefault()
  dragging.value = true
}
function leave(e) {
  if (!e.relatedTarget) dragging.value = false
}
function receive(e) {
  dragging.value = false
  const files = Array.from((e.clipboardData || e.dataTransfer).files)
  if (!files.length) return
  e.preventDefault()
  if (!app.canUpload) {
    app.notify(t('ui.loginFirst'))
    return
  }
  app.pending = files
  if (route.path !== '/upload') router.push(uploadPath.value)
}
const events = { keydown: key, dragover: drag, dragleave: leave, drop: receive, paste: receive }
onMounted(() => {
  app.fetchSettings()
  for (const k in events) window.addEventListener(k, events[k])
})
onUnmounted(() => {
  for (const k in events) window.removeEventListener(k, events[k])
})
</script>
