import { createApp } from 'vue';
import { createPinia } from 'pinia';
import './styles/fonts.css';
import './styles/tokens.css';
import './styles/base.css';
import './styles/components.css';
import App from './App.vue';
import { router } from './router.js';

const app = createApp(App);
app.use(createPinia());
app.use(router);
app.config.errorHandler = (err, _vm, info) => {
  console.error('[dashboard]', info, err);
};
app.mount('#app');
