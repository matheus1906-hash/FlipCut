import {
  activeSide, findClip, flipClip, maxDuration, mediaOf, replaceMedia, removeClip, setSpeed, settle,
  type Color, type Side,
} from './model';
import type { Store } from './store';
import { $, h } from './dom';

const COLORS: [keyof Color, string][] = [
  ['exposure', 'Exposição'], ['contrast', 'Contraste'], ['shadows', 'Sombras'], ['highlights', 'Realces'],
  ['temperature', 'Temperatura'], ['tint', 'Matiz'], ['saturation', 'Saturação'],
];

const percent = (v: number) => `${Math.round(v * 100)}%`;
const signed = (v: number) => `${v > 0 ? '+' : ''}${Math.round(v * 100)}`;

export function renderInspector(store: Store, id: string | null) {
  const root = $('#inspector');
  const p = store.project;
  const found = findClip(p, id);
  root.classList.toggle('side-b', found?.clip.active === 1);
  if (!found) {
    root.replaceChildren(h('p', { className: 'hint' }, 'Selecione um clipe para ajustar cor, tamanho, velocidade e som.'));
    return;
  }
  const { clip, track } = found;
  const side = activeSide(clip);
  const media = mediaOf(p, side);
  const visual = track !== 'audio';

  const live = (fn: (s: Side) => void) => store.live(q => {
    const f = findClip(q, id);
    if (f) fn(activeSide(f.clip));
  });
  const slider = (label: string, value: number, min: number, max: number, show: (v: number) => string,
    set: (s: Side, v: number) => void, reset: number) => {
    const out = h('output', {}, show(value));
    const input = h('input', { type: 'range', min, max, step: 0.01, value, title: 'Clique duplo volta ao padrão' });
    const apply = (v: number) => { out.textContent = show(v); live(s => set(s, v)); };
    input.oninput = () => apply(+input.value);
    input.onchange = () => store.commit();
    input.ondblclick = () => { input.value = String(reset); apply(reset); store.commit(); };
    return h('label', { className: 'field' }, h('span', {}, label), input, out);
  };

  const sideButton = (i: 0 | 1) => h('button', {
    className: i ? 'b' : 'a', 'aria-pressed': clip.active === i,
    onclick: () => { if (clip.active !== i) store.update(q => flipClip(q, clip.id)); },
  }, i && !clip.sides[1] ? 'Criar lado B' : `Lado ${i ? 'B' : 'A'}`);

  const nodes: Node[] = [h('div', { className: 'sides' }, sideButton(0), sideButton(1))];

  if (media) {
    const pick = h('select', { className: 'wide', 'aria-label': 'Mídia deste lado' },
      ...p.media.filter(m => (m.kind === 'audio') === (track === 'audio'))
        .map(m => h('option', { value: m.id, selected: m.id === media.id }, m.name)));
    pick.onchange = () => {
      const m = p.media.find(x => x.id === pick.value);
      if (m) store.update(q => replaceMedia(q, clip.id, m));
    };
    nodes.push(h('h2', {}, 'Mídia deste lado'), pick);
  } else {
    const area = h('textarea', { className: 'wide', value: side.text, 'aria-label': 'Texto do título' });
    area.oninput = () => live(s => { s.text = area.value; });
    area.onchange = () => store.commit();
    const color = h('input', { type: 'color', className: 'wide', value: side.textColor, 'aria-label': 'Cor do texto' });
    color.oninput = () => live(s => { s.textColor = color.value; });
    color.onchange = () => store.commit();
    nodes.push(h('h2', {}, 'Texto'), area, color);
  }

  nodes.push(h('h2', {}, 'Tempo'));
  const dur = h('input', { type: 'number', min: 0.1, step: 0.1, value: side.duration.toFixed(2), 'aria-label': 'Duração em segundos' });
  dur.onchange = () => store.update(q => {
    const f = findClip(q, clip.id)!;
    const s = activeSide(f.clip);
    s.duration = Math.min(maxDuration(q, s), Math.max(0.1, +dur.value || s.duration));
    settle(q, f.track);
  });
  nodes.push(h('label', { className: 'row' }, 'Duração (s)', dur));
  if (media && media.kind !== 'image') {
    const speed = h('select', { 'aria-label': 'Velocidade' }, ...[0.25, 0.5, 0.75, 1, 1.25, 1.5, 2, 4]
      .map(v => h('option', { value: v, selected: v === side.speed }, `${String(v).replace('.', ',')}x`)));
    speed.onchange = () => store.update(q => setSpeed(q, clip.id, +speed.value));
    nodes.push(h('label', { className: 'row', style: 'margin-top:6px' }, 'Velocidade', speed));
  }
  if (media?.hasAudio) nodes.push(slider('Volume', side.volume, 0, 2, percent, (s, v) => { s.volume = v; }, 1));

  if (visual) {
    const mirror = h('input', { type: 'checkbox', checked: side.mirror });
    mirror.onchange = () => { live(s => { s.mirror = mirror.checked; }); store.commit(); };
    nodes.push(
      h('h2', {}, 'Cor'),
      ...COLORS.map(([k, label]) => slider(label, side.color[k], -1, 1, signed, (s, v) => { s.color[k] = v; }, 0)),
      h('h2', {}, 'Enquadramento'),
      slider('Tamanho', side.scale, 0.1, 4, percent, (s, v) => { s.scale = v; }, 1),
      slider('Horizontal', side.x, -1, 1, signed, (s, v) => { s.x = v; }, 0),
      slider('Vertical', side.y, -1, 1, signed, (s, v) => { s.y = v; }, 0),
      slider('Opacidade', side.opacity, 0, 1, percent, (s, v) => { s.opacity = v; }, 1),
      h('label', { className: 'check' }, mirror, 'Espelhar'),
    );
  }
  nodes.push(h('button', { className: 'wide', onclick: () => store.update(q => removeClip(q, clip.id)) }, 'Apagar clipe'));
  root.replaceChildren(...nodes);
}
