import { defineConfig } from 'vite';
import react from '@vitejs/plugin-react';
import { fileURLToPath, URL } from 'node:url';

// https://vitejs.dev/config/
export default defineConfig({
  plugins: [react()],
  resolve: {
    alias: {
      '@': fileURLToPath(new URL('./src', import.meta.url)),
    },
  },
  optimizeDeps: {
    exclude: ['lucide-react'],
  },
  build: {
    rollupOptions: {
      output: {
        // Group stable third-party code into long-lived vendor chunks so
        // app-only deploys do not bust their cache (hashed filenames).
        // Vendor packages only depend downward (react-dom -> scheduler,
        // supabase-js -> its sub-packages, lucide-react -> react) and never
        // import app code, so no circular chunk dependencies are introduced
        // and the lazy page chunks from P3-01 keep their boundaries.
        manualChunks(id) {
          if (
            id.includes('node_modules/react') ||
            id.includes('node_modules/react-dom') ||
            id.includes('node_modules/scheduler')
          ) {
            return 'react-vendor';
          }

          if (id.includes('node_modules/@supabase/')) {
            return 'supabase-vendor';
          }

          if (id.includes('node_modules/lucide-react')) {
            return 'icons-vendor';
          }
        },
      },
    },
  },
});
