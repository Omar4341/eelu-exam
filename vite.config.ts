import { publicDefinitions, publicNames } from './config/publicEnv';
import { defineConfig, loadEnv } from 'vite';
import react from '@vitejs/plugin-react';
import tailwindcss from '@tailwindcss/vite';

export default defineConfig(({ mode, command, isPreview }) => ({
  // Disable prefix-based forwarding. Only these three public constants reach the app.
  envPrefix: [],
  define: publicDefinitions(
    mode === 'test' || isPreview ? {} : loadEnv(mode, process.cwd(), publicNames),
    command === 'build' && mode !== 'test'
  ),
  plugins: [react(), tailwindcss()],
  build: {
    rollupOptions: {
      output: {
        manualChunks(id) {
          if (!id.includes('node_modules')) return;
          if (id.includes('katex')) return 'vendor-katex';
          if (id.includes('gsap')) return 'vendor-gsap';
          if (id.includes('@supabase')) return 'vendor-supabase';
          if (id.includes('lucide-react')) return 'vendor-icons';
          if (id.includes('react-router') || id.includes('react-dom') || id.includes('/react/')) {
            return 'vendor-react';
          }
        },
      },
    },
  },
  server: {
    port: 5173,
    proxy: {
      '/api': {
        target: process.env.VITE_API_PROXY_TARGET || 'https://etqan-staging.etqan-ao.workers.dev',
        changeOrigin: true,
        headers: {
          Origin: 'http://localhost:5173',
        },
      },
    },
  },
  test: {
    environment: 'node',
    include: ['tests/**/*.test.ts'],
  },
}));
