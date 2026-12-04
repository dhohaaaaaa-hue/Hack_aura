import { defineConfig } from 'vite';
import react from '@vitejs/plugin-react';

export default defineConfig({
  base: '/dashboard/',
  plugins: [react()],
  server: {
    port: 5173,
    proxy: { '/api': 'http://localhost:3000', '/docs': 'http://localhost:3000', '/files': 'http://localhost:3000', '/e': 'http://localhost:3000', '/verify': 'http://localhost:3000' },
  },
});
