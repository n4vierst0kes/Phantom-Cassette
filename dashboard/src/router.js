import { createRouter, createWebHashHistory } from 'vue-router';
import OverviewView from './views/OverviewView.vue';
import LiveView from './views/LiveView.vue';
import DevicesView from './views/DevicesView.vue';
import TripsView from './views/TripsView.vue';
import TripDetailView from './views/TripDetailView.vue';
import EventsView from './views/EventsView.vue';
import SettingsView from './views/SettingsView.vue';
import NotFoundView from './views/NotFoundView.vue';

// Hash history: dashboard tetap jalan saat dibuka langsung dari file (file://) tanpa server.
export const router = createRouter({
  history: createWebHashHistory(),
  routes: [
    { path: '/', name: 'overview', component: OverviewView, meta: { title: 'Ringkasan' } },
    { path: '/live/:id?', name: 'live', component: LiveView, meta: { title: 'Pantauan langsung' } },
    { path: '/perangkat', name: 'devices', component: DevicesView, meta: { title: 'Perangkat' } },
    { path: '/trip', name: 'trips', component: TripsView, meta: { title: 'Trip' } },
    { path: '/trip/:id', name: 'trip', component: TripDetailView, meta: { title: 'Detail trip', parent: 'trips' } },
    { path: '/kejadian', name: 'events', component: EventsView, meta: { title: 'Kejadian & alert' } },
    { path: '/pengaturan/:section?', name: 'settings', component: SettingsView, meta: { title: 'Pengaturan' } },
    { path: '/:pathMatch(.*)*', name: 'not-found', component: NotFoundView, meta: { title: 'Halaman tidak ditemukan' } },
  ],
  scrollBehavior() {
    const el = document.getElementById('main');
    if (el) el.scrollTop = 0;
    return { top: 0 };
  },
});
