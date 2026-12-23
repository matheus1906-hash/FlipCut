import './ui/style.css';
import { startApp } from './ui/app';
import { h, messageOf } from './ui/dom';

startApp().catch((e: unknown) => {
  console.error(e);
  document.body.replaceChildren(h('div', { className: 'fatal', role: 'alert' }, h('h1', {}, 'O FlipCut não conseguiu abrir'),
    h('p', {}, messageOf(e)), h('p', {}, 'Atualize o driver da placa de vídeo e abra de novo. Seus projetos continuam salvos.')));
});
