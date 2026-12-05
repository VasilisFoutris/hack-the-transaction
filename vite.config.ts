import { defineConfig } from 'vitest/config';
import react from '@vitejs/plugin-react';
import tailwindcss from '@tailwindcss/vite';
import { apiPlugin } from './dev/api-plugin.ts';

export default defineConfig({
  plugins: [react(), tailwindcss(), apiPlugin()],
  server: { port: 5173, strictPort: true },
  test: { include: ['server/**/*.test.ts', 'shared/**/*.test.ts', 'src/**/*.test.{ts,tsx}'], environment: 'node' },
});
