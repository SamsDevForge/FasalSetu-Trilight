import { defineConfig } from 'vite';
import react from '@vitejs/plugin-react';
import process from 'node:process';
const proxy = { '/api': process.env.TRILIGHT_API || 'http://127.0.0.1:8000' };
export default defineConfig({
  plugins: [react()],
  server: {
    proxy,
    fs: {
      deny: [
        '.env',
        '.env.*',
        '*.{crt,pem}',
        '**/.git/**',
        '**/.tools/**',
        '**/.packages/**',
        '**/backend/**',
        '**/data/**',
        '**/hardware/**',
        '**/*.sqlite3*',
        '**/*.backup',
      ],
    },
  },
  preview: { proxy },
});
