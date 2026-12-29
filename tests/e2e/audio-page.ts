import { AUDIO_EFFECTS } from '../../src/core/catalog/audio';
import { AUDIO_PRESETS, effectsOfPreset, makeAudioEffect } from '../../src/core/catalog/audio-presets';
import type { Effect } from '../../src/core/types';
import { Chain, prepareSound, tailOfAll } from '../../src/engine/sound';

const RATE = 48_000, SECONDS = 1.6;

/** Fala de mentira: tons com volume variando, chiado e estalos, diferentes em cada lado. */
function voice(ctx: BaseAudioContext, seconds: number) {
  const buffer = new AudioBuffer({ length: Math.round(RATE * seconds), sampleRate: RATE, numberOfChannels: 2 });
  let seed = 7;
  const noise = () => { seed = (seed * 16807) % 2147483647; return seed / 1073741823.5 - 1; };
  for (const ch of [0, 1]) {
    const x = buffer.getChannelData(ch);
    seed = 7 + ch; // o ruído não pode depender da duração pedida
    for (let i = 0; i < x.length; i++) {
      const t = i / RATE, loud = 0.5 + 0.5 * Math.sin(t * 19 + ch);
      x[i] = loud * (0.22 * Math.sin(t * 2 * Math.PI * 180) + 0.12 * Math.sin(t * 2 * Math.PI * (1400 + ch * 90)) + 0.05 * Math.sin(t * 2 * Math.PI * 6500)) + noise() * 0.012 + 0.02 * Math.sin(t * 2 * Math.PI * 60);
    }
  }
  return new AudioBufferSourceNode(ctx, { buffer });
}
async function render(effects: Effect[], from = 0, seconds = SECONDS) {
  const ctx = new OfflineAudioContext(2, Math.round(seconds * RATE), RATE);
  await prepareSound(ctx);
  const chain = new Chain(ctx, effects, from), source = voice(ctx, from + seconds);
  source.connect(chain.input);
  chain.output.connect(ctx.destination);
  source.start(0, from);
  const out = await ctx.startRendering();
  return [out.getChannelData(0), out.getChannelData(1)];
}
const rms = (x: Float32Array, from = 0) => { let s = 0; for (let i = from; i < x.length; i++) s += x[i] ** 2; return Math.sqrt(s / (x.length - from)); };
const apart = (a: Float32Array[], b: Float32Array[]) => { let d = 0; for (const ch of [0, 1]) for (let i = 0; i < a[ch].length; i++) d = Math.max(d, Math.abs(a[ch][i] - b[ch][i])); return d; };

const plain = await render([]);
async function judge(name: string, effects: Effect[]): Promise<string[]> {
  try {
    const out = await render(effects), peak = Math.max(...out.map(x => x.reduce((m, v) => Math.max(m, Math.abs(v)), 0)));
    if (out.some(x => x.some(v => !Number.isFinite(v)))) return [`${name}: valores inválidos`];
    const problems: string[] = [];
    if (Math.max(rms(out[0], RATE / 2), rms(out[1], RATE / 2)) < 0.002) problems.push(`${name}: silêncio`);
    if (peak > 4) problems.push(`${name}: volume perigoso (${peak.toFixed(1)})`);
    if (apart(out, plain) < 1e-3) problems.push(`${name}: não muda o som`);
    return problems;
  } catch (e) { return [`${name}: ${(e as Error).message}`]; }
}
/** Um toque curto e depois silêncio: nenhum eco pode voltar mais alto do que começou. */
async function runaway(id: string, params: number[]): Promise<string[]> {
  const LENGTH = 9, ctx = new OfflineAudioContext(2, LENGTH * RATE, RATE);
  await prepareSound(ctx);
  const chain = new Chain(ctx, [makeAudioEffect(id, params)], 0), source = voice(ctx, 0.15);
  source.connect(chain.input);
  chain.output.connect(ctx.destination);
  source.start();
  const x = (await ctx.startRendering()).getChannelData(0);
  const early = rms(x.subarray(0, 3 * RATE)), late = rms(x.subarray((LENGTH - 2) * RATE));
  return late > 0.005 && late > early ? [`${id} (${params.map(v => +v.toFixed(2))}): cresce sozinho, de ${early.toFixed(3)} para ${late.toFixed(3)}`] : [];
}
const PART = 20;
const all = async <T>(items: T[], from: number, one: (x: T) => Promise<string[]>) => { const out: string[] = []; for (const x of items.slice(from, from + PART)) out.push(...await one(x)); return out; };

Object.assign(window, { bench: {
  part: PART,
  count: () => ({ effects: AUDIO_EFFECTS.length, runaways: AUDIO_EFFECTS.length, presets: AUDIO_PRESETS.length }),
  effects: (from: number) => all(AUDIO_EFFECTS, from, async e => {
    const start = await judge(e.id, [makeAudioEffect(e.id)]);
    // Equalizadores e ajustes nascem neutros: precisam agir quando alguém mexe neles.
    if (start.length === 1 && start[0].endsWith('não muda o som')) return judge(e.id, [makeAudioEffect(e.id, e.params.map(q => q.min + (q.max - q.min) * (q.label === 'Limiar' ? 0.95 : 0.7)))]);
    const wild = await judge(e.id, [makeAudioEffect(e.id, e.params.map(q => q.max))]);
    return [...start, ...wild.filter(p => /inválidos|rror/.test(p)).map(p => `${p} no máximo`)];
  }),
  /** Com o retorno no máximo, nos tempos mais curto e mais longo. */
  runaways: (from: number) => all(AUDIO_EFFECTS, from, async e => [
    ...await runaway(e.id, e.params.map(q => q.max)),
    ...await runaway(e.id, e.params.map(q => q.unit === 'ms' ? q.initial : q.max)),
  ]),
  presets: (from: number) => all(AUDIO_PRESETS, from, p => judge(p.id, effectsOfPreset(p))),
  /** Exportar em blocos precisa soar igual a exportar de uma vez: as emendas não podem estalar. */
  seams: async (ids: string[]) => {
    const problems: string[] = [];
    for (const id of ids) {
      const effects = [makeAudioEffect(id)], lead = Math.min(3, Math.max(0.5, tailOfAll(effects)));
      const whole = await render(effects, 0, lead + 0.7), block = await render(effects, 0.3, lead + 0.4);
      const [a, b] = [whole, block].map((x, i) => x.map(ch => ch.slice(Math.round(((i ? 0 : 0.3) + lead) * RATE))));
      const jump = apart(a, b);
      if (jump > 0.03) problems.push(`${id}: emenda de ${jump.toFixed(3)}`);
    }
    return problems;
  },
} });
