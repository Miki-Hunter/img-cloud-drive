<template>
  <form v-if="form" class="stack settings" @submit.prevent="save">
    <section class="panel stack">
      <h3 class="row"><Settings2 />{{ t('admin.basicSettings') }}</h3>
      <div class="fields">
        <label v-for="[key, label] of fields" :key="key"
          >{{ label
          }}<input
            v-model="form[key]"
            :type="key === 'github_url' ? 'url' : 'text'"
            :required="key === 'site_name'"
        /></label>
        <label
          >{{ t('admin.maxFileSize')
          }}<input type="number" min="1" :max="form.size_limit" required v-model="form.max_file_size"
        /></label>
      </div>
      <label class="row" v-for="[key, label] of flags" :key="key"
        ><input type="checkbox" v-model="form[key]" true-value="1" false-value="0" />{{ label }}</label
      >
    </section>
    <section class="panel stack">
      <h3 class="row"><Send />{{ t('admin.telegramSettings') }}</h3>
      <p class="muted">{{ t('ui.tg') }}</p>
      <label class="row"
        ><input type="checkbox" v-model="form.tg_enabled" true-value="1" false-value="0" />{{
          t('admin.tgEnabled')
        }}</label
      >
      <div class="fields">
        <label
          >{{ t('admin.tgBotToken')
          }}<input
            type="password"
            autocomplete="new-password"
            :disabled="form.token_env"
            :placeholder="form.tg_bot_token_masked ? t('ui.secret') : ''"
            v-model.trim="form.tg_bot_token"
        /></label>
        <label
          >{{ t('admin.tgChatId') }}<input v-model.trim="form.tg_chat_id" :disabled="form.chat_env"
        /></label>
      </div>
      <button type="button" class="outline" @click="test" :disabled="busy">
        {{ t('admin.testConnection') }}
      </button>
    </section>
    <button class="primary" :disabled="busy"><Save />{{ t('admin.saveSettings') }}</button>
  </form>
  <button class="outline" v-else @click="load">{{ t('ui.refresh') }}</button>
</template>
<script setup>
import { ref, computed } from 'vue'
import { useI18n } from 'vue-i18n'
import { Settings2, Send, Save } from '@lucide/vue'
import { useAppStore } from '../../stores/app'
import api from '../../api'
const app = useAppStore(),
  { t } = useI18n(),
  form = ref(),
  busy = ref(false)
const fields = computed(() => [
  ['site_name', t('admin.siteName')],
  ['site_description', t('admin.siteDescription')],
  ['footer_text', t('admin.footerText')],
  ['github_url', 'GitHub URL'],
])
const flags = computed(() => [
  ['allow_anonymous_upload', t('admin.allowAnonymous')],
  ['allow_register', t('admin.allowRegister')],
  ['default_private', t('upload.privateFile')],
])
async function load() {
  try {
    form.value = await api.get('/admin/settings')
  } catch (e) {
    app.error(e)
  }
}
async function save() {
  busy.value = true
  try {
    await api.put('/admin/settings', form.value)
    await Promise.all([load(), app.fetchSettings()])
    app.notify(t('admin.saved'))
  } catch (e) {
    app.error(e)
  } finally {
    busy.value = false
  }
}
async function test() {
  busy.value = true
  try {
    const res = await api.post('/admin/test-telegram', form.value)
    app.notify(t('admin.testSuccess') + res.bot.username)
  } catch (e) {
    app.error(e)
  } finally {
    busy.value = false
  }
}
load()
</script>
