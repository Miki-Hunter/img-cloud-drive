<template>
  <div class="stack">
    <div class="row filters">
      <input type="search" v-model="filters.ip" :placeholder="$t('admin.ipAddress')" />
      <input type="search" v-model="filters.username" :placeholder="$t('admin.username')" />
      <button class="outline" @click="refresh"><RefreshCw />{{ $t('ui.refresh') }}</button>
    </div>
    <div class="panel table-panel">
      <div class="nothing" v-if="failed || loading || !rows.length">
        {{ loading ? $t('common.loading') : failed ? $t('ui.error') : $t('admin.noData') }}
      </div>
      <div class="scroll" v-else>
        <table>
          <thead>
            <tr>
              <th
                v-for="key in [
                  'admin.fileName',
                  'detail.fileSize',
                  'detail.uploader',
                  'admin.ipAddress',
                  'home.folders',
                  'admin.time',
                ]"
                :key="key"
              >
                {{ $t(key) }}
              </th>
            </tr>
          </thead>
          <tbody>
            <tr v-for="l in rows" :key="l.id" :title="l.user_agent">
              <td>
                <b class="ellipsis">{{ l.file_name }}</b>
              </td>
              <td>{{ size(l.file_size) }}</td>
              <td>{{ l.username || $t('detail.anonymous') }}</td>
              <td>{{ l.uploader_ip }}</td>
              <td>{{ l.folder_name || '—' }}</td>
              <td>{{ time(l.created_at) }}</td>
            </tr>
          </tbody>
        </table>
      </div>
      <Pager :data="pagination" @page="load" />
    </div>
  </div>
</template>
<script setup>
import { reactive } from 'vue'
import { RefreshCw } from '@lucide/vue'
import { useList } from '../../utils/list'
import { time, size } from '../../utils/format'
import Pager from '../../components/Pager.vue'
const filters = reactive({ ip: '', username: '' })
const { rows, pagination, load, refresh, loading, failed } = useList('logs', filters)
</script>
