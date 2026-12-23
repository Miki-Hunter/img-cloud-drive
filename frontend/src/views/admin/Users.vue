<template>
  <div class="stack">
    <div class="row filters">
      <input v-model="filters.keyword" type="search" :placeholder="t('admin.searchUser')" />
      <button class="outline" :title="t('ui.refresh')" @click="refresh"><RefreshCw /></button>
      <button v-if="auth.isSuperAdmin" class="primary right" @click="edit('newUser')">
        <UserPlus />{{ t('admin.newUser') }}
      </button>
    </div>
    <div class="panel table-panel">
      <div v-if="failed || loading || !rows.length" class="nothing">
        {{ loading ? t('common.loading') : failed ? t('ui.error') : t('admin.noData') }}
      </div>
      <div class="scroll" v-else>
        <table>
          <thead>
            <tr>
              <th
                v-for="k of ['username', 'role', 'status', 'fileCount', 'lastUpload', 'registerTime']"
                :key="k"
              >
                {{ t('admin.' + k) }}
              </th>
              <th>{{ t('ui.manage') }}</th>
            </tr>
          </thead>
          <tbody>
            <tr v-for="u of rows" :key="u.id">
              <td>
                <b>{{ u.username }}</b
                ><small>{{ u.nickname }}</small>
              </td>
              <td>{{ t('admin.' + (u.role === 'super_admin' ? 'superAdmin' : u.role)) }}</td>
              <td>
                <button
                  class="tag"
                  :disabled="!auth.isSuperAdmin || u.role === 'super_admin'"
                  :class="{ amber: !u.status }"
                  @click="toggle(u)"
                >
                  {{ t(u.status ? 'admin.enableUser' : 'admin.disableUser') }}
                </button>
              </td>
              <td>{{ u.file_count }}</td>
              <td>{{ time(u.last_upload) }}</td>
              <td>{{ time(u.created_at) }}</td>
              <td>
                <div class="row">
                  <button
                    v-if="auth.isSuperAdmin || u.id === auth.userData.id"
                    class="icon"
                    :title="t('admin.changePassword')"
                    @click="edit('changePassword', u)"
                  >
                    <KeyRound />
                  </button>
                  <button
                    v-if="auth.isSuperAdmin && u.role !== 'super_admin'"
                    class="icon danger"
                    :title="t('admin.deleteUser')"
                    @click="edit('deleteUser', u)"
                  >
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
    <Modal v-if="action" :title="t('admin.' + action)" @close="action = ''">
      <form class="stack" @submit.prevent="save">
        <b v-if="target">{{ target.username }}</b>
        <p v-if="action === 'deleteUser'">{{ t('ui.deleteWarning', { n: 1 }) }}</p>
        <template v-else>
          <template v-if="action === 'newUser'">
            <label
              >{{ t('admin.username') }}<input required v-model.trim="form.username" autocomplete="off"
            /></label>
            <label>{{ t('admin.nickname') }}<input v-model.trim="form.nickname" /></label>
            <span class="muted">{{ t('admin.role') }} · {{ t('admin.admin') }}</span>
          </template>
          <label
            >{{ t('admin.newPassword') }}
            <div class="row">
              <input
                required
                minlength="8"
                v-model="form.password"
                :type="show ? 'text' : 'password'"
                autocomplete="new-password"
                :placeholder="t('ui.password')"
              />
              <button class="icon" type="button" @click="show = !show" :title="t('admin.preview')">
                <Eye />
              </button>
            </div>
          </label>
          <div class="row">
            <button type="button" class="text-link" @click="random"><Dices />{{ t('ui.auto') }}</button>
            <button
              type="button"
              class="text-link"
              :disabled="!form.password"
              @click="app.copy(form.password)"
            >
              <Copy />{{ t('ui.copy') }}
            </button>
          </div>
        </template>
        <button :class="action === 'deleteUser' ? 'destructive' : 'primary'" :disabled="busy">
          {{ t('common.confirm') }}
        </button>
      </form>
    </Modal>
  </div>
</template>
<script setup>
import { ref, reactive } from 'vue'
import { useRouter } from 'vue-router'
import { useI18n } from 'vue-i18n'
import { Copy, Eye, KeyRound, Dices, UserPlus, Trash2, RefreshCw } from '@lucide/vue'
import { time } from '../../utils/format'
import { useList } from '../../utils/list'
import Modal from '../../components/Modal.vue'
import { useAppStore } from '../../stores/app'
import { useAuthStore } from '../../stores/auth'
import api from '../../api'
const { t } = useI18n(),
  app = useAppStore(),
  auth = useAuthStore(),
  router = useRouter(),
  filters = reactive({ keyword: '' })
const { rows, pagination, load, refresh, loading, failed } = useList('users', filters)
const action = ref(''),
  target = ref(),
  form = ref(),
  busy = ref(false),
  show = ref(false)
function edit(key, user) {
  action.value = key
  target.value = user
  form.value = { password: '', nickname: '', username: '', role: 'admin' }
  show.value = false
}
function random() {
  form.value.password = btoa(String.fromCharCode(...crypto.getRandomValues(new Uint8Array(15))))
  show.value = true
}
async function toggle(u) {
  try {
    await api.put('/admin/users/' + u.id + '/status', { status: !u.status })
    await refresh()
  } catch (e) {
    app.error(e)
  }
}
async function save() {
  busy.value = true
  try {
    const url = '/admin/users/' + target.value?.id
    if (action.value === 'newUser') await api.post('/admin/users', form.value)
    else if (action.value === 'deleteUser') await api.delete(url)
    else await api.put(url + '/password', { password: form.value.password })
    action.value = ''
    app.notify(t('ui.updated'))
    if (target.value?.id === auth.userData.id) {
      auth.logout()
      router.replace('/login')
    } else await refresh()
  } catch (e) {
    app.error(e)
  } finally {
    busy.value = false
  }
}
</script>
