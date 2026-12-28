import { defineConfig } from 'vitest/config';

// Vite 5 + Vitest v2 Config — Long-Span Cantilever Truss Challenge (Port 5173)
export default defineConfig({
  server: {
    port: 5173,
    open: true
  },
  build: {
    chunkSizeWarningLimit: 700
  },
  test: {
    environment: 'node',
    include: ['tests/**/*.test.js'],
    coverage: {
      provider: 'v8',
      include: [
        'src/config.js',
        'src/geometry.js',
        'src/loads.js',
        'src/fea.js',
        'src/capacity.js',
        'game/**/*.js'
      ],
      reporter: ['text', 'html']
    }
  }
});
