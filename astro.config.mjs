import react from '@astrojs/react';
import sitemap from '@astrojs/sitemap';
import tailwindcss from '@tailwindcss/vite';
import { defineConfig } from 'astro/config';

// Development-only pages for /strandparken: the UI gallery and Sundhed with made-up numbers. They live outside src/pages and
// are injected only for `astro dev`, so a production build never contains them.
const strandparkenGallery = {
  name: 'strandparken-gallery',
  hooks: {
    'astro:config:setup': ({ command, injectRoute }) => {
      if (command !== 'dev') return;
      injectRoute({ pattern: '/strandparken/galleri', entrypoint: './src/dev/strandparken/gallery.astro' });
      injectRoute({ pattern: '/strandparken/sundhed-demo', entrypoint: './src/dev/strandparken/sundhed-demo.astro' });
    },
  },
};

export default defineConfig({
  site: 'https://jonasjlc.github.io',
  integrations: [
    react(),
    strandparkenGallery,
    // /ferie/ (with its subpages), /gave/ and /strandparken/ are unlisted, so keep them out of the sitemap.
    sitemap({ filter: (page) => !/\/(ferie|gave|strandparken)(\/|$)/.test(page) }),
  ],
  vite: {
    plugins: [tailwindcss()],
  },
});
