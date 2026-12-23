<template>
  <form class="panel stack login" @submit.prevent="login">
    <img src="/favicon.svg" width="48" alt="" />
    <h1>{{ t('login.title') }}</h1>
    <label
      >{{ t('login.username')
      }}<input required autofocus v-model.trim="username" autocomplete="username"
    /></label>
    <label
      >{{ t('login.password')
      }}<input required type="password" v-model="password" autocomplete="current-password"
    /></label>
    <p role="alert" v-if="error" class="danger">{{ error }}</p>
    <button class="primary" :disabled="busy">{{ busy ? t('login.loggingIn') : t('nav.login') }}</button>
    <RouterLink to="/" class="text-link">{{ t('ui.back') }}</RouterLink>
  </form>
</template>
<script setup>
import { ref } from 'vue'
import { useI18n } from 'vue-i18n'
import { useRoute, useRouter } from 'vue-router'
import api from '../api'
import { useAuthStore } from '../stores/auth'
const route = useRoute(),
  router = useRouter(),
  auth = useAuthStore(),
  { t } = useI18n()
const username = ref(''),
  password = ref(''),
  busy = ref(false),
  error = ref('')
async function login() {
  busy.value = true
  try {
    const result = await api.post('/auth/admin/login', {
      username: username.value,
      password: password.value,
    })
    auth.setAuth(result.token, result.user)
    router.replace(/^\/(upload|admin)([/?]|$)/.test(route.query.next) ? route.query.next : '/admin')
  } catch (e) {
    error.value = e.error || t('login.failed')
  } finally {
    busy.value = false
  }
}
</script>
