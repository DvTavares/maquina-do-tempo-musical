import { defineConfig } from 'vitest/config';
import react from '@vitejs/plugin-react';

// `npm run build` gera um site comum em dist/.
// `npm run build:single` (mode "single") gera um único index.html com tudo embutido,
// que pode ser aberto direto no navegador ou publicado em qualquer lugar.
export default defineConfig(({ mode }) => ({
  base: './',
  plugins: [react()],
  build: {
    target: 'es2022',
    assetsInlineLimit: mode === 'single' ? 100_000_000 : 4096,
    cssCodeSplit: mode !== 'single',
  },
  test: {
    include: ['tests/unit/**/*.test.ts'],
    environment: 'node',
  },
}));
