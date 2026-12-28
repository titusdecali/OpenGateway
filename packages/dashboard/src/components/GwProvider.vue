<script setup lang="ts">
import { providerName } from '../setup-state'
import GwProviderIcon from './GwProviderIcon.vue'

// The API service that handled the request can differ from the model publisher.
defineProps<{ provider: string }>()
</script>

<template>
  <span class="provider"><GwProviderIcon :name="provider" />{{ providerName(provider) }}</span>
</template>

<style scoped>
.provider { display: inline-flex; align-items: center; gap: 6px; vertical-align: middle; overflow-wrap: anywhere; }
</style>
