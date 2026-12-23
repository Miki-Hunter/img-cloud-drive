<template>
  <section>
    <div class="row page-heading">
      <div class="grow min">
        <div v-if="folder || q.q || q.type || q.visibility" class="crumbs row">
          <RouterLink to="/">{{ t('gallery.allFiles') }}</RouterLink><ChevronRight :size="14" />
          <span class="ellipsis">{{ folder?.label || title }}</span>
        </div>
        <h1 class="ellipsis">
          {{ title }} <small v-if="pagination">{{ pagination.total }}</small>
        </h1>
        <p class="sub" v-if="app.settings.site_description && !folder && !q.q && !q.type">
          {{ app.settings.site_description }}
        </p>
      </div>
      <button
        v-if="auth.isAdmin"
        class="outline create-folder"
        @click="creating = true"
        :title="t('admin.newFolder')"
      >
        <FolderPlus /><span>{{ t('admin.newFolder') }}</span>
      </button>
      <RouterLink class="btn primary mobile" :to="uploadPath"
        ><Upload />{{ t('nav.upload') }}</RouterLink
      >
    </div>
    <template v-if="children.length">
      <div class="section-label row">
        <h3 class="grow">{{ t('home.folders') }}</h3>
        <button v-if="children.length > 4" class="text-link" @click="expanded = !expanded">
          {{ expanded ? t('ui.close') : t('home.viewAll') }}
        </button>
      </div>
      <div class="folder-grid">
        <RouterLink
          v-for="(f, i) in children.slice(0, expanded ? undefined : 4)"
          :key="f.id"
          :to="'/gallery/' + f.id"
          class="folder-card row"
        >
          <div class="folder-art" :style="{ '--tone': [222, 32, 166, 263][i % 4] }"></div>
          <div class="grow min">
            <strong class="ellipsis">{{ f.name }}</strong
            ><small>{{ t('ui.total', { n: f.file_count }) }}</small>
          </div>
          <LockKeyhole v-if="f.hidden" :size="15" />
        </RouterLink>
      </div>
    </template>
    <div class="row toolbar" v-if="files.length || loading || children.length">
      <h3 class="grow">
        {{ q.q ? t('ui.results') : q.sort || q.order || fid ? t('ui.browse') : t('home.recentUploads') }}
      </h3>
      <button class="icon" :title="t('ui.select')" @click="toggleAll"><ListChecks /></button>
      <select
        class="sort"
        :value="q.sort || 'created_at'"
        :aria-label="t('ui.sort')"
        @change="change({ sort: $event.target.value })"
      >
        <option
          v-for="[key, label] in [
            ['created_at', 'sortNewest'],
            ['name', 'sortName'],
            ['size', 'sortSize'],
          ]"
          :value="key"
          :key="key"
        >
          {{ t('gallery.' + label) }}
        </option>
      </select>
      <button
        class="icon"
        :title="t('ui.sort')"
        @click="change({ order: q.order === 'asc' ? 'desc' : 'asc' })"
      >
        <ArrowUpNarrowWide v-if="q.order === 'asc'" /><ArrowDownWideNarrow v-else />
      </button>
      <div class="switch row">
        <button
          v-for="[key, icon] in [
            ['grid', Grid2X2],
            ['list', List],
          ]"
          :key="key"
          class="icon"
          :class="{ active: view === key }"
          :title="t('ui.' + key)"
          @click="view = key"
        >
          <component :is="icon" />
        </button>
      </div>
    </div>
    <div v-if="error" class="empty stack" role="alert">
      {{ error }}<button class="outline" @click="load"><RefreshCw />{{ t('ui.retry') }}</button>
    </div>
    <div v-else-if="loading" class="grid"><div class="skeleton" v-for="i in 8" :key="i"></div></div>
    <div v-else-if="!files.length" class="empty stack">
      <img src="/landscape.svg" alt="" />
      <h2>
        {{
          filtered ? t('search.noResults') : fid || children.length ? t('gallery.empty') : t('ui.empty')
        }}
      </h2>
      <RouterLink v-if="filtered" to="/" class="btn outline">{{ t('ui.emptyResult') }}</RouterLink>
      <template v-else>
        <p>{{ app.canUpload ? t('ui.drop') : t('ui.loginFirst') }}</p>
        <RouterLink
          :to="
            app.canUpload
              ? uploadPath
              : { path: '/login', query: { next: router.resolve(uploadPath).fullPath } }
          "
          class="btn primary"
          ><CloudUpload />{{ app.canUpload ? t('ui.start') : t('ui.uploadLogin') }}</RouterLink
        >
      </template>
    </div>
    <div v-else :class="view">
      <article
        v-for="(f, i) of files"
        :key="f.id"
        class="file"
        :class="{ selected: selected.includes(f) }"
      >
        <button class="open-file" :aria-label="f.original_name" @click="preview = i">
          <Media :file="f" />
          <span class="file-info"
            ><strong class="ellipsis" :title="f.original_name">{{ f.original_name }}</strong>
            <small>{{ size(f.size) }} <span>·</span> {{ time(f.created_at).slice(0, 10) }}</small></span
          >
        </button>
        <input type="checkbox" v-model="selected" :value="f" :aria-label="f.original_name" />
        <button
          class="icon"
          :title="f.is_private ? t('ui.download') : t('gallery.copyLink')"
          @click="f.is_private ? download(f).catch(app.error) : app.copy(link(f))"
        >
          <Download v-if="f.is_private" /><Link2 v-else />
        </button>
        <span v-if="f.is_private" class="lock"><LockKeyhole :size="14" /></span>
      </article>
    </div>
    <Pager :data="pagination" @page="(page) => change({ page })" />
    <div class="batch row" v-if="selected.length">
      <b>{{ t('ui.selected', { n: selected.length }) }}</b>
      <button v-if="publicFiles.length" @click="app.copy(publicFiles.map((f) => link(f)).join('\n'))">
        <Link2 />{{ t('ui.copyAll') }}
      </button>
      <button @click="downloadAll"><Download />{{ t('ui.download') }}</button>
      <button class="icon" :title="t('ui.cancel')" @click="selected = []"><X /></button>
    </div>
    <ImageDetail v-if="preview >= 0" :items="files" :initial="preview" @close="preview = -1" />
    <NewFolder v-if="creating" :parent="fid" @close="creating = false" />
  </section>
</template>
<script setup>
import { ref, computed, watch, onUnmounted } from 'vue'
import { useRoute, useRouter } from 'vue-router'
import { useI18n } from 'vue-i18n'
import {
  Grid2X2,
  List,
  ListChecks,
  Link2,
  Download,
  Upload,
  FolderPlus,
  RefreshCw,
  CloudUpload,
  LockKeyhole,
  ChevronRight,
  X,
  ArrowUpNarrowWide,
  ArrowDownWideNarrow,
} from '@lucide/vue'
import { useAppStore } from '../stores/app'
import { useAuthStore } from '../stores/auth'
import { link, download, size, time } from '../utils/format'
import Media from '../components/Media.vue'
import NewFolder from '../components/NewFolder.vue'
import ImageDetail from './ImageDetail.vue'
import Pager from '../components/Pager.vue'
import api from '../api'
const { t } = useI18n(),
  app = useAppStore(),
  auth = useAuthStore(),
  route = useRoute(),
  router = useRouter()
const q = computed(() => route.query),
  fid = computed(() => Number(route.params.folderId) || null)
const folder = computed(() => app.paths.find((f) => f.id === fid.value))
const filtered = computed(() => q.value.q || q.value.type || q.value.visibility)
const children = computed(() =>
  filtered.value ? [] : app.folders.filter((f) => f.parent_id === fid.value),
)
const title = computed(
  () =>
    folder.value?.name ||
    (q.value.q
      ? '“' + q.value.q + '”'
      : q.value.visibility === 'private'
        ? t('ui.private')
        : ['image', 'video', 'audio', 'other'].includes(q.value.type)
          ? t('ui.' + q.value.type)
          : t('gallery.allFiles')),
)
const files = ref([]),
  preview = ref(-1),
  selected = ref([]),
  pagination = ref(),
  loading = ref(true),
  error = ref(''),
  expanded = ref(false),
  creating = ref(false)
const publicFiles = computed(() => selected.value.filter((f) => !f.is_private))
const view = ref(localStorage.getItem('view') === 'list' ? 'list' : 'grid')
const uploadPath = computed(() => ({ path: '/upload', query: fid.value ? { folder: fid.value } : {} }))
watch(view, (v) => localStorage.setItem('view', v))
function change(patch) {
  router.replace({ query: { ...q.value, page: undefined, ...patch } })
}
function toggleAll() {
  selected.value = selected.value.length === files.value.length ? [] : [...files.value]
}
async function downloadAll() {
  for (const f of selected.value) await download(f).catch(app.error)
}
let active
async function load() {
  active?.abort()
  const ctrl = (active = new AbortController())
  loading.value = true
  error.value = ''
  selected.value = []
  preview.value = -1
  expanded.value = false
  const { q: keyword, type, page, sort, order, visibility } = q.value
  try {
    const data = await api.get('/files', {
      params: { q: keyword, type, page, sort, order, visibility, folder_id: fid.value },
      signal: ctrl.signal,
    })
    if (ctrl.signal.aborted) return
    if (page > 1 && !data.files.length) {
      change({ page: 1 })
      return
    }
    files.value = data.files
    pagination.value = data.pagination
  } catch (e) {
    if (!ctrl.signal.aborted) error.value = e.error || t('ui.error')
  } finally {
    if (!ctrl.signal.aborted) loading.value = false
  }
}
watch(
  () => route.fullPath,
  () => {
    if (['/', '/gallery', '/search'].includes(route.path) || route.params.folderId) load()
  },
  { immediate: true },
)
onUnmounted(() => active?.abort())
</script>
