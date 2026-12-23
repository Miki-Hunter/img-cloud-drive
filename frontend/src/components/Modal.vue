<template>
  <dialog ref="dialog" @cancel.prevent="$emit('close')" @click.self="$emit('close')">
    <div class="modal-body">
      <header class="row">
        <h2 class="grow">{{ title }}</h2>
        <button class="icon" type="button" :aria-label="$t('ui.close')" @click="$emit('close')">
          <X />
        </button>
      </header>
      <slot />
      <p v-if="app.toast" class="notice" role="status">{{ app.toast }}</p>
    </div>
  </dialog>
</template>
<script setup>
import { ref, onMounted, onUnmounted } from 'vue'
import { useAppStore } from '../stores/app'
const app = useAppStore()
import { X } from '@lucide/vue'
defineProps({ title: String })
defineEmits(['close'])
const dialog = ref()
onMounted(() => {
  dialog.value.showModal()
  dialog.value.querySelector('input')?.focus()
})
onUnmounted(() => dialog.value?.close())
</script>
