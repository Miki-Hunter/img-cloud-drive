<template>
  <div class="stack">
    <div class="row filters">
      <input type="search" v-model="filters.keyword" :placeholder="t('admin.searchFile')" />
      <select v-model="filters.folder_id">
        <option value="">{{ t('ui.chooseFolder') }}</option>
        <option value="root">{{ t('ui.unsorted') }}</option>
        <option v-for="f of app.paths" :key="f.id" :value="f.id">{{ f.label }}</option>
      </select>
      <select v-model="filters.type">
        <option value="">{{ t('ui.all') }}</option>
        <option v-for="type of ['image', 'video', 'audio', 'other']" :key="type" :value="type">
          {{ t('ui.' + type) }}
        </option>
      </select>
      <select v-model="filters.visibility">
        <option value="">{{ t('ui.visibility') }}</option>
        <option value="public">{{ t('ui.public') }}</option>
        <option value="private">{{ t('ui.private') }}</option>
      </select>
      <button class="outline" @click="Object.assign(filters, defaults)">
        <RotateCcw />{{ t('ui.reset') }}
      </button>
    </div>
    <div class="panel table-panel">
      <div class="row table-top wrap">
        <label class="row"
          ><input
            type="checkbox"
            :disabled="loading || !rows.length"
            :checked="!!rows.length && selected.length === rows.length"
            :indeterminate="selected.length > 0 && selected.length < rows.length"
            @change="selected = $event.target.checked ? [...rows] : []"
          />{{ selected.length ? t('ui.selected', { n: selected.length }) : t('ui.select') }}</label
        >
        <span class="grow muted" v-if="!selected.length">{{
          t('ui.total', { n: pagination?.total || 0 })
        }}</span>
        <template v-else>
          <button
            v-for="key in ['move', 'privateAction', 'publicAction', 'delete']"
            :key="key"
            :class="key === 'delete' ? 'danger' : 'text-link'"
            @click="edit(key, selected)"
          >
            {{ label(key) }}
          </button>
        </template>
        <button class="right icon" :title="t('ui.refresh')" @click="refresh"><RefreshCw /></button>
      </div>
      <div v-if="failed || loading || !rows.length" class="nothing">
        {{ loading ? t('common.loading') : failed ? t('ui.error') : t('admin.noData') }}
      </div>
      <div class="scroll" v-else>
        <table>
          <thead>
            <tr>
              <th
                v-for="[s, k] of [
                  ['name', 'admin.fileName'],
                  ['', 'home.folders'],
                  ['', 'ui.visibility'],
                  ['size', 'detail.fileSize'],
                  ['created_at', 'detail.uploadTime'],
                  ['', 'ui.manage'],
                ]"
                :key="k"
              >
                <button v-if="s" @click="sort(s)">{{ t(k) }}<ArrowUpDown :size="14" /></button
                ><span v-else>{{ t(k) }}</span>
              </th>
            </tr>
          </thead>
          <tbody>
            <tr v-for="f in rows" :key="f.id">
              <td>
                <div class="row">
                  <input type="checkbox" :aria-label="f.original_name" v-model="selected" :value="f" />
                  <button class="table-file" @click="preview = f">
                    <Media :file="f" /><span class="ellipsis" :title="f.original_name">{{
                      f.original_name
                    }}</span>
                  </button>
                </div>
              </td>
              <td>{{ f.folder_name || t('upload.rootDir') }}</td>
              <td>
                <span class="tag" :class="{ amber: f.is_private }">{{
                  t(f.is_private ? 'ui.private' : 'ui.public')
                }}</span>
              </td>
              <td>{{ size(f.size) }}</td>
              <td>{{ time(f.created_at) }}</td>
              <td>
                <div class="row compact">
                  <button class="icon" :title="t('ui.rename')" @click="edit('rename', [f])">
                    <Pencil />
                  </button>
                  <button
                    class="icon"
                    v-if="!f.is_private"
                    :title="t('gallery.copyLink')"
                    @click="app.copy(link(f))"
                  >
                    <Link2 />
                  </button>
                  <button class="icon danger" :title="t('admin.delete')" @click="edit('delete', [f])">
                    <Trash2 />
                  </button>
                </div>
              </td>
            </tr>
          </tbody>
        </table>
      </div>
      <Pager :data="pagination" @page="load" />
    </div>
    <Modal v-if="action" :title="label(action)" @close="!busy && (action = '')">
      <form class="stack" @submit.prevent="apply">
        <p v-if="action === 'delete'">{{ t('ui.deleteWarning', { n: targets.length }) }}</p>
        <label v-else-if="action === 'rename'"
          >{{ t('admin.fileName') }}<input required v-model.trim="newName" maxlength="255"
        /></label>
        <label v-else-if="action === 'move'"
          >{{ t('upload.targetFolder')
          }}<select v-model="folder">
            <option :value="null">{{ t('upload.rootDir') }}</option>
            <option v-for="f in app.paths" :key="f.id" :value="f.id">{{ f.label }}</option>
          </select></label
        >
        <p v-else>{{ t('ui.selected', { n: targets.length }) }}</p>
        <small v-if="['move', 'publicAction'].includes(action)">{{ t('ui.inherit') }}</small>
        <button :disabled="busy" :class="action === 'delete' ? 'destructive' : 'primary'">
          {{ t('common.confirm') }}
        </button>
      </form>
    </Modal>
    <ImageDetail v-if="preview" :items="[preview]" :initial="0" @close="preview = null" />
  </div>
</template>
<script setup>
import { ref, reactive } from 'vue'
import { useI18n } from 'vue-i18n'
import { RefreshCw, ArrowUpDown, Link2, Pencil, Trash2, RotateCcw } from '@lucide/vue'
import { useAppStore } from '../../stores/app'
import { useList } from '../../utils/list'
import { size, time, link } from '../../utils/format'
import api from '../../api'
import ImageDetail from '../ImageDetail.vue'
import Pager from '../../components/Pager.vue'
import Media from '../../components/Media.vue'
import Modal from '../../components/Modal.vue'
const { t } = useI18n(),
  app = useAppStore()
const defaults = {
  keyword: '',
  folder_id: '',
  type: '',
  visibility: '',
  sort: 'created_at',
  order: 'desc',
}
const filters = reactive({ ...defaults })
const { rows, pagination, selected, loading, load, refresh, failed } = useList('files', filters)
const preview = ref(),
  action = ref(''),
  targets = ref([]),
  folder = ref(null),
  newName = ref(''),
  busy = ref(false)
function sort(key) {
  filters.order = filters.sort === key && filters.order === 'desc' ? 'asc' : 'desc'
  filters.sort = key
}
function label(key) {
  return t(key === 'delete' ? 'admin.delete' : 'ui.' + key)
}
function edit(key, files) {
  targets.value = files
  newName.value = files[0].original_name
  folder.value = null
  action.value = key
}
async function apply() {
  busy.value = true
  const ids = targets.value.map((f) => f.id)
  try {
    let result
    if (action.value === 'rename')
      result = await api.put('/admin/files/' + ids[0] + '/rename', { name: newName.value })
    else if (action.value === 'delete') result = await api.post('/admin/files/batch-delete', { ids })
    else
      result = await api.post('/admin/files/batch-update', {
        ids,
        ...(action.value === 'move'
          ? { folder_id: folder.value }
          : { is_private: Number(action.value === 'privateAction') }),
      })
    app.notify(result.cleanup ? t('ui.cleanup') : t('ui.saved', { n: result.count ?? 1 }))
    action.value = ''
    await Promise.all([refresh(), app.fetchFolders()])
  } catch (e) {
    app.error(e)
  } finally {
    busy.value = false
  }
}
</script>
