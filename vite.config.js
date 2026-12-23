import { defineConfig } from 'vite';
import { fileURLToPath } from 'node:url';

const page = (path) => fileURLToPath(new URL(path, import.meta.url));

export default defineConfig({
  build: {
    rollupOptions: {
      input: {
        hub: page('./index.html'),
        asteroid: page('./src/games/asteroid/index.html'),
        galaxy: page('./src/games/galaxy/index.html'),
      },
    },
  },
});
