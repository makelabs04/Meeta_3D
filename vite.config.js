import { defineConfig } from 'vite';
import { fileURLToPath } from 'node:url';

export default defineConfig({
  base: './',
  build: {
    rollupOptions: {
      input: {
        main: fileURLToPath(new URL('./index.html', import.meta.url)),
        workspace: fileURLToPath(new URL('./meetaworkspace.html', import.meta.url)),
        college: fileURLToPath(new URL('./college.html', import.meta.url))
      }
    }
  }
});
