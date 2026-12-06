import { defineConfig } from 'vite';
import { fileURLToPath } from 'node:url';

const entry = path => fileURLToPath(new URL(path,import.meta.url));
export default defineConfig({
  plugins: [{
    name: 'hakoniwa-original-three',
    enforce: 'pre',
    resolveId(source, importer) {
      if (!importer || !/\/(?:hakoniwa\/|node_modules\/three-hakoniwa\/)/.test(importer)) return;
      if (source==='three' || source.startsWith('three/addons/')) {
        return this.resolve(source.replace(/^three/,'three-hakoniwa'),importer,{skipSelf:true});
      }
    }
  }],
  optimizeDeps: { exclude:['three-hakoniwa'] },
  build: { rollupOptions: { input: {
    main: entry('./index.html'),
    hakoniwa: entry('./hakoniwa/index.html'),
    legacy: entry('./legacy/index.html')
  } } }
});
