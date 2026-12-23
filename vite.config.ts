import { defineConfig } from 'vite';

// base relativa: funciona em qualquer pasta, inclusive no GitHub Pages.
export default defineConfig({ base: './', build: { target: 'es2022' } });
