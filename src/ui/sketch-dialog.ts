import { tr } from '../i18n';
import { $, h } from './dom';

const W = 960, H = 540, COLORS = ['#17191d', '#d33a2c', '#2b6fd6', '#2f9e55', '#e8a33d', '#ffffff'];

/** Prancheta de storyboard: caneta, borracha e desfazer. Entende a pressão da caneta. */
export function openSketch(base: string | null, done: (file: File) => void) {
  const canvas = h('canvas', { width: W, height: H, className: 'sketch', 'aria-label': tr('Desenho do plano') }), g = canvas.getContext('2d')!;
  const past: ImageData[] = [];
  let color = COLORS[0], size = 5;
  g.fillStyle = '#fff'; g.fillRect(0, 0, W, H);
  g.lineCap = g.lineJoin = 'round';
  if (base) { const image = new Image(); image.onload = () => { const k = Math.min(W / image.width, H / image.height); g.drawImage(image, (W - image.width * k) / 2, (H - image.height * k) / 2, image.width * k, image.height * k); }; image.src = base; }
  canvas.onpointerdown = e => {
    canvas.setPointerCapture(e.pointerId);
    past.push(g.getImageData(0, 0, W, H));
    if (past.length > 20) past.shift();
    let last: [number, number] | null = null;
    const draw = (x: PointerEvent) => {
      const box = canvas.getBoundingClientRect();
      for (const p of x.getCoalescedEvents?.().length ? x.getCoalescedEvents() : [x]) {
        const at: [number, number] = [(p.clientX - box.left) / box.width * W, (p.clientY - box.top) / box.height * H];
        g.strokeStyle = color;
        g.lineWidth = size * (color === '#ffffff' ? 5 : 1) * (p.pointerType === 'pen' ? 0.4 + p.pressure * 1.6 : 1);
        g.beginPath(); g.moveTo(...last ?? at); g.lineTo(...at); g.stroke();
        last = at;
      }
    };
    draw(e);
    canvas.onpointermove = draw;
    canvas.onpointerup = canvas.onpointercancel = () => { canvas.onpointermove = null; };
  };
  const palette = h('div', { className: 'chips' }), show = () => palette.replaceChildren(...COLORS.map(c => {
    const dot = h('button', { 'aria-pressed': c === color, 'aria-label': c === '#ffffff' ? tr('Borracha') : tr('Cor'), title: c === '#ffffff' ? tr('Borracha') : c, className: 'dot', onclick: () => { color = c; show(); } });
    dot.style.background = c;
    return dot;
  }));
  show();
  const width = h('input', { type: 'range', min: 2, max: 24, value: size, 'aria-label': tr('Espessura') });
  width.oninput = () => { size = Number(width.value); };
  const save = () => canvas.toBlob(b => { if (b) done(new File([b], `${tr('Desenho')} ${new Date().toISOString().slice(0, 19).replaceAll(':', '-')}.png`, { type: 'image/png' })); dialog.close(); }, 'image/png');
  const dialog = h('dialog', { className: 'sketching' }, h('header', {}, h('h2', {}, tr('Desenhar o plano')), palette, width, h('button', { onclick: () => { const p = past.pop(); if (p) g.putImageData(p, 0, 0); } }, tr('Desfazer')), h('button', { onclick: () => { past.push(g.getImageData(0, 0, W, H)); g.fillStyle = '#fff'; g.fillRect(0, 0, W, H); } }, tr('Limpar'))), canvas,
    h('div', { className: 'buttons' }, h('button', { onclick: () => dialog.close() }, tr('Cancelar')), h('button', { className: 'primary', onclick: save }, tr('Usar este desenho'))));
  dialog.onclose = () => dialog.remove();
  $('body').append(dialog);
  dialog.showModal();
}
