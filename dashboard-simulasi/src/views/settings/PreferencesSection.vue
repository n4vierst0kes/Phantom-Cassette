<script setup>
import { ref, computed, watch } from 'vue';
import { Monitor, Sun, Moon, Volume2, Keyboard, Check } from '@lucide/vue';
import UiSegmented from '../../components/ui/UiSegmented.vue';
import UiSwitch from '../../components/ui/UiSwitch.vue';
import UiInput from '../../components/ui/UiInput.vue';
import UiButton from '../../components/ui/UiButton.vue';
import UiKbd from '../../components/ui/UiKbd.vue';
import { useSettings } from '../../stores/settings.js';
import { useUi } from '../../stores/ui.js';
import { playAlertSound } from '../../lib/sound.js';
import { presentation, operatorLabel } from '../../lib/presentation.js';

const settings = useSettings();
const ui = useUi();

const themeOptions = [
  { value: 'system', label: 'Sistem', icon: Monitor },
  { value: 'light', label: 'Terang', icon: Sun },
  { value: 'dark', label: 'Gelap', icon: Moon },
];
const densityOptions = [
  { value: 'comfortable', label: 'Nyaman' },
  { value: 'compact', label: 'Padat' },
];
const pref = (key) => computed({ get: () => settings.prefs[key], set: (v) => settings.setPref(key, v) });
const theme = pref('theme');
const density = pref('density');
const collapsed = pref('sidebarCollapsed');
const sound = pref('sound');

// ---------------------------------------------------------------- operator
// Mode video: nama bawaan "Operator Demo" tampil sebagai nama netral (lihat lib/presentation.js)
const shown = () => operatorLabel(settings.prefs.operatorName);
const name = ref(shown());
const nameError = computed(() => {
  const n = name.value.trim();
  if (n.length < 2) return 'Minimal 2 karakter';
  if (n.length > 40) return 'Maksimal 40 karakter';
  return '';
});
const nameDirty = computed(() => name.value.trim() !== shown());
const nameSaved = ref(false);
function saveName() {
  if (nameError.value || !nameDirty.value) return;
  settings.setPref('operatorName', name.value.trim());
  name.value = name.value.trim();
  nameSaved.value = true;
  setTimeout(() => (nameSaved.value = false), 2000);
}
watch(
  () => [shown(), presentation.video],
  ([v], [old]) => {
    if (name.value.trim() === old) name.value = v; // belum diedit: ikuti nama tersimpan / mode video
  },
);

// ------------------------------------------------------------ notifikasi
const notifSupported = typeof window !== 'undefined' && 'Notification' in window;
const permission = ref(notifSupported ? Notification.permission : 'unsupported');
const desktop = computed(() => settings.prefs.desktopNotify && permission.value === 'granted');
const PERM_TEXT = {
  granted: 'Izin browser: diizinkan.',
  denied: 'Izin browser: diblokir. Ubah lewat ikon gembok di bilah alamat.',
  default: 'Browser akan meminta izin saat dinyalakan.',
  unsupported: 'Browser ini tidak mendukung notifikasi desktop.',
};
async function setDesktop(on) {
  if (!on) {
    settings.setPref('desktopNotify', false);
    return;
  }
  if (!notifSupported) return;
  let p = Notification.permission;
  if (p === 'default') {
    try {
      p = await Notification.requestPermission();
    } catch {
      p = 'denied';
    }
  }
  permission.value = p;
  if (p === 'granted') {
    settings.setPref('desktopNotify', true);
    ui.toast({ tone: 'good', title: 'Notifikasi desktop aktif', detail: 'Muncul saat tab dashboard tidak sedang dilihat' });
  } else {
    settings.setPref('desktopNotify', false);
    ui.toast({ tone: 'warning', title: 'Izin notifikasi tidak diberikan', detail: 'Ubah izin situs di pengaturan browser' });
  }
}
function testSound() {
  if (!playAlertSound()) ui.toast({ tone: 'warning', title: 'Audio tidak tersedia di browser ini' });
}
</script>

<template>
  <div class="set-section">
    <section class="set-card" aria-labelledby="pref-look">
      <header class="set-card__head">
        <div>
          <h2 id="pref-look" class="set-card__title">Tampilan</h2>
          <p class="set-card__desc">Disimpan di browser ini dan langsung berlaku.</p>
        </div>
      </header>
      <div class="set-card__body">
        <div class="set-row">
          <div class="set-row__text">
            <p class="set-row__label">Tema</p>
            <p class="set-row__desc">Sistem mengikuti pengaturan terang/gelap perangkat.</p>
          </div>
          <div class="set-row__control"><UiSegmented v-model="theme" :options="themeOptions" size="sm" label="Tema" /></div>
        </div>
        <div class="set-row">
          <div class="set-row__text">
            <p class="set-row__label">Kepadatan</p>
            <p class="set-row__desc">Padat memperkecil tinggi baris tabel dan jarak antarelemen, cocok untuk layar ruang kontrol.</p>
          </div>
          <div class="set-row__control"><UiSegmented v-model="density" :options="densityOptions" size="sm" label="Kepadatan" /></div>
        </div>
        <div class="set-row hide-tablet-row">
          <div class="set-row__text">
            <p class="set-row__label">Sidebar ringkas</p>
            <p class="set-row__desc">Hanya ikon di sisi kiri. Pintasan: <UiKbd>[</UiKbd></p>
          </div>
          <div class="set-row__control"><UiSwitch v-model="collapsed" aria-label="Sidebar ringkas" /></div>
        </div>
        <div class="set-row">
          <div class="set-row__text">
            <p class="set-row__label">Pintasan keyboard</p>
            <p class="set-row__desc">Palet perintah <UiKbd>Ctrl</UiKbd> <UiKbd>K</UiKbd>, pindah halaman <UiKbd>G</UiKbd> lalu huruf, trip baru <UiKbd>N</UiKbd>.</p>
          </div>
          <div class="set-row__control"><UiButton size="sm" :icon="Keyboard" @click="ui.shortcutsOpen = true">Lihat semua</UiButton></div>
        </div>
      </div>
    </section>

    <section class="set-card" aria-labelledby="pref-op">
      <header class="set-card__head">
        <div>
          <h2 id="pref-op" class="set-card__title">Operator</h2>
          <p class="set-card__desc">Nama ini dicatat di log trip saat Anda mengubah zona, mengirim perintah, atau meng-acknowledge alert.</p>
        </div>
      </header>
      <form class="set-card__body op" novalidate @submit.prevent="saveName">
        <UiInput v-model="name" label="Nama operator" :invalid="!!nameError" maxlength="40" class="op__input" @enter="saveName" />
        <UiButton type="submit" :disabled="!nameDirty || !!nameError">Simpan</UiButton>
        <span v-if="nameSaved" class="op__ok" role="status"><Check :size="14" :stroke-width="2.2" /> Tersimpan</span>
        <p v-if="nameError" class="op__err" role="alert">{{ nameError }}</p>
      </form>
    </section>

    <section class="set-card" aria-labelledby="pref-notif">
      <header class="set-card__head">
        <div>
          <h2 id="pref-notif" class="set-card__title">Notifikasi alert</h2>
          <p class="set-card__desc">Alert tier Tinggi selalu tampil sebagai banner dan di lonceng notifikasi. Pilihan di bawah menambah cara pemberitahuan.</p>
        </div>
      </header>
      <div class="set-card__body">
        <div class="set-row">
          <div class="set-row__text">
            <p class="set-row__label">Bunyi alert</p>
            <p class="set-row__desc">Dua nada singkat saat alert baru dibuat.</p>
          </div>
          <div class="set-row__control">
            <UiButton size="sm" variant="ghost" :icon="Volume2" @click="testSound">Tes bunyi</UiButton>
            <UiSwitch v-model="sound" aria-label="Bunyi alert" />
          </div>
        </div>
        <div class="set-row">
          <div class="set-row__text">
            <p class="set-row__label">Notifikasi desktop</p>
            <p class="set-row__desc">Muncul dari sistem operasi saat tab dashboard tidak sedang dilihat. {{ PERM_TEXT[permission] ?? '' }}</p>
          </div>
          <div class="set-row__control">
            <UiSwitch :model-value="desktop" :disabled="!notifSupported || permission === 'denied'" aria-label="Notifikasi desktop" @update:model-value="setDesktop" />
          </div>
        </div>
      </div>
    </section>
  </div>
</template>

<style scoped>
.op {
  display: flex;
  align-items: center;
  gap: 8px;
  flex-wrap: wrap;
}
.op__input {
  width: 280px;
  max-width: 100%;
}
.op__ok {
  display: inline-flex;
  align-items: center;
  gap: 4px;
  font-size: var(--fs-sm);
  color: var(--good-ink);
}
.op__err {
  flex-basis: 100%;
  font-size: var(--fs-sm);
  color: var(--critical-ink);
}
@media (max-width: 1023px) {
  .hide-tablet-row {
    display: none;
  }
}
</style>
