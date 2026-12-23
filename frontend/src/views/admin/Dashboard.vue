<template>
  <div v-if="data" class="stack">
    <div class="metrics">
      <RouterLink
        class="panel metric"
        v-for="[icon, key, value, path] of metrics"
        :key="key"
        :to="'/admin/' + path"
      >
        <span class="row"><component :is="icon" />{{ t(key) }}<ArrowUpRight class="right" /></span>
        <strong>{{ value }}</strong>
      </RouterLink>
    </div>
    <div class="charts">
      <div class="panel">
        <div class="row">
          <h3 class="grow">{{ t('admin.weeklyUploads') }}</h3>
          <small>UTC+8</small
          ><button class="icon" :title="t('ui.refresh')" @click="load"><RefreshCw /></button>
        </div>
        <div class="bars">
          <div class="day" v-for="d in data.weeklyUploads" :key="d.date" :title="size(d.bytes)">
            <b>{{ d.count }}</b>
            <div :style="{ height: (d.count / max) * 130 + 3 + 'px' }"></div>
            <small>{{ d.date.slice(5).replace('-', '/') }}</small>
          </div>
        </div>
      </div>
      <div class="panel stack">
        <h3>{{ t('admin.typeDistribution') }}</h3>
        <div v-if="!data.totalFiles" class="muted">{{ t('admin.noData') }}</div>
        <RouterLink v-for="d in data.typeDistribution" :key="d.type" :to="'/?type=' + d.type">
          <div class="row">
            <span class="grow">{{ t('ui.' + d.type) }}</span
            >{{ d.count }}
          </div>
          <progress :max="data.totalFiles" :value="d.count"></progress>
        </RouterLink>
        <div class="row">
          <span class="grow muted">{{ t('ui.sync') }}</span
          >{{ data.synced }} / {{ data.totalFiles }}
        </div>
        <div class="row">
          <span class="grow muted">{{ t('ui.storage') }}</span
          >{{ data.storage }}
        </div>
      </div>
    </div>
    <div class="panel">
      <div class="row">
        <h3 class="grow">{{ t('ui.last') }}</h3>
        <RouterLink class="text-link" to="/admin/logs"
          >{{ t('home.viewAll') }}<ChevronRight
        /></RouterLink>
      </div>
      <div v-for="l in logs" :key="l.id" class="row recent">
        <File /><span class="ellipsis grow">{{ l.file_name }}</span
        ><small>{{ size(l.file_size) }}</small
        ><small>{{ time(l.created_at) }}</small>
      </div>
      <p v-if="!logs.length" class="sub">{{ t('admin.noData') }}</p>
    </div>
  </div>
  <button v-else-if="error" class="outline" @click="load">{{ t('ui.retry') }}</button>
  <p v-else>{{ t('common.loading') }}</p>
</template>
<script setup>
import { computed, ref } from 'vue'
import { useI18n } from 'vue-i18n'
import {
  Files,
  HardDrive,
  CloudUpload,
  Users,
  RefreshCw,
  File,
  ArrowUpRight,
  ChevronRight,
} from '@lucide/vue'
import { size, time } from '../../utils/format'
import { useAppStore } from '../../stores/app'
import api from '../../api'
const { t } = useI18n(),
  app = useAppStore(),
  data = ref(),
  logs = ref([]),
  error = ref(false)
const metrics = computed(() => [
  [Files, 'admin.totalFiles', data.value.totalFiles, 'files'],
  [HardDrive, 'admin.totalStorage', size(data.value.totalSize), 'files'],
  [CloudUpload, 'ui.today', data.value.todayUploads, 'logs'],
  [Users, 'admin.totalUsers', data.value.totalUsers, 'users'],
])
const max = computed(() => Math.max(1, ...data.value.weeklyUploads.map((d) => d.count)))
async function load() {
  try {
    const [stats, recent] = await Promise.all([
      api.get('/admin/dashboard'),
      api.get('/admin/logs', { params: { page_size: 5 } }),
    ])
    data.value = stats
    logs.value = recent.logs
  } catch (e) {
    app.error(e)
    error.value = true
  }
}
load()
</script>
