// "Final Cut Pro XML" (xmeml), o formato de troca que Premiere, DaVinci Resolve, Vegas e Final Cut 7 exportam.
import { effectById } from '../catalog/effects';
import { clamp, makeClip, makeSide } from '../project';
import type { AnimatedProp, Clip, Keyframe, Side } from '../types';
import { effectNamed } from './capcut';
import { Report, assemble, baseName, kindOfFile, numb, wantedMedia, type ImportedEdit, type Lane, type Wanted } from './edit';
import { matchBlend, matchEffect, matchTransition } from './names';
import { all, child, parseXml, path, textOf, type XmlNode } from './xml';

const rateOf = (n: XmlNode | undefined) => { const base = numb(textOf(n, 'timebase'), 30) || 30; return /true/i.test(textOf(n, 'ntsc')) ? base * 1000 / 1001 : base; };
const nice = (fps: number) => clamp(Math.round(fps * 1000) / 1000, 1, 240);

class Sequence {
  readonly report = new Report();
  readonly wanted: Wanted[] = [];
  private media = new Map<string, Wanted>();
  private fps: number; private width: number; private height: number;

  constructor(private node: XmlNode) {
    this.fps = rateOf(child(node, 'rate'));
    const size = path(node, 'media', 'video', 'format', 'samplecharacteristics');
    this.width = Math.round(clamp(numb(textOf(size, 'width'), 1920) || 1920, 16, 8192)); this.height = Math.round(clamp(numb(textOf(size, 'height'), 1080) || 1080, 16, 8192));
  }

  read(): ImportedEdit {
    const lanes: Lane[] = [];
    for (const kind of ['video', 'audio'] as const) for (const track of all(path(this.node, 'media', kind), 'track')) lanes.push({ kind, name: '', clips: this.track(track, kind), hidden: kind === 'video' && /false/i.test(textOf(track, 'enabled')), muted: kind === 'audio' && /false/i.test(textOf(track, 'enabled')) });
    if (!lanes.some(l => l.clips.length)) throw new Error('este XML não tem nenhum clipe na linha do tempo');
    const markers = all(this.node, 'marker').map(m => numb(textOf(m, 'in')) / this.fps).filter(t => t >= 0 && t < 86_400);
    if (markers.length) this.report.add('Marcadores', 'full');
    return assemble(textOf(this.node, 'name'), { width: this.width, height: this.height, fps: nice(this.fps) }, this.withoutTwins(lanes), this.wanted, this.report, markers);
  }

  /** O som do próprio vídeo vem repetido nas trilhas de áudio. Onde os dois batem, fica só na trilha de áudio e o vídeo se cala. */
  private withoutTwins(lanes: Lane[]) {
    const key = (c: Clip) => `${c.sides[0].mediaId}|${c.start.toFixed(2)}|${c.sides[0].duration.toFixed(2)}`, heard = new Set<string>();
    // Som estéreo costuma vir em duas trilhas iguais: uma basta.
    for (const l of lanes) if (l.kind === 'audio') l.clips = l.clips.filter(c => !heard.has(key(c)) && heard.add(key(c)));
    for (const l of lanes) if (l.kind === 'video') for (const c of l.clips) c.sides[0].volume = 0;
    return lanes;
  }

  private track(track: XmlNode, kind: 'video' | 'audio'): Clip[] {
    const clips: Clip[] = [], { children } = track;
    children.forEach((n, i) => {
      if (n.name !== 'clipitem' && n.name !== 'generatoritem') return;
      const before = children[i - 1]?.name === 'transitionitem' ? children[i - 1] : undefined, after = children[i + 1]?.name === 'transitionitem' ? children[i + 1] : undefined;
      const [from, to] = [numb(textOf(n, 'start'), -1), numb(textOf(n, 'end'), -1)];
      // -1 quer dizer "dentro da transição": o clipe começa junto com ela, e o anterior segue por baixo.
      const start = from < 0 && before ? numb(textOf(before, 'start')) : from, end = to < 0 && after ? numb(textOf(after, 'start')) : to;
      if (start < 0 || end - start < 1) return;
      const side = n.name === 'generatoritem' ? this.generator(n) : this.footage(n, kind);
      if (!side) return;
      side.duration = Math.max(0.1, (end - start) / this.fps);
      for (const f of all(n, 'filter')) this.filter(side, child(f, 'effect'), numb(textOf(n, 'in')));
      const blend = matchBlend(textOf(n, 'compositemode'));
      if (blend) side.blend = blend;
      if (/false/i.test(textOf(n, 'enabled'))) { side.opacity = 0; side.volume = 0; }
      const clip = makeClip(side, { start: start / this.fps });
      if (before && kind === 'video') {
        const name = textOf(before, 'effect', 'name') || 'Cross Dissolve', found = matchTransition(name)!;
        clip.transition = { type: found.id, duration: clamp((numb(textOf(before, 'end')) - numb(textOf(before, 'start'))) / this.fps || 0.5, 0.05, 10) };
        this.report.add('Transições', found.exact ? 'full' : 'near', `${name} → ${found.id}`);
      }
      clips.push(clip);
    });
    return clips;
  }

  private footage(n: XmlNode, kind: 'video' | 'audio'): Side | null {
    const file = child(n, 'file'), id = file?.attributes.id || textOf(n, 'masterclipid') || textOf(n, 'name');
    let found = this.media.get(id);
    if (!found) {
      const name = baseName(textOf(file, 'pathurl')) || textOf(file, 'name') || textOf(n, 'name');
      if (!name) { this.report.add('Clipes sem arquivo', 'lost'); return null; }
      if (child(n, 'sequence')) { this.report.add('Sequências dentro de outra', 'lost', name); return null; }
      const size = path(file, 'media', 'video', 'samplecharacteristics'), type = kindOfFile(name);
      found = wantedMedia(name, { duration: type === 'image' ? 0 : clamp(numb(textOf(file, 'duration')) / rateOf(child(file, 'rate')), 0, 86_400), width: clamp(numb(textOf(size, 'width')), 0, 32_768), height: clamp(numb(textOf(size, 'height')), 0, 32_768), hasAudio: type === 'audio' || !!path(file, 'media', 'audio') });
      this.media.set(id, found); this.wanted.push(found);
    }
    this.report.add(kind === 'audio' ? 'Sons e músicas' : found.media.kind === 'image' ? 'Fotos' : 'Vídeos cortados', 'full');
    return makeSide(null, { mediaId: found.media.id, in: found.media.kind === 'image' ? 0 : Math.max(0, numb(textOf(n, 'in')) / rateOf(child(n, 'rate') ?? child(this.node, 'rate'))) });
  }

  private generator(n: XmlNode): Side | null {
    const effect = child(n, 'effect'), name = textOf(effect, 'name') || textOf(n, 'name'), text = all(effect, 'parameter').find(p => /^(str|text)$/i.test(textOf(p, 'parameterid')) || /text/i.test(textOf(p, 'name')));
    const words = text && textOf(text, 'value');
    if (!words) { this.report.add('Fundos e títulos gráficos', 'lost', name); return null; }
    this.report.add('Textos', 'near', words.slice(0, 60));
    return makeSide(null, { text: words.slice(0, 5000), scale: 0.7 });
  }

  private filter(side: Side, effect: XmlNode | undefined, clipIn: number) {
    const id = textOf(effect, 'effectid').toLowerCase(), name = textOf(effect, 'name');
    if (!effect || textOf(effect, 'effecttype') === 'audiofilter' && !/level|volume/i.test(name)) { if (name) this.report.add('Efeitos de som', 'lost', name); return; }
    const each = (param: string, prop: AnimatedProp, convert: (value: XmlNode) => number) => {
      const p = all(effect, 'parameter').find(x => textOf(x, 'parameterid').toLowerCase() === param);
      if (!p) return;
      const value = child(p, 'value'), keys = all(p, 'keyframe').slice(0, 2000).flatMap((k): Keyframe[] => { const v = child(k, 'value'); return v ? [{ t: (numb(textOf(k, 'when')) - clipIn) / this.fps, v: convert(v), ease: 'smooth' }] : []; });
      if (value) side[prop] = convert(value);
      if (keys.length > 1) { side.keys[prop] = keys.sort((a, b) => a.t - b.t); this.report.add('Animações por quadro-chave', 'full'); }
    };
    const value = (v: XmlNode) => numb(v.text.trim());
    if (id === 'basic' || /basic motion/i.test(name)) {
      each('scale', 'scale', v => clamp(value(v) / 100, 0, 20)); each('rotation', 'rotation', v => clamp(value(v), -3600, 3600));
      // O centro vem em fração da tela, com o zero no meio.
      each('center', 'x', v => clamp(numb(textOf(v, 'horiz')), -10, 10)); each('center', 'y', v => clamp(numb(textOf(v, 'vert')), -10, 10));
      this.report.add('Tamanho e posição', 'full');
    } else if (id === 'opacity' || /^opacity$/i.test(name)) each('opacity', 'opacity', v => clamp(value(v) / 100, 0, 1));
    else if (id === 'audiolevels' || /audio levels/i.test(name)) each('level', 'volume', v => clamp(value(v), 0, 4));
    else if (id === 'timeremap' || /time remap/i.test(name)) {
      const speed = numb(all(effect, 'parameter').map(p => textOf(p, 'parameterid') === 'speed' ? textOf(p, 'value') : '').find(Boolean), 100);
      side.speed = clamp(Math.abs(speed) / 100 || 1, 0.1, 10);
      this.report.add('Velocidade', speed < 0 ? 'near' : 'full', speed < 0 ? 'vídeo de trás para frente ficou para a frente' : undefined);
    } else {
      const found = matchEffect(name);
      if (!found) { this.report.add('Efeitos', 'lost', name); return; }
      side.effects.push(effectNamed(found.id));
      this.report.add('Efeitos', found.exact ? 'full' : 'near', `${name} → ${effectById(found.id)!.label}`);
    }
  }
}

export function importXml(source: string): ImportedEdit {
  const root = parseXml(source), sheet = child(root, 'xmeml');
  if (!sheet) throw new Error(child(root, 'fcpxml') ? 'este é o XML novo do Final Cut. No programa de origem, exporte como "Final Cut Pro 7 XML"' : 'este XML não é de um editor de vídeo');
  const find = (n: XmlNode): XmlNode | undefined => n.children.find(c => c.name === 'sequence' && child(c, 'media')) ?? n.children.map(find).find(x => !!x);
  const sequence = find(sheet);
  if (!sequence) throw new Error('este XML não tem nenhuma sequência');
  return new Sequence(sequence).read();
}
