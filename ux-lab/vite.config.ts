import { defineConfig } from 'vite';
import react from '@vitejs/plugin-react';
import tailwind from 'tailwindcss';
import autoprefixer from 'autoprefixer';
import theme from '../tailwind.config.js';
import { SEED_EXERCISES, SEED_TEMPLATES } from '../src/db/seedPlanV2';

const server = { host: '0.0.0.0', port: 5180, strictPort: true };
const shared = [
  'index.css',
  'types/training.ts',
  'db/seedPlanV2.ts',
  'components/ui/ActivityRing.tsx',
  'components/ui/ModalSheet.tsx',
  'components/ui/SheetGesture.tsx',
  'components/ui/motionPhysics.ts',
];

export default defineConfig({
  root: 'ux-lab',
  publicDir: false,
  server,
  preview: server,
  build: { outDir: '../dist-ux', emptyOutDir: true },
  plugins: [
    {
      name: 'preview-boundary',
      enforce: 'pre',
      load(id) {
        const path = id.split('?')[0];
        if (/\/node_modules\/dexie(?:-react-hooks)?\//.test(path)) this.error('Dexie im Labor');
        const src = path.split('/src/')[1];
        if (!src || path.includes('/node_modules/')) return;
        if (!shared.includes(src)) this.error('Unzulässiges Modul: ' + src);
        // Keep weights, cues and machine setups out of the browser, even in development.
        if (src === 'db/seedPlanV2.ts') {
          const catalog = SEED_EXERCISES.map(({ id, name, primaryMuscle, secondaryMuscles, isUnilateral }) => ({
            id,
            name,
            primaryMuscle,
            secondaryMuscles,
            isUnilateral,
          }));
          return (
            'export const SEED_EXERCISES=' +
            JSON.stringify(catalog) +
            ';export const SEED_TEMPLATES=' +
            JSON.stringify(SEED_TEMPLATES)
          );
        }
      },
      generateBundle() {
        for (const id of this.getModuleIds()) {
          if (/dexie|workoutActions|DesignLabV3View|database\.ts|standards\.ts/.test(id))
            this.error('Unzulässiger Laufzeitimport: ' + id);
        }
      },
    },
    react(),
  ],
  css: {
    postcss: {
      plugins: [
        tailwind({
          ...theme,
          content: ['./ux-lab/**/*.{tsx,html}', './src/components/ui/{ModalSheet,ActivityRing}.tsx'],
        }),
        autoprefixer(),
      ],
    },
  },
});
