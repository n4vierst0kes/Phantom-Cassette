// Keadaan antarmuka: toast, dialog konfirmasi, palet perintah, laci (drawer), dialog form.
import { defineStore } from 'pinia';

let toastSeq = 0;

export const useUi = defineStore('ui', {
  state: () => ({
    toasts: [],
    confirm: null,
    paletteOpen: false,
    shortcutsOpen: false,
    mobileNavOpen: false,
    deviceDrawer: null,
    eventDrawer: null,
    newTrip: { open: false, deviceId: null },
    addDevice: false,
    ackDialog: { open: false, ids: [] },
  }),
  actions: {
    toast({ tone = 'info', title, detail = '', action = null, timeout } = {}) {
      const id = ++toastSeq;
      const t = { id, tone, title, detail, action };
      this.toasts.push(t);
      if (this.toasts.length > 4) this.toasts.shift();
      const ms = timeout ?? (tone === 'critical' ? 9000 : 4500);
      if (ms > 0) setTimeout(() => this.dismiss(id), ms);
      return id;
    },
    dismiss(id) {
      this.toasts = this.toasts.filter((t) => t.id !== id);
    },
    ask({ title, message = '', confirmLabel = 'Lanjutkan', cancelLabel = 'Batal', tone = 'default' }) {
      return new Promise((resolve) => {
        this.confirm = { title, message, confirmLabel, cancelLabel, tone, resolve };
      });
    },
    resolveConfirm(value) {
      const c = this.confirm;
      this.confirm = null;
      c?.resolve(value);
    },
    openNewTrip(deviceId = null) {
      this.newTrip = { open: true, deviceId };
    },
    openAck(ids) {
      this.ackDialog = { open: true, ids: Array.isArray(ids) ? ids : [ids] };
    },
  },
});
