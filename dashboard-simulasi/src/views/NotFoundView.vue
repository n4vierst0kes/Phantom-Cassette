<script setup>
import { Compass } from '@lucide/vue';
import UiEmpty from '../components/ui/UiEmpty.vue';
import UiButton from '../components/ui/UiButton.vue';
</script>

<template>
  <div class="page">
    <UiEmpty :icon="Compass" title="Halaman tidak ditemukan" description="Alamat ini tidak ada di konsol. Mungkin trip atau probe yang dicari sudah dihapus.">
      <UiButton variant="primary" to="/">Ke Ringkasan</UiButton>
    </UiEmpty>
  </div>
</template>
