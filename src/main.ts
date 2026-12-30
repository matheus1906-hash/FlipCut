import './ui/style.css';
import './ui/home.css';
import { tr } from './i18n';
import { startApp } from './ui/app';
import { loadFonts } from './engine/fonts';
import { isDesktop } from './engine/services';
import { h, messageOf } from './ui/dom';

/** Aberto pela linha de comando para um lote: sem tela de edição. */
const start = async () => isDesktop() && new URLSearchParams(location.search).has('lote') ? (await import('./ui/headless')).runLote() : startApp();

loadFonts().then(start).catch((e: unknown) => {
  console.error(e);
  document.body.replaceChildren(h('div', { className: 'fatal', role: 'alert' }, h('h1', {}, tr('O FlipCut não conseguiu abrir')),
    h('p', {}, messageOf(e)), h('p', {}, tr('Atualize o driver da placa de vídeo e abra de novo. Seus projetos continuam salvos.'))));
});
