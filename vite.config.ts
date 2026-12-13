import path from 'path';
import { defineConfig } from 'vite';
import react from '@vitejs/plugin-react';
import tailwindcss from '@tailwindcss/vite';

export default defineConfig(() => {
    return {
      server: {
        port: 3000,
        host: '0.0.0.0',
        allowedHosts: true,
        cors: true,
      },
      preview: {
        port: 3000,
        host: '0.0.0.0',
        allowedHosts: true,
        cors: true,
      },
      plugins: [react(), tailwindcss()],
      resolve: {
        alias: {
          '@': path.resolve(__dirname, '.'),
        }
      },
      build: {
        rollupOptions: {
          output: {
            manualChunks(id) {
              if (id.includes('node_modules')) {
                if (id.includes('react-dom') || id.includes(`${path.sep}react${path.sep}`) || id.includes('/react/')) {
                  return 'vendor-react';
                }
                if (id.includes('lucide-react')) {
                  return 'vendor-icons';
                }
                if (id.includes('zod')) {
                  return 'vendor-zod';
                }
                if (id.includes('zustand') || id.includes('immer')) {
                  return 'vendor-state';
                }
                return 'vendor-misc';
              }
              if (id.includes('catalogData')) {
                return 'catalog-data';
              }
            },
          },
        },
      },
    };
});
