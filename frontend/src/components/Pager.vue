<template>
  <div v-if="data?.total_pages > 1" class="row pager">
    <button
      class="icon"
      :disabled="data.page === 1"
      :aria-label="$t('ui.prevPage')"
      @click="$emit('page', data.page - 1)"
    >
      <ChevronLeft />
    </button>
    {{ data.page }} / {{ data.total_pages }}
    <button
      class="icon"
      :disabled="data.page >= data.total_pages"
      :aria-label="$t('ui.nextPage')"
      @click="$emit('page', data.page + 1)"
    >
      <ChevronRight />
    </button>
  </div>
</template>
<script setup>
import { ChevronLeft, ChevronRight } from '@lucide/vue'
defineProps({ data: Object })
defineEmits(['page'])
</script>
