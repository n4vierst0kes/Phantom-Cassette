<script setup>
import { ref, computed, watch } from 'vue';
import UiModal from '../ui/UiModal.vue';
import UiButton from '../ui/UiButton.vue';
import UiField from '../ui/UiField.vue';
import UiInput from '../ui/UiInput.vue';
import UiTextarea from '../ui/UiTextarea.vue';
import UiSelect from '../ui/UiSelect.vue';
import UiSwitch from '../ui/UiSwitch.vue';
import { useFleet } from '../../stores/fleet.js';
import { useUi } from '../../stores/ui.js';
import { DEPOTS } from '../../data/fleet.js';
import { TOPIC_ROOT } from '../../stores/settings.js';
import { presentation, vt } from '../../lib/presentation.js';

const fleet = useFleet();
const ui = useUi();
const open = computed({ get: () => ui.addDevice, set: (v) => (ui.addDevice = v) });
const form = ref({});
const touched = ref(false);
const depotOptions = computed(() => [...DEPOTS, 'Lab IoT (meja demo)'].map((d) => ({ value: d, label: vt(d) })));

function nextId() {
  for (let i = 1; i < 100; i++) {
    const id = `probe${String(i).padStart(2, '0')}`;
    if (!fleet.devices[id]) return id;
  }
  return '';
}
watch(open, (o) => {
  if (!o) return;
  touched.value = false;
  const id = nextId();
  form.value = { id, name: '', depot: DEPOTS[0], hasBattery: true, notes: '', autopilot: false };
});

const ID_RE = /^[a-z0-9][a-z0-9_-]{2,31}$/;
const errors = computed(() => {
  const e = {};
  const id = (form.value.id || '').trim();
  if (!ID_RE.test(id)) e.id = '3–32 karakter: huruf kecil, angka, - atau _ (tanpa spasi dan /)';
  else if (fleet.devices[id]) e.id = `ID ${id} sudah dipakai`;
  else if (id === 'ctx') e.id = '"ctx" dipakai untuk topik konteks';
  if ((form.value.name || '').trim().length > 40) e.name = 'Maksimal 40 karakter';
  return e;
});
const valid = computed(() => !Object.keys(errors.value).length);

function submit() {
  touched.value = true;
  if (!valid.value) return;
  const id = form.value.id.trim();
  try {
    fleet.registerDevice({
      id,
      name: form.value.name.trim() || id,
      depot: form.value.depot,
      hasBattery: form.value.hasBattery,
      notes: form.value.notes.trim(),
      autopilot: form.value.autopilot,
      fw: 'sim-v1.0',
    });
    open.value = false;
    ui.toast({
      tone: 'good',
      title: `Probe ${id} ditambahkan`,
      detail: presentation.video ? 'Probe terdaftar dan mulai mengirim status serta telemetri.' : 'Probe virtual mulai mengirim status dan telemetri.',
      action: { label: 'Detail', run: () => (ui.deviceDrawer = id) },
    });
  } catch (err) {
    ui.toast({ tone: 'warning', title: 'Gagal menambah probe', detail: err.message });
  }
}
</script>

<template>
  <UiModal v-model:open="open" title="Tambah probe" :description="presentation.video ? 'Daftarkan probe baru. ID dipakai di topik MQTT, sama seperti PROBE_ID di firmware.' : 'Tambahkan probe virtual ke simulasi. ID dipakai di topik MQTT tiruan, sama seperti PROBE_ID di firmware.'" :width="540">
    <form id="add-probe-form" novalidate @submit.prevent="submit">
      <div class="field-row">
        <UiField label="ID probe" for="ap-id" :error="touched ? errors.id : ''" hint="Contoh: probe13">
          <UiInput id="ap-id" v-model="form.id" mono maxlength="32" :invalid="touched && !!errors.id" />
        </UiField>
        <UiField label="Nama tampilan" for="ap-name" optional :error="touched ? errors.name : ''">
          <UiInput id="ap-name" v-model="form.name" placeholder="Kaset KD-13" maxlength="40" />
        </UiField>
      </div>
      <UiField label="Depo / lokasi" for="ap-depot">
        <UiSelect id="ap-depot" v-model="form.depot" :options="depotOptions" block label="Depo" />
      </UiField>
      <UiField label="Catatan" for="ap-notes" optional>
        <UiTextarea id="ap-notes" v-model="form.notes" :rows="2" maxlength="200" placeholder="Mis. nomor seri, kondisi pemasangan" />
      </UiField>
      <div class="ap__switches">
        <UiSwitch v-model="form.hasBattery" label="Baterai terpasang" description="Matikan bila probe memakai USB 5 V saja (tegangan baterai dibaca 0 V)." />
        <UiSwitch
          v-if="!presentation.video"
          v-model="form.autopilot"
          label="Gerakkan otomatis (autopilot simulasi)"
          description="Probe virtual menjalani trip contoh sendiri. Bisa diubah nanti di Pantauan langsung."
        />
      </div>
      <div class="ap__topics">
        <p class="section-title">{{ presentation.video ? 'Topik MQTT probe ini' : 'Topik MQTT tiruan probe ini' }}</p>
        <code v-for="k in ['status', 'telemetry', 'event', 'cmd']" :key="k" class="mono">{{ TOPIC_ROOT }}/{{ form.id || '{id}' }}/{{ k }}</code>
      </div>
    </form>
    <template #footer>
      <UiButton variant="ghost" @click="open = false">Batal</UiButton>
      <UiButton variant="primary" type="submit" form="add-probe-form" :disabled="touched && !valid">Tambah probe</UiButton>
    </template>
  </UiModal>
</template>

<style scoped>
.ap__switches {
  display: grid;
  gap: 14px;
  margin-top: 18px;
  padding-top: 16px;
  border-top: 1px solid var(--border);
}
.ap__topics {
  margin-top: 18px;
  display: flex;
  flex-wrap: wrap;
  gap: 6px;
}
.ap__topics .section-title {
  width: 100%;
  margin-bottom: 2px;
}
.ap__topics code {
  padding: 3px 7px;
  border-radius: 5px;
  background: var(--surface-3);
  font-size: 11.5px;
  color: var(--text-2);
}
</style>
