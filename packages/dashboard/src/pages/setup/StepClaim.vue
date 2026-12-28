<script setup lang="ts">
import { t } from '../../i18n'
</script>

<template>
  <section class="panel first-admin">
    <h1 class="page-title">{{ t('Finish installing OpenGateway') }}</h1>
    <p>{{ t('The first administrator must be created on the host before anyone can sign in.') }}</p>
    <p>{{ t('Installing it yourself? Run this command privately in the OpenGateway repository.') }}</p>
    <code>pnpm setup:admin</code>
    <p>{{ t('Add both values from .env.opengateway-admin to your host’s secrets, restart OpenGateway and refresh this page. Keep the file and password private.') }}</p>
    <p>{{ t('Someone else manages this installation? Ask them to finish setup and invite you.') }}</p>
  </section>
</template>

<style scoped>
.first-admin { display: grid; gap: 14px; max-width: 580px; margin: auto; padding: var(--card-pad); }
code { background: var(--raised); padding: 8px 12px; border-radius: var(--radius-control); }
</style>
