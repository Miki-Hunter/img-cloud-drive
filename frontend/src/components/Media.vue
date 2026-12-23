<template>
  <div class="media" ref="box">
    <img
      v-if="source && type === 'image'"
      :src="source"
      :alt="file.original_name"
      @error="failed = true"
      :class="{ broken: failed }"
    />
    <video
      v-else-if="full && type === 'video' && source"
      :src="source"
      controls
      playsinline
      @error="failed = true"
    ></video>
    <audio
      v-else-if="full && type === 'audio' && source"
      :src="source"
      controls
      @error="failed = true"
    ></audio>
    <iframe
      v-else-if="full && source && file.mime_type === 'application/pdf'"
      :src="source"
      :title="file.original_name"
    ></iframe>
    <div v-if="failed || !preview" class="placeholder">
      <component :is="icons[type]" :size="34" /><small v-if="full">{{ $t('ui.noPreview') }}</small>
    </div>
    <LoaderCircle v-else-if="!source" class="spin" />
  </div>
</template>
<script setup>
import { computed, ref, watch, onMounted, onUnmounted } from 'vue'
import { FileText, Music, Film, ImageOff, LoaderCircle } from '@lucide/vue'
import { kind, link } from '../utils/format'
import api from '../api'
const props = defineProps({ file: Object, full: Boolean })
const icons = { image: ImageOff, audio: Music, video: Film, other: FileText }
const type = computed(() => kind(props.file))
const preview = computed(
  () =>
    type.value === 'image' ||
    (props.full && (type.value !== 'other' || props.file.mime_type === 'application/pdf')),
)
const box = ref(),
  source = ref(''),
  failed = ref(false),
  visible = ref(props.full)
let observer
onMounted(() => {
  if (visible.value) return
  observer = new IntersectionObserver(
    ([e]) => {
      if (e.isIntersecting) {
        visible.value = true
        observer.disconnect()
      }
    },
    { rootMargin: '180px' },
  )
  observer.observe(box.value)
})
onUnmounted(() => observer?.disconnect())
watch(
  [() => props.file, visible],
  async ([file, show], _, cleanup) => {
    if (!show || !preview.value) return
    const mode = props.full ? 'raw' : 'thumbnail'
    failed.value = false
    source.value = ''
    if (!file.is_private) {
      source.value = link(file, mode)
      return
    }
    const ctrl = new AbortController()
    let url
    cleanup(() => {
      ctrl.abort()
      if (url) URL.revokeObjectURL(url)
    })
    try {
      const blob = await api.get('/files/' + file.id + '/' + mode, {
        responseType: 'blob',
        signal: ctrl.signal,
      })
      if (!ctrl.signal.aborted) source.value = url = URL.createObjectURL(blob)
    } catch {
      if (!ctrl.signal.aborted) failed.value = true
    }
  },
  { immediate: true },
)
</script>
