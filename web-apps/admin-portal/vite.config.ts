import { defineConfig } from 'vite';
import react from '@vitejs/plugin-react';
import path from 'path';
import { readFileSync } from 'fs';

const pkg = JSON.parse(readFileSync(path.resolve(__dirname, 'package.json'), 'utf8')) as {
  version: string;
};

/** Stamp version + deploy datetime into the UI on every build/push. */
const appVersion = (process.env.VITE_APP_VERSION || pkg.version || '0.0.0').trim();
const appBuildAt = (
  process.env.VITE_APP_BUILD_AT ||
  process.env.VITE_APP_BUILD_DATE ||
  new Date().toISOString()
).trim();

process.env.VITE_APP_VERSION = appVersion;
process.env.VITE_APP_BUILD_AT = appBuildAt;
process.env.VITE_APP_BUILD_DATE = appBuildAt.slice(0, 10);

export default defineConfig({
  plugins: [react()],
  define: {
    'import.meta.env.VITE_APP_VERSION': JSON.stringify(appVersion),
    'import.meta.env.VITE_APP_BUILD_AT': JSON.stringify(appBuildAt),
    'import.meta.env.VITE_APP_BUILD_DATE': JSON.stringify(appBuildAt.slice(0, 10)),
  },
  resolve: {
    alias: [
      {
        find: '@mart/app/styles.css',
        replacement: path.resolve(__dirname, '../../packages/mart-app/src/styles/mart-app.css'),
      },
      {
        find: '@mart/app',
        replacement: path.resolve(__dirname, '../../packages/mart-app/src'),
      },
      {
        find: '@mart/i18n',
        replacement: path.resolve(__dirname, '../../packages/mart-i18n/src'),
      },
    ],
  },
  server: {
    port: 5173,
    proxy: {
      '/api': {
        target: 'http://localhost:3000',
        changeOrigin: true,
      },
    },
  },
});
