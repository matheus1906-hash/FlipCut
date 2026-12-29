import { AUDIO_EFFECTS } from '../../src/core/catalog/audio';
import { AUDIO_PRESETS, effectsOfPreset, makeAudioEffect } from '../../src/core/catalog/audio-presets';
import type { Effect } from '../../src/core/types';
import { addBus, setSend, toggleAutomation, setLevel } from '../../src/core/desk';
import { newProject } from '../../src/core/project';
import type { Project } from '../../src/core/types';
import { Desk } from '../../src/engine/desk';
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

/** Passa sons pela mesa inteira: cada trilha recebe dois tons, um em cada lado. */
async function mix(edit: (p: Project) => void, tones: [number, number][] = [[440, 440]]) {
  const p = newProject(), ctx = new OfflineAudioContext(2, RATE, RATE);
  edit(p);
  await prepareSound(ctx);
  const desk = new Desk(ctx, ctx.destination);
  desk.set(p, 0, (chain, effects) => chain.set(effects), true);
  desk.automate(p, 0, 1);
  tones.forEach((pair, i) => {
    const buffer = new AudioBuffer({ length: RATE, sampleRate: RATE, numberOfChannels: 2 });
    pair.forEach((f, ch) => { const x = buffer.getChannelData(ch); for (let k = 0; k < RATE; k++) x[k] = f ? 0.25 * Math.sin(k / RATE * 2 * Math.PI * f) : 0; });
    const source = new AudioBufferSourceNode(ctx, { buffer });
    source.connect(desk.input(p.tracks[i].id));
    source.start();
  });
  const out = await ctx.startRendering();
  return [0, 1].map(ch => out.getChannelData(ch));
}
const PLAIN_RMS = 0.25 * Math.SQRT1_2;
async function desk() {
  const problems: string[] = [], late = (x: Float32Array) => rms(x, RATE / 2);
  const expect = (what: string, got: number, wanted: number, slack = 0.01) => { if (Math.abs(got / PLAIN_RMS - wanted) > slack) problems.push(`${what}: ${(got / PLAIN_RMS).toFixed(3)}, esperado ${wanted}`); };
  const pair: [number, number][] = [[440, 440], [440, 440]];
  expect('canal neutro não muda nada', late((await mix(() => {}))[0]), 1, 1e-3);
  expect('grupo silenciado cala quem sai por ele', late((await mix(p => { p.tracks[0].out = addBus(p, 'g')!.id; p.buses[0].muted = true; }))[0]), 0);
  expect('grupo soma e regula', late((await mix(p => { p.tracks[0].out = p.tracks[1].out = addBus(p, 'g')!.id; p.buses[0].volume = 0.5; }, pair))[0]), 1);
  expect('envio depois do volume segue o canal', late((await mix(p => { setSend(p.tracks[0], addBus(p, 'g')!.id, 1); p.tracks[0].volume = 0.5; }))[0]), 1);
  expect('envio antes do volume não segue', late((await mix(p => { setSend(p.tracks[0], addBus(p, 'g')!.id, 1, true); p.tracks[0].volume = 0; }))[0]), 1);
  expect('trilha silenciada cala até o envio antes do volume', late((await mix(p => { setSend(p.tracks[0], addBus(p, 'g')!.id, 1, true); p.tracks[0].muted = true; }))[0]), 0);
  expect('laço entre grupos é impossível', late((await mix(p => { const [a, b] = [addBus(p, 'a')!, addBus(p, 'b')!]; a.out = b.id; b.out = a.id; p.tracks[0].out = a.id; }))[0]), 1);
  expect('fase invertida cancela', late((await mix(p => { p.tracks[1].flip = true; }, pair))[0]), 0);
  const mono = await mix(p => { p.tracks[0].width = 0; }, [[440, 0]]);
  expect('largura zero reparte igual', late(mono[0]), 0.5); expect('largura zero reparte igual (direita)', late(mono[1]), 0.5);
  const duck = (p: Project) => { p.tracks[1].duck = { by: p.tracks[0].id, threshold: -30, depth: 20, attack: 0.01, release: 0.1 }; p.tracks[0].out = addBus(p, 'mudo')!.id; p.buses[0].muted = true; };
  expect('abaixa quando o outro soa', late((await mix(duck, pair))[0]), 0.1);
  expect('não abaixa quando o outro cala', late((await mix(duck, [[0, 0], [440, 440]]))[0]), 1);
  const moved = (await mix(p => { const c = p.tracks[0]; toggleAutomation(c, 'volume', 0); setLevel(c, 'volume', 0.5, 0); }))[0];
  expect('movimento gravado: meio do caminho', rms(moved.subarray(RATE * 0.24, RATE * 0.26)), 0.5, 0.03); expect('movimento gravado: fim', late(moved), 0);
  const eq = (over: Record<number, number>) => { const e = makeAudioEffect('eq-free'); for (const [k, v] of Object.entries(over)) e.values[+k] = v; return e; };
  expect('equalizador livre neutro', late((await mix(p => { p.tracks[0].audio = [eq({})]; }))[0]), 1, 1e-3);
  expect('faixa de +6 dB', late((await mix(p => { p.tracks[0].audio = [eq({ 1: 0, 2: 440, 3: 6 })]; }))[0]), 1.995);
  // Só as laterais cortadas: o que é igual nos dois lados fica inteiro, o que é oposto some.
  const sides = eq({ 1: 6, 2: 100, 5: 2 });
  expect('corte das laterais poupa o centro', late((await mix(p => { p.tracks[0].audio = [sides]; }))[0]), 1);
  const half = await mix(p => { p.tracks[0].audio = [sides]; }, [[440, 0]]);
  expect('corte das laterais fecha o estéreo', late(half[0]) - late(half[1]), 0, 0.02);
  return problems;
}

Object.assign(window, { bench: {
  desk,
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
