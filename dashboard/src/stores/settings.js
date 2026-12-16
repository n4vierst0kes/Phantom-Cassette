import { defineStore } from 'pinia';
import { DEFAULT_RULES } from '../domain/constants.js';
import { loadJson, saveJson } from '../lib/storage.js';

const KEY = 'settings';

function randomClientId() {
  return 'pc-dashboard-' + Math.random().toString(16).slice(2, 8);
}

export const DEFAULT_CONNECTION = {
  source: 'sim',
  url: 'wss://broker.hivemq.com:8884/mqtt',
  username: '',
  password: '',
  rememberPassword: false,
  root: 'pc',
  clientId: '',
  retainContext: true,
};

export const DEFAULT_SIM = { speed: 1, autopilot: true, anomaly: 'normal' };

export const DEFAULT_PREFS = {
  theme: 'system',
  density: 'comfortable',
  sound: false,
  desktopNotify: false,
  operatorName: 'Operator Demo',
  sidebarCollapsed: false,
};

const clone = (o) => JSON.parse(JSON.stringify(o));

export function isPublicBroker(url) {
  return /broker\.hivemq\.com|test\.mosquitto\.org|broker\.emqx\.io/i.test(url || '');
}

export const useSettings = defineStore('settings', {
  state: () => {
    const saved = loadJson(KEY, {});
    const connection = { ...DEFAULT_CONNECTION, clientId: randomClientId(), ...(saved.connection || {}) };
    if (!connection.rememberPassword) connection.password = '';
    return {
      rules: { ...clone(DEFAULT_RULES), ...(saved.rules || {}), weights: { ...DEFAULT_RULES.weights, ...(saved.rules?.weights || {}) } },
      connection,
      sim: { ...DEFAULT_SIM, ...(saved.sim || {}) },
      prefs: { ...DEFAULT_PREFS, ...(saved.prefs || {}) },
    };
  },
  actions: {
    persist() {
      const connection = { ...this.connection };
      if (!connection.rememberPassword) connection.password = '';
      saveJson(KEY, { rules: this.rules, connection, sim: this.sim, prefs: this.prefs });
    },
    setRules(rules) {
      this.rules = clone(rules);
      this.persist();
    },
    resetRules() {
      this.rules = clone(DEFAULT_RULES);
      this.persist();
    },
    setPref(key, value) {
      this.prefs[key] = value;
      this.persist();
    },
    setConnection(patch) {
      Object.assign(this.connection, patch);
      this.persist();
    },
    setSim(patch) {
      Object.assign(this.sim, patch);
      this.persist();
    },
  },
});
