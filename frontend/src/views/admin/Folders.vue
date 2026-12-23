<template>
  <div class="stack">
    <div class="row wrap">
      <p class="muted grow">{{ t('ui.inherit') }}</p>
      <button class="primary" @click="creating = true"><FolderPlus />{{ t('admin.newFolder') }}</button>
    </div>
    <div class="panel table-panel">
      <div v-for="f of app.paths" :key="f.id" class="row folder-row">
        <Folder class="accent" />
        <RouterLink class="grow min" :to="'/gallery/' + f.id"
          ><b class="ellipsis">{{ f.label }}</b
          ><small>{{ t('ui.total', { n: f.file_count }) }} {{ f.description }}</small></RouterLink
        >
        <button
          class="tag"
          :class="{ amber: f.hidden }"
          :title="t('ui.visibility')"
          @click="edit(f, 'private')"
        >
          {{ t(f.is_private ? 'ui.private' : f.hidden ? 'ui.folderPrivate' : 'ui.public') }}
        </button>
        <button class="icon" :title="t('ui.rename')" @click="edit(f, 'rename')"><Pencil /></button>
        <button class="icon danger" :title="t('admin.delete')" @click="edit(f, 'delete')">
          <Trash2 />
        </button>
      </div>
      <div class="nothing" v-if="!app.paths.length">{{ t('home.noFolders') }}</div>
    </div>
    <NewFolder v-if="creating" @close="creating = false" />
    <Modal
      v-if="action"
      :title="
        action === 'rename'
          ? t('ui.rename')
          : action === 'delete'
            ? t('admin.delete')
            : t('ui.visibility')
      "
      @close="action = ''"
    >
      <form class="stack" @submit.prevent="save">
        <b>{{ target.label }}</b>
        <input v-if="action === 'rename'" v-model.trim="name" required />
        <p v-else-if="action === 'delete'">{{ t('admin.confirmDeleteFolder') }}</p>
        <p v-else>
          {{ t(target.is_private ? 'ui.publicAction' : 'ui.privateAction') }} · {{ t('ui.inherit') }}
        </p>
        <button :class="action === 'delete' ? 'destructive' : 'primary'" :disabled="busy">
          {{ t('common.confirm') }}
        </button>
      </form>
    </Modal>
  </div>
</template>
<script setup>
import { ref } from 'vue'
import { useI18n } from 'vue-i18n'
import { FolderPlus, Folder, Pencil, Trash2 } from '@lucide/vue'
import NewFolder from '../../components/NewFolder.vue'
import Modal from '../../components/Modal.vue'
import { useAppStore } from '../../stores/app'
import api from '../../api'
const { t } = useI18n(),
  app = useAppStore(),
  creating = ref(false),
  target = ref(),
  action = ref(''),
  name = ref(''),
  busy = ref(false)
function edit(f, a) {
  target.value = f
  action.value = a
  name.value = f.name
}
async function save() {
  busy.value = true
  const path = '/admin/folders/' + target.value.id
  try {
    if (action.value === 'delete') await api.delete(path)
    else
      await api.put(path + '/' + action.value, {
        name: name.value,
        is_private: !target.value.is_private,
      })
    action.value = ''
    await app.fetchFolders()
    app.notify(t('ui.updated'))
  } catch (e) {
    app.error(e)
  } finally {
    busy.value = false
  }
}
</script>
