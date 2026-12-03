import { defineConfig, minimal2023Preset } from '@vite-pwa/assets-generator/config';

/** Gera favicon, ícones do PWA, ícone "maskable" (Android) e apple-touch-icon a partir de public/logo.svg. */
export default defineConfig({
  headLinkOptions: { preset: '2023' },
  preset: {
    ...minimal2023Preset,
    maskable: { ...minimal2023Preset.maskable, padding: 0.08, resizeOptions: { background: '#EDE8DF' } },
    apple: { ...minimal2023Preset.apple, padding: 0.06, resizeOptions: { background: '#EDE8DF' } },
  },
  images: ['public/logo.svg'],
});
