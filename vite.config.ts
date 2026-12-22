import { defineConfig } from 'vite';
import sitePages from './scripts/pages.ts';

export default defineConfig({
  root: 'src',
  publicDir: '../public',
  build: {
    outDir: '../dist',
    emptyOutDir: true,
    target: 'es2022',
  },
  plugins: [
    sitePages({
      src: 'src',
      site: 'https://romainpiau.dev',
      defaultLang: 'en',
      githubUser: 'WolfGang-PRoxa',
      iconsDir: 'public/icons',
      featured: {
        mm: { repo: 'minecraft-modding-manager', fallback: 'v2.7.0' },
        ula: { repo: 'universal-learn-academy', fallback: 'v2.13.0' },
        imp: { repo: 'interactive-music-player', fallback: 'v0.1.0' },
        lantern: { repo: 'lantern', fallback: 'v0.14.0' },
        // Appli web sans release : version de package.json sur main (branche en ligne), sinon celle-ci
        undercover: { repo: 'undercover-web', fallback: 'v0.10.0', packageVersion: 'main' },
      },
    }),
  ],
});
