import './ui/style.css';
import { tr } from './i18n';
import { startApp } from './ui/app';
import { h, messageOf } from './ui/dom';

startApp().catch((e: unknown) => {
  console.error(e);
  document.body.replaceChildren(h('div', { className: 'fatal', role: 'alert' }, h('h1', {}, tr('O FlipCut não conseguiu abrir')),
    h('p', {}, messageOf(e)), h('p', {}, tr('Atualize o driver da placa de vídeo e abra de novo. Seus projetos continuam salvos.'))));
});
