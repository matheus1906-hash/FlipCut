import { PLATFORMS, coveredBy, isVertical, platformById } from '../core/platforms';
import type { Project } from '../core/types';
import { tr } from '../i18n';
import { $, h, svg } from './dom';

const KEY = 'flipcut-moldura', W = 1080, H = 1920;

/** Moldura do aplicativo por cima da prévia. Só ajuda a enxergar: nunca sai no vídeo. */
export class Guides {
  private chosen = localStorage.getItem(KEY) ?? '';
  readonly select = h('select', { id: 'guides' });
  private root = h('div', { id: 'guide', hidden: true });

  constructor(private project: () => Project) {
    this.select.onchange = () => { this.chosen = this.select.value; localStorage.setItem(KEY, this.chosen); this.render(); };
    $('#screen').append(this.root);
  }

  /** Liga uma moldura, se nenhuma estiver escolhida. */
  suggest(id: string) { if (!platformById(this.chosen)) { this.chosen = id; localStorage.setItem(KEY, id); } this.render(); }

  render() {
    const p = this.project(), platform = platformById(this.chosen), tall = isVertical(p);
    this.select.replaceChildren(h('option', { value: '' }, tr('Sem moldura')), ...PLATFORMS.map(x => h('option', { value: x.id, selected: x.id === platform?.id }, x.label)));
    this.select.setAttribute('aria-label', tr('Moldura do aplicativo'));
    this.select.title = tr('Mostra o que os botões do aplicativo cobrem. Não sai no vídeo.');
    this.select.disabled = !tall;
    this.root.hidden = !tall || !platform;
    if (this.root.hidden || !platform) return;
    const { zone: z } = platform, ink = { fill: '#fff', 'fill-opacity': 0.85 }, side = W - (z.rail?.width ?? z.right) / 2, foot = H - z.bottom;
    const line = (x: number, y: number, width: number, height = 26) => svg('rect', { x, y, width, height, rx: height / 2, ...ink });
    this.root.replaceChildren(svg('svg', { viewBox: `0 0 ${W} ${H}`, 'aria-hidden': 'true' },
      ...coveredBy(platform).map(b => svg('rect', { x: b.x * W, y: b.y * H, width: b.width * W, height: b.height * H, class: 'covered' })),
      svg('rect', { x: z.left, y: z.top, width: W - z.left - z.right, height: H - z.top - z.bottom, class: 'free' }),
      // Desenho genérico: perfil, texto da publicação, botões e barra de baixo.
      svg('circle', { cx: 100, cy: foot + 250, r: 42, ...ink }), line(165, foot + 236, 260, 30), line(60, foot + 330, 560), line(60, foot + 374, 430), line(60, H - 60, W - 120, 8),
      ...[0, 1, 2, 3].map(i => svg('circle', { cx: Math.min(W - 70, side), cy: Math.max(foot - 260, 900) + i * 170, r: 40, ...ink })), line(60, 130, 210, 30)),
    h('span', { className: 'guide-name' }, `${platform.label}${platform.official ? '' : ` · ${tr('medida aproximada')}`}`));
  }
}
