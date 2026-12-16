import { ref, onScopeDispose, getCurrentScope } from 'vue';

// Satu timer bersama untuk semua komponen yang menampilkan waktu relatif.
const now = ref(Date.now());
let users = 0;
let timer = null;

export function useNow() {
  users += 1;
  if (!timer) {
    timer = setInterval(() => {
      now.value = Date.now();
    }, 1000);
  }
  if (getCurrentScope()) {
    onScopeDispose(() => {
      users -= 1;
      if (users <= 0 && timer) {
        clearInterval(timer);
        timer = null;
        users = 0;
      }
    });
  }
  return now;
}
