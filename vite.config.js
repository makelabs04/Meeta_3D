import { defineConfig } from 'vite';
import { fileURLToPath } from 'node:url';
import { existsSync } from 'node:fs';

// Keep the existing MEETA, workspace and college entries, and add traffic and hospital.
// The college page is optional for installations using the original ZIP.
const input = Object.fromEntries(
  Object.entries({ main: 'index.html', workspace: 'meetaworkspace.html', college: 'college.html', retail: 'meetashop.html', traffic: 'meetatraffic.html', hospital: 'meetahospital.html' })
    .map(([key, file]) => [key, fileURLToPath(new URL(`./${file}`, import.meta.url))])
    .filter(([, path]) => existsSync(path))
);
export default defineConfig({ base: './', build: { rollupOptions: { input } } });
