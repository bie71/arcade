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
        racing: page('./src/games/racing/index.html'),
        ludo: page('./src/games/ludo/index.html'),
      },
    },
  },
});
