import { defineConfig } from 'vite';
import { fileURLToPath } from 'node:url';

const page = (path) => fileURLToPath(new URL(path, import.meta.url));

export default defineConfig({
  build: {
    rollupOptions: {
      input: {
        hub: page('./index.html'),
        berlayar: page('./src/games/berlayar/index.html'),
        galaxy: page('./src/games/galaxy/index.html'),
        melayang: page('./src/games/melayang/index.html'),
        ludo: page('./src/games/ludo/index.html'),
        'ular-v2': page('./src/games/ular-v2/index.html'),
        jaringan: page('./src/games/jaringan/index.html'),
        tumpuk: page('./src/games/tumpuk/index.html'),
      },
    },
  },
});
