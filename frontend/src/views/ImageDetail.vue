<template>
  <div v-if="data" class="viewer">
    <header class="row">
      <button class="icon" @click="close" :aria-label="t('ui.close')"><X /></button>
      <b class="ellipsis grow">{{ data.original_name }}</b>
      <span v-if="items.length">{{ index + 1 }} / {{ items.length }}</span>
      <button class="icon" :title="t('ui.download')" @click="download(data).catch(app.error)">
        <Download />
      </button>
      <button
        class="icon"
        :title="t('ui.details')"
        :class="{ active: details }"
        @click="details = !details"
      >
        <Info />
      </button>
    </header>
    <div class="viewer-content">
      <div class="stage" @touchstart="start = $event.touches[0].clientX" @touchend="swipe">
        <div class="pan">
          <Media :file="data" :key="data.id" full :style="{ width: zoom + '%', height: zoom + '%' }" />
        </div>
        <button v-if="index > 0" class="icon prev" :aria-label="t('ui.previous')" @click="step(-1)">
          <ChevronLeft />
        </button>
        <button
          v-if="index >= 0 && index < items.length - 1"
          class="icon next"
          :aria-label="t('ui.next')"
          @click="step(1)"
        >
          <ChevronRight />
        </button>
        <div class="zoom row" v-if="kind(data) === 'image'">
          <button class="icon" :disabled="zoom <= 100" @click="zoom -= 50" aria-label="−">
            <Minus />
          </button>
          <button class="icon" @click="zoom = 100" :title="t('ui.resize')">{{ zoom }}%</button>
          <button class="icon" :disabled="zoom >= 300" @click="zoom += 50" aria-label="+">
            <Plus />
          </button>
        </div>
      </div>
      <section class="metadata stack" v-if="details">
        <h2>{{ t('ui.details') }}</h2>
        <div
          v-for="[key, value] of [
            ['detail.fileType', data.mime_type],
            ['detail.fileSize', size(data.size)],
            ['detail.uploadTime', time(data.created_at)],
            ['ui.visibility', t(data.is_private ? 'ui.private' : 'ui.public')],
          ]"
          :key="key"
          class="row"
        >
          <span class="grow muted">{{ t(key) }}</span>{{ value }}
        </div>
        <p v-if="data.is_private">{{ t('ui.publicOnly') }}</p>
        <template v-else>
          <label v-for="[key, value] of formats" :key="key"
            >{{ key }}
            <div class="row">
              <input readonly :value="value" @focus="$event.target.select()" /><button
                class="icon"
                :title="t('ui.copy')"
                @click="app.copy(value)"
              >
                <Copy />
              </button></div
          ></label>
        </template>
        <RouterLink
          v-if="items.length"
          class="text-link"
          :to="'/file/' + data.id"
          @click="$emit('close')"
          >{{ t('ui.open') }} ↗</RouterLink
        >
      </section>
    </div>
  </div>
  <div class="empty" v-else>{{ error || t('common.loading') }}</div>
</template>
<script setup>
import { ref, computed, watch, onMounted, onUnmounted } from 'vue'
import { useRoute, useRouter } from 'vue-router'
import { useI18n } from 'vue-i18n'
import { Copy, Info, Download, ChevronLeft, ChevronRight, Minus, Plus, X } from '@lucide/vue'
import api from '../api'
import Media from '../components/Media.vue'
import { useAppStore } from '../stores/app'
import { size, time, link, kind, download } from '../utils/format'
const props = defineProps({ items: { type: Array, default: () => [] }, initial: Number })
const emit = defineEmits(['close'])
const { t } = useI18n(),
  app = useAppStore(),
  route = useRoute(),
  router = useRouter()
const index = ref(props.initial ?? -1),
  single = ref(),
  error = ref(''),
  zoom = ref(100),
  details = ref(window.innerWidth >= 850)
const data = computed(() => props.items[index.value] || single.value)
const formats = computed(() => {
  const f = data.value,
    url = link(f)
  return [
    [t('detail.rawUrl'), url],
    [t('detail.downloadUrl'), link(f, 'download')],
    ['Markdown', f.markdown.replace(f.raw_url, url)],
    ['HTML', f.html.replace(f.raw_url, url)],
    ['BBCode', '[img]' + url + '[/img]'],
  ]
})
watch(
  () => route.params.id,
  async (id, previous, onCleanup) => {
    if (props.items.length || !id) return
    single.value = null
    error.value = ''
    zoom.value = 100
    const ctrl = new AbortController()
    onCleanup(() => ctrl.abort())
    try {
      const current = await api.get('/files/' + id, { signal: ctrl.signal })
      if (!ctrl.signal.aborted) single.value = current
    } catch (e) {
      if (!ctrl.signal.aborted) error.value = e.error || t('detail.notFound')
    }
  },
  { immediate: true },
)
function close() {
  if (props.items.length) emit('close')
  else router.push('/')
}
function step(n) {
  if (props.items[index.value + n]) {
    index.value += n
    zoom.value = 100
  }
}
let start = 0
function swipe(e) {
  const d = e.changedTouches[0].clientX - start
  if (zoom.value === 100 && Math.abs(d) > 65) step(d > 0 ? -1 : 1)
}
function key(e) {
  if (e.key === 'Escape') close()
  if (e.target.matches('input,video,audio')) return
  if (e.key === 'ArrowRight') step(1)
  if (e.key === 'ArrowLeft') step(-1)
}
onMounted(() => {
  window.addEventListener('keydown', key)
  document.body.style.overflow = 'hidden'
})
onUnmounted(() => {
  window.removeEventListener('keydown', key)
  document.body.style.overflow = ''
})
</script>
