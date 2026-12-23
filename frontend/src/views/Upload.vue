<template>
  <section class="uploader">
    <div class="page-heading row">
      <h1 class="grow">{{ t('upload.title') }}</h1>
      <RouterLink to="/" class="text-link">{{ t('ui.back') }}</RouterLink>
    </div>
    <div v-if="!app.canUpload" class="empty stack">
      <img src="/landscape.svg" alt="" />
      <h2>{{ t('ui.loginFirst') }}</h2>
      <RouterLink class="btn primary" :to="{ path: '/login', query: { next: route.fullPath } }"
        >{{ t('nav.login') }}<ArrowRight
      /></RouterLink>
    </div>
    <template v-else>
      <input
        hidden
        type="file"
        multiple
        ref="picker"
        @change="selectFiles"
      />
      <button class="drop stack" @click="picker.click()">
        <img src="/landscape.svg" alt="" />
        <h2>{{ t('ui.drop') }}</h2>
        <span class="muted"
          >{{ t('upload.supportedTypes') }} · {{ t('ui.max', { n: app.settings.max_file_size }) }}</span
        >
        <span class="btn primary"><Plus />{{ t('ui.choose') }}</span>
      </button>
      <div class="row options">
        <label class="row"
          >{{ t('upload.targetFolder') }}
          <select v-model="folder" :disabled="running">
            <option :value="null">{{ t('upload.rootDir') }}</option>
            <option v-for="f of app.paths" :key="f.id" :value="f.id">{{ f.label }}</option>
          </select></label
        >
        <button
          v-if="auth.isAdmin"
          class="outline"
          :disabled="running"
          :title="t('admin.newFolder')"
          @click="creating = true"
        >
          <FolderPlus />
        </button>
        <label v-if="auth.isAdmin" class="row right"
          ><input type="checkbox" v-model="hidden" :disabled="running" />{{
            t('upload.privateFile')
          }}</label
        >
      </div>
      <p v-if="app.folders.find((f) => f.id === folder)?.hidden" class="sub">
        {{ t('ui.folderPrivate') }}
      </p>
      <div v-if="items.length" class="panel">
        <div class="row wrap">
          <h3 class="grow">{{ t('ui.uploadQueue') }} · {{ done.length }} / {{ items.length }}</h3>
          <button v-if="publicLinks.length" class="text-link" @click="app.copy(publicLinks.join('\n'))">
            <Copy />{{ t('ui.copyAll') }}
          </button>
          <button v-if="!running" class="outline" @click="clear">{{ t('ui.clear') }}</button>
          <button
            v-if="!running && items.some((i) => i.state === 'waiting')"
            class="primary"
            @click="start"
          >
            <Upload />{{ t('upload.startUpload') }}
          </button>
          <button v-if="running" class="outline" @click="cancelAll">{{ t('common.cancel') }}</button>
        </div>
        <div v-for="item of items" :key="item.id" class="queue-item row">
          <img v-if="item.thumb" :src="item.thumb" alt="" /><File v-else />
          <div class="grow min">
            <strong class="ellipsis">{{ item.file.name }}</strong
            ><small
              >{{ size(item.file.size) }} ·
              <span :class="{ danger: item.error }">{{
                item.error || t(item.state === 'uploading' ? 'upload.uploading' : 'ui.' + item.state)
              }}</span></small
            >
            <progress v-if="item.state === 'uploading'" max="100" :value="item.progress"></progress>
          </div>
          <template v-if="item.result">
            <CircleCheck class="success" /><RouterLink
              :to="'/file/' + item.result.id"
              class="icon"
              :title="t('admin.preview')"
              ><Eye
            /></RouterLink>
            <button
              v-if="!item.result.is_private"
              class="icon"
              :title="t('gallery.copyLink')"
              @click="app.copy(link(item.result))"
            >
              <Link2 />
            </button>
          </template>
          <button
            v-if="['failed', 'cancelled'].includes(item.state)"
            class="icon"
            :title="t('ui.retry')"
            @click="retry(item)"
          >
            <RotateCw />
          </button>
          <button
            class="icon"
            :title="item.ctrl ? t('common.cancel') : t('ui.remove')"
            @click="remove(item)"
          >
            <X />
          </button>
        </div>
      </div>
      <NewFolder
        v-if="creating"
        :parent="folder"
        @created="(f) => (folder = f.id)"
        @close="creating = false"
      />
    </template>
  </section>
</template>
<script setup>
import { ref, computed, watch, onUnmounted } from 'vue'
import { useRoute, onBeforeRouteLeave } from 'vue-router'
import { useI18n } from 'vue-i18n'
import {
  File,
  ArrowRight,
  Upload,
  Copy,
  FolderPlus,
  Plus,
  X,
  Link2,
  Eye,
  RotateCw,
  CircleCheck,
} from '@lucide/vue'
import { useAppStore } from '../stores/app'
import { useAuthStore } from '../stores/auth'
import { link, size } from '../utils/format'
import NewFolder from '../components/NewFolder.vue'
import api from '../api'
const { t } = useI18n(),
  route = useRoute(),
  auth = useAuthStore(),
  app = useAppStore()
const folder = ref(Number(route.query.folder) || null),
  hidden = ref(false),
  creating = ref(false),
  picker = ref(),
  items = ref([]),
  running = ref(false)
const done = computed(() => items.value.filter((i) => i.result))
const publicLinks = computed(() =>
  done.value.filter((i) => !i.result.is_private).map((i) => link(i.result)),
)
let seq = 0
watch(
  () => app.settings.default_private,
  (v) => (hidden.value = v === '1'),
  { immediate: true },
)
watch(
  () => app.pending,
  (files) => {
    if (files.length) {
      add(files)
      app.pending = []
    }
  },
  { immediate: true },
)
function selectFiles(event) {
  add([...event.target.files])
  event.target.value = ''
}
function retry(item) {
  item.state = 'waiting'
  start()
}
function add(files) {
  for (const file of files) {
    const invalid = !file.size || file.size > app.settings.max_file_size * 1048576
    items.value.push({
      file,
      id: ++seq,
      thumb: !invalid && file.type.startsWith('image/') ? URL.createObjectURL(file) : null,
      state: invalid ? 'invalid' : 'waiting',
      error: invalid ? t('ui.oversize') : '',
    })
  }
}
function remove(item) {
  if (item.ctrl) {
    item.ctrl.abort()
    return
  }
  if (item.thumb) URL.revokeObjectURL(item.thumb)
  items.value = items.value.filter((i) => i !== item)
}
function clear() {
  for (const item of items.value) remove(item)
}
function cancelAll() {
  for (const i of items.value) {
    if (i.state === 'waiting') i.state = 'cancelled'
    i.ctrl?.abort()
  }
}
async function worker() {
  while (true) {
    const item = items.value.find((i) => i.state === 'waiting')
    if (!item) return
    item.ctrl = new AbortController()
    item.progress = 0
    item.error = ''
    item.state = 'uploading'
    const fd = new FormData()
    fd.append('files', item.file)
    if (folder.value) fd.append('folder_id', folder.value)
    if (auth.isAdmin) fd.append('is_private', hidden.value ? '1' : '0')
    try {
      const response = await api.post('/files/upload', fd, {
        signal: item.ctrl.signal,
        onUploadProgress: ({ progress }) => {
          item.progress = Math.floor((progress || 0) * 100)
        },
      })
      item.result = response.files[0]
      item.state = 'done'
      if (response.sync_failed) item.error = t('ui.failSync')
    } catch (e) {
      if (item.ctrl.signal.aborted) item.state = 'cancelled'
      else {
        item.state = 'failed'
        item.error = e.error || t('upload.uploadFailed')
      }
    } finally {
      item.ctrl = null
    }
  }
}
async function start() {
  if (running.value) return
  running.value = true
  try {
    await Promise.all([worker(), worker(), worker()])
  } finally {
    running.value = false
    app.fetchFolders()
  }
}
onBeforeRouteLeave(
  () =>
    !items.value.some((i) => ['waiting', 'uploading'].includes(i.state)) ||
    window.confirm(t('ui.unsaved')),
)
onUnmounted(() => {
  cancelAll()
  for (const item of items.value) if (item.thumb) URL.revokeObjectURL(item.thumb)
})
</script>
