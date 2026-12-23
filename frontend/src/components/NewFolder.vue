<template>
  <Modal :title="$t('admin.newFolder')" @close="$emit('close')">
    <form class="stack" @submit.prevent="create">
      <label>{{ $t('admin.folderName') }}<input v-model.trim="name" maxlength="255" required /></label>
      <label
        >{{ $t('admin.parentFolder')
        }}<select v-model="parentId">
          <option :value="null">{{ $t('upload.rootDir') }}</option>
          <option v-for="f of app.paths" :key="f.id" :value="f.id">{{ f.label }}</option>
        </select></label
      >
      <label>{{ $t('admin.description') }}<input v-model="description" maxlength="512" /></label>
      <label class="row"
        ><input type="checkbox" v-model="hidden" />{{ $t('admin.privateFolder') }}</label
      >
      <button class="primary" :disabled="busy || !name">{{ $t('admin.create') }}</button>
    </form>
  </Modal>
</template>
<script setup>
import { ref } from 'vue'
import Modal from './Modal.vue'
import api from '../api'
import { useAppStore } from '../stores/app'
const props = defineProps({ parent: Number })
const emit = defineEmits(['close', 'created'])
const app = useAppStore(),
  name = ref(''),
  description = ref(''),
  hidden = ref(false),
  busy = ref(false),
  parentId = ref(props.parent || null)
async function create() {
  busy.value = true
  try {
    const f = await api.post('/folders', {
      name: name.value,
      description: description.value,
      parent_id: parentId.value,
      is_private: hidden.value,
    })
    await app.fetchFolders()
    emit('created', f)
    emit('close')
  } catch (e) {
    app.error(e)
  } finally {
    busy.value = false
  }
}
</script>
