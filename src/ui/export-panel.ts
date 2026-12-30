import { SLOW, bottleneck, type Check, type CheckId, type Speeds, type Stage } from '../core/delivery';
import type { Budget } from '../core/resources';
import { ExportQueue, type Ticket } from '../engine/export-queue';
import { formatNumber, tr } from '../i18n';
import { $, download, h, messageOf, toast } from './dom';
import { icon, type IconName } from './icons';

const STAGE_NAMES: Record<Stage, string> = { read: 'Ler as mídias', draw: 'Desenhar a imagem e os efeitos', write: 'Comprimir o vídeo', sound: 'Misturar o som' };
const ADVICE: Record<Stage, string> = {
  read: 'Arquivos muito pesados ou num disco lento demoram para abrir. Copie as mídias para o disco do computador.',
  draw: 'Efeitos, cenas em 3D e muitas camadas pesam na placa de vídeo. Reduza o tamanho ou os quadros por segundo.',
  write: 'Use H.264 com a placa de vídeo, se houver. Sem ela, 720p ou 30 quadros por segundo aliviam o processador.',
  sound: 'Muitas trilhas com efeitos de som pesam no processador.',
};
const CHECK_NAMES: Record<CheckId, string> = { duration: 'Duração', size: 'Tamanho da imagem', rate: 'Quadros', sound: 'Som no arquivo', loudness: 'Volume percebido', captions: 'Legenda gravada na imagem' };
const SPEEDS_KEY = 'flipcut-ritmo';

export const showSpan = (s: number) => s < 60 ? `${Math.ceil(s)} s` : s < 3600 ? `${Math.floor(s / 60)} min ${String(Math.round(s % 60)).padStart(2, '0')} s`.replace(/ 00 s$/, '') : `${Math.floor(s / 3600)} h ${String(Math.round(s % 3600 / 60)).padStart(2, '0')} min`;
export const showBytes = (b: number) => b >= 1e9 ? `${formatNumber(b / 1e9, 1)} GB` : b >= 1e6 ? `${formatNumber(b / 1e6, b < 1e7 ? 1 : 0)} MB` : `${Math.max(1, Math.round(b / 1000))} kB`;
export const isSlow = (seconds: number, duration: number) => seconds > duration * SLOW && seconds > 5;

/** Explica a demora com o que foi medido, não com um palpite. */
export function whySlow(spent: Parameters<typeof bottleneck>[0], seconds: number, duration: number): string {
  const found = bottleneck(spent);
  const times = tr('Levou {times} vezes a duração do vídeo.', { times: formatNumber(seconds / duration, 1) });
  return found ? `${times} ${tr('O que mais segurou: {stage} ({percent}%).', { stage: tr(STAGE_NAMES[found.stage]), percent: Math.round(found.share * 100) })} ${tr(ADVICE[found.stage])}` : times;
}

/** Andamento em palavras: etapa, porcentagem e tempo que falta. */
export function progressText(t: Ticket): string {
  const percent = tr('{percent}% pronto', { percent: Math.floor(t.progress.ratio * 100) });
  if (t.state === 'waiting') return tr(t.paused ? 'Pausado' : 'Na fila');
  if (t.state === 'checking') return tr('Conferindo o arquivo: {percent}%', { percent: Math.floor(t.checking * 100) });
  if (t.paused) return `${tr('Pausado')} · ${percent}`;
  if (!t.progress.ratio) return tr('Preparando…');
  if (t.progress.ratio >= 1) return tr('Fechando o arquivo…');
  return percent + (t.left !== null && t.left > 5 ? ` · ${tr('faltam cerca de {time}', { time: showSpan(t.left) })}` : '');
}
export const engineText = ({ progress: { speed, workers, hardware } }: Ticket) => speed ? tr('{speed} quadros por segundo · {workers} trechos ao mesmo tempo · gravação pela {engine}', { speed: formatNumber(speed, speed < 10 ? 1 : 0), workers, engine: tr(hardware ? 'placa de vídeo' : 'CPU') }) : '';

const yesNo = (c: Check, value: string) => c.id === 'sound' || c.id === 'captions' ? tr(value === '1' ? 'Sim' : 'Não') : value.replace(/\d+\.(\d+)/g, (n, digits: string) => formatNumber(+n, digits.length));
const checkLine = (c: Check) => `${c.ok ? '✓' : '⚠'} ${tr(CHECK_NAMES[c.id])}: ${yesNo(c, c.got)}${c.ok ? '' : ` (${tr('pedido: {value}', { value: yesNo(c, c.want) })})`}`;

function reportLines(t: Ticket): string[] {
  const { outcome: o, order } = t;
  if (!o) return t.error ? [tr('A exportação falhou: {reason}', { reason: tr(t.error) })] : [tr('Cancelado')];
  const { report: r } = o, { duration } = r.expected;
  return [
    tr('{size} em {time}, pela {engine}', { size: showBytes(o.bytes), time: showSpan(r.seconds), engine: tr(r.hardware ? 'placa de vídeo' : 'CPU') }),
    ...(order.options.format.video && isSlow(r.seconds, duration) ? [whySlow(r.spent, r.seconds, duration)] : []),
    ...(r.retried ? [tr('A primeira tentativa falhou e o vídeo foi refeito pelo processador: {reason}', { reason: r.retried })] : []),
    ...o.checks.map(checkLine),
    ...(o.unchecked ? [`⚠ ${tr('Não foi possível conferir o arquivo: {reason}', { reason: tr(o.unchecked) })}`] : []),
    ...(o.loose ? [`⚠ ${tr('A legenda separada não foi gravada: {reason}', { reason: tr(o.loose) })}`] : []),
    ...(o.measured?.sha256 ? [`SHA-256: ${o.measured.sha256}`] : []),
  ];
}
/** O arquivo saiu como pedido? */
export const isClean = (t: Ticket) => !!t.outcome && !t.outcome.unchecked && !t.outcome.loose && t.outcome.checks.every(c => c.ok);
export function finishedText(t: Ticket): string {
  if (t.state === 'cancelled') return '';
  if (t.state === 'failed') return tr('A exportação falhou: {reason}', { reason: tr(t.error ?? '') });
  return `${tr(t.order.options.format.video ? 'Vídeo exportado.' : 'Áudio exportado.')} ${tr(isClean(t) ? 'Arquivo conferido.' : 'Veja os avisos na fila de exportação.')}`;
}

const loadSpeeds = (): Speeds => { try { return Object.fromEntries(Object.entries(JSON.parse(localStorage.getItem(SPEEDS_KEY) ?? '{}') as Record<string, unknown>).filter((e): e is [string, number] => typeof e[1] === 'number' && e[1] > 0)); } catch { return {}; } };

interface Row { root: HTMLElement; bar: HTMLProgressElement; text: HTMLElement; tools: HTMLElement; report: HTMLElement; shape: string }

/** Fila de exportação: um painel solto, para continuar editando enquanto os vídeos saem. */
export class ExportPanel {
  readonly queue: ExportQueue;
  private rows = new Map<Ticket, Row>();
  private list = h('div', { className: 'queue-list', role: 'list' });
  private foot = h('div', { className: 'buttons' });
  private root = h('section', { id: 'queue', className: 'panel', hidden: true, 'aria-label': tr('Fila de exportação') });
  private button = h('button', { id: 'show-queue', hidden: true, onclick: () => this.toggle() });
  private watchers = new Set<(t: Ticket) => void>();

  constructor(budget: () => Budget, onBusy: (on: boolean) => void) {
    this.queue = new ExportQueue(loadSpeeds(), {
      budget, busy: onBusy, change: t => { this.render(); if (t) for (const tell of this.watchers) tell(t); },
      learned: speeds => { try { localStorage.setItem(SPEEDS_KEY, JSON.stringify(speeds)); } catch { /* só perde a previsão */ } },
    });
    this.root.append(this.list, this.foot);
  }

  mount() { $('body').append(this.root); $('#export').before(this.button); }
  watch(tell: (t: Ticket) => void) { this.watchers.add(tell); return () => { this.watchers.delete(tell); }; }
  open() { this.root.hidden = false; this.render(); }
  private toggle() { this.root.hidden = !this.root.hidden; this.render(); }

  render() {
    const { tickets } = this.queue, waiting = tickets.filter(t => !t.over).length, running = this.queue.running;
    this.button.hidden = !tickets.length;
    this.button.textContent = running ? `${tr('Fila')} · ${Math.floor(running.progress.ratio * 100)}%${waiting > 1 ? ` · ${waiting}` : ''}` : tr('Fila');
    this.button.setAttribute('aria-expanded', String(!this.root.hidden));
    if (this.root.hidden) return;
    this.root.setAttribute('aria-label', tr('Fila de exportação'));
    for (const [t] of this.rows) if (!tickets.includes(t)) this.rows.delete(t);
    const order = tickets.map(t => { let row = this.rows.get(t); if (!row) this.rows.set(t, row = this.rowOf()); this.fill(t, row); return row.root; });
    if (order.length !== this.list.children.length || order.some((el, i) => this.list.children[i] !== el)) this.list.replaceChildren(...order);
    const over = tickets.some(t => t.over), key = `${over}${tickets.length}`;
    if (this.foot.dataset.key === key) return;
    this.foot.dataset.key = key;
    this.foot.replaceChildren(h('button', { disabled: !over, onclick: () => this.saveReport() }, tr('Salvar relatório')), h('button', { disabled: !over, onclick: () => this.queue.clear() }, tr('Limpar prontos')), h('button', { onclick: () => this.toggle() }, tr('Fechar')));
  }

  private rowOf(): Row {
    const bar = h('progress', { max: 1, value: 0 }), text = h('small', { role: 'status' }), tools = h('span', { className: 'group' }), report = h('div', { className: 'queue-report' });
    const root = h('article', { className: 'ticket', role: 'listitem' }, h('header', {}, h('b', {}), tools), bar, text, report);
    return { root, bar, text, tools, report, shape: '' };
  }

  private fill(t: Ticket, row: Row) {
    const { tickets } = this.queue, at = tickets.indexOf(t), free = (i: number) => tickets[i]?.state === 'waiting';
    row.bar.value = t.state === 'checking' ? 1 : t.progress.ratio;
    row.bar.hidden = t.over;
    row.text.textContent = t.state === 'done' ? tr(isClean(t) ? 'Pronto e conferido' : 'Pronto, com avisos') : t.state === 'failed' ? tr('Falhou') : t.state === 'cancelled' ? tr('Cancelado') : [progressText(t), t.state === 'running' && !t.paused ? engineText(t) : ''].filter(Boolean).join(' · ');
    const shape = [t.state, t.paused, t.state === 'waiting' && free(at - 1), t.state === 'waiting' && free(at + 1), t.order.place.name].join();
    if (shape === row.shape) return;
    row.shape = shape;
    row.root.dataset.state = t.state;
    row.root.querySelector('b')!.textContent = `${t.order.place.name} · ${tr(t.order.label)}`;
    const tool = (name: IconName, label: string, run: () => void, disabled = false) => h('button', { className: 'tool', title: tr(label), 'aria-label': tr(label), disabled, onclick: run }, icon(name));
    row.tools.replaceChildren(...(t.over ? [] : [
      ...(t.state === 'waiting' ? [tool('up', 'Fazer antes', () => this.queue.move(t, -1), !free(at - 1)), tool('down', 'Fazer depois', () => this.queue.move(t, 1), !free(at + 1))] : []),
      ...(t.state === 'checking' ? [] : [tool(t.paused ? 'play' : 'pause', t.paused ? 'Continuar' : 'Pausar', () => this.queue.pause(t, !t.paused))]),
      tool('close', 'Cancelar', () => this.queue.cancel(t)),
    ]));
    row.report.replaceChildren(...(t.over && t.state !== 'cancelled' ? reportLines(t).map(line => h('p', { className: line.startsWith('⚠') ? 'warning-line' : '' }, line)) : []));
  }

  private saveReport() {
    const text = this.queue.tickets.filter(t => t.over).map(t => [`${t.order.place.name} · ${tr(t.order.label)}`, ...reportLines(t)].join('\n')).join('\n\n');
    try { download(new Blob([text, '\n'], { type: 'text/plain' }), `${tr('Fila de exportação')}.txt`); } catch (e) { toast(messageOf(e)); }
  }
}
