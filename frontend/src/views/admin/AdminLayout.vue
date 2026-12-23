<template>
  <section class="admin">
    <div class="row page-heading">
      <h1 class="grow">{{ $t('admin.' + route.path.split('/').at(-1)) }}</h1>
      <RouterLink to="/" class="text-link mobile">{{ $t('ui.back') }}</RouterLink>
    </div>
    <RouterView />
  </section>
</template>
<script setup>
import { useRoute } from 'vue-router'
const route = useRoute()
</script>
