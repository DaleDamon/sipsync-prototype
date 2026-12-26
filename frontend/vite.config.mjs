import { defineConfig } from 'vite';
import react from '@vitejs/plugin-react';

export default defineConfig({
  plugins: [react()],
  envPrefix: 'REACT_APP_',
  server: { port: 3000, strictPort: true }, // the backend accepts this address
  build: {
    outDir: 'build', // the folder Render publishes
    assetsDir: 'static',
    target: ['es2020', 'safari14', 'chrome87', 'firefox78'],
    chunkSizeWarningLimit: 1500,
  },
  test: {
    globals: true,
    environment: 'jsdom',
    environmentOptions: { jsdom: { url: 'http://localhost/' } },
    setupFiles: './src/setupTests.js',
    include: ['src/**/*.test.{js,jsx}'],
    testTimeout: 15000,
    silent: true,
  },
});
