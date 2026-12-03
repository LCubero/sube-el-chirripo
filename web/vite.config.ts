import { defineConfig } from 'vite';

export default defineConfig(({ mode }) => ({
  base: '/sube-el-chirripo/',
  ...(mode === 'e2e' && {
    build: { outDir: 'dist-e2e' },
    plugins: [{
      name: 'chirripo-test-wallet',
      enforce: 'pre',
      resolveId(id, importer) {
        if (id === './wallet.ts' && importer && /\/src\/[^/]+$/.test(importer)) {
          return this.resolve('../e2e/test-wallet.ts', importer);
        }
      },
    }],
  }),
}));
