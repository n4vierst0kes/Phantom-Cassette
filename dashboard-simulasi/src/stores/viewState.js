// Keadaan filter tiap halaman, disimpan selama sesi agar tetap sama saat kembali dari halaman detail.
import { reactive } from 'vue';

export const devicesView = reactive({
  q: '',
  status: [],
  depot: [],
  view: 'table',
  sort: { key: 'id', dir: 'asc' },
});

export const tripsView = reactive({
  tab: 'all',
  q: '',
  tiers: [],
  probes: [],
  codes: [],
  range: '7d',
  sort: { key: 'startedAt', dir: 'desc' },
  page: 1,
  pageSize: 25,
});

export const eventsView = reactive({
  tab: 'events',
  q: '',
  types: [],
  codes: [],
  probes: [],
  range: '24h',
  bucket: null,
  scoredOnly: false,
  sort: { key: 'at', dir: 'desc' },
  page: 1,
  pageSize: 50,
  alertStatus: 'open',
  alertQ: '',
  alertSort: { key: 'createdAt', dir: 'desc' },
  alertPage: 1,
});
