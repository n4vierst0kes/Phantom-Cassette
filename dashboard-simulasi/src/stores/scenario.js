// Skenario JSON yang sedang dimuat (Pengaturan › Skenario). Teksnya disimpan apa adanya di localStorage
// (pc-simulasi:skenario) supaya tetap ada setelah halaman dimuat ulang, termasuk draf yang belum valid.
import { defineStore } from 'pinia';
import { loadJson, saveJson } from '../lib/storage.js';
import { parseScenario } from '../sim/jsonScenario.js';
import { EXAMPLE_TEXT } from '../sim/contohSkenario.js';
import { useFleet } from './fleet.js';

const KEY = 'skenario';

export const useScenario = defineStore('scenario', {
  state: () => {
    const saved = loadJson(KEY, null);
    const text = typeof saved === 'string' && saved.trim() ? saved : EXAMPLE_TEXT;
    const result = parseScenario(text);
    return { text, result, active: result.ok ? result.scenario : null };
  },
  getters: {
    /** Skenario JSON sedang berjalan atau baru selesai (masih tampil di panel). */
    running(state) {
      const sc = useFleet().simUi.scenario;
      return !!sc && sc.json && !sc.done && !!state.active;
    },
  },
  actions: {
    /** Memeriksa dan menyimpan teks. Skenario yang dipakai tombol Jalankan hanya diganti bila teksnya valid. */
    setText(text) {
      this.text = text;
      this.result = parseScenario(text);
      if (this.result.ok) this.active = this.result.scenario;
      saveJson(KEY, text);
      return this.result;
    },
    useExample() {
      return this.setText(EXAMPLE_TEXT);
    },
    run() {
      if (!this.result.ok) return { ok: false, reason: 'Skenario JSON belum valid. Perbaiki galatnya di Pengaturan › Skenario.' };
      return useFleet().simRunJson(this.result.scenario);
    },
    stop() {
      useFleet().simStopScenario();
    },
    next() {
      return useFleet().simNextStep();
    },
    /** Jalankan bila belum berjalan, hentikan bila sedang berjalan (pintasan V lalu P). */
    toggle() {
      if (this.running) {
        this.stop();
        return { ok: true, stopped: true };
      }
      return this.run();
    },
  },
});
