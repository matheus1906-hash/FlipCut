import { describe, expect, it } from 'vitest';
import { fitSize } from '../../src/core/delivery';
import { KITS, alreadyMade, applyKit, blockers, cutPrint, fillIn, fileBase, headline, kitById, kitFrom, packageOf, packageText, redress, setAd, setField, tagsOf, textProblems } from '../../src/core/post';
import { captionBox } from '../../src/core/captions';
import { COMMON_ZONE, PLATFORMS } from '../../src/core/platforms';
import { activeSide, newProject, mainTrack, makeClip, makeSide } from '../../src/core/project';
import type { Media, Project } from '../../src/core/types';
import { kitOrNull, parseProject } from '../../src/core/validate';
import { searchAssets, type Asset } from '../../src/engine/assets';

const media = (id: string, over: Partial<Media> = {}): Media => ({ id, name: `${id}.mp4`, kind: 'video', size: 10, duration: 20, width: 1920, height: 1080, hasAudio: true, thumb: '', ...over });
function film(id = 'v'): Project { const p = newProject(), m = media(id); p.media.push(m); mainTrack(p).clips.push(makeClip(makeSide(m))); return p; }
const texts = (p: Project) => p.tracks.flatMap(t => t.kind === 'video' ? t.clips.map(c => activeSide(c).text) : []);
const find = () => { const p = film(); applyKit(p, kitById('find')!); return p; };

describe('kits do canal', () => {
  it('linha com campo vazio não aparece', () => { expect(fillIn('{price}\nCUPOM {coupon}', { price: 'R$ 10' })).toBe('R$ 10'); expect(fillIn('{title}', {})).toBe(''); });
  it('todos ficam em pé, dentro da área livre e voltam iguais do arquivo', () => {
    for (const kit of KITS) {
      const p = film();
      applyKit(p, kit);
      for (const f of kit.fields) setField(p, f, 'Uma frase de tamanho comum');
      expect([p.width, p.height]).toEqual([1080, 1920]);
      for (const c of p.tracks.filter(t => t.kind === 'video').flatMap(t => t.clips)) {
        const b = captionBox(p, activeSide(c));
        expect(b.y, kit.id).toBeGreaterThanOrEqual(COMMON_ZONE.top - 0.01); expect(b.y + b.height, kit.id).toBeLessThanOrEqual(1 - COMMON_ZONE.bottom + 0.01); expect(b.x, kit.id).toBeGreaterThanOrEqual(COMMON_ZONE.side - 0.01);
      }
      expect(parseProject(JSON.stringify(p)).post).toEqual(p.post);
      expect(kitOrNull(JSON.parse(JSON.stringify(kit)))).toEqual(kit);
    }
  });
  it('o preço nunca é inventado, e achado sem preço, link ou conferência fica preso', () => {
    const p = find();
    expect(p.post!.values).toEqual({});
    expect(blockers(p).map(b => b.kind === 'field' ? b.field : b.kind)).toEqual(['number', 'product', 'price', 'link']);
    setField(p, 'number', '12'); setField(p, 'product', 'Caneca térmica'); setField(p, 'price', 'R$ 39,90'); setField(p, 'link', 'loja');
    expect(blockers(p)).toEqual([{ kind: 'field', field: 'link' }]);
    setField(p, 'link', 'https://loja.com.br/caneca');
    expect(blockers(p)).toEqual([{ kind: 'verify' }]);
    p.post!.verified = true;
    expect(blockers(p)).toEqual([]);
    setField(p, 'price', 'R$ 41,90');
    expect(blockers(p)).toEqual([{ kind: 'verify' }]);
    p.post!.verified = true; setAd(p, false);
    expect(blockers(p)).toEqual([{ kind: 'ad' }]);
    expect(texts(p)).not.toContain('PUBLICIDADE');
  });
  it('mudar o campo refaz o texto, mas não o que foi escrito à mão', () => {
    const p = find();
    setField(p, 'number', '7'); setField(p, 'product', 'Luz de mesa');
    expect(texts(p)).toContain('ACHADO Nº 7\nLuz de mesa');
    const side = p.tracks.flatMap(t => t.clips).map(activeSide).find(s => s.text.startsWith('ACHADO'))!;
    side.text = 'Do meu jeito'; setField(p, 'number', '8');
    expect(side.text).toBe('Do meu jeito');
  });
  it('trocar de kit guarda os campos e tira os textos do anterior', () => {
    const p = film();
    applyKit(p, kitById('bella')!); setField(p, 'title', 'Missão sofá');
    p.checks![0].done = true;
    applyKit(p, kitById('theory')!);
    expect(texts(p)).toEqual(['Missão sofá']);
    expect(p.checks!.some(c => c.text.includes('patas'))).toBe(false);
  });
  it('os textos acompanham o novo tamanho do vídeo', () => {
    const p = find(); setField(p, 'price', 'R$ 5');
    activeSide(mainTrack(p).clips[0]).duration = 9; redress(p);
    const c = p.tracks.find(t => t.name === 'Preço')!.clips[0];
    expect(c.start + activeSide(c).duration).toBeCloseTo(6.5);
  });
  it('num vídeo curtinho os textos dividem o tempo sem se atropelar', () => {
    const p = find(); setField(p, 'number', '1'); setField(p, 'price', 'R$ 5'); setField(p, 'endA', 'Oi'); setField(p, 'endB', 'Olá');
    activeSide(mainTrack(p).clips[0]).duration = 2; redress(p);
    const spans = ['Título do Short', 'Preço', 'Tela final'].map(n => p.tracks.find(t => t.name === n)!.clips[0]).map(c => [c.start, c.start + activeSide(c).duration]);
    expect(spans[0][1]).toBeLessThanOrEqual(spans[1][0] + 1e-6); expect(spans[1][1]).toBeLessThanOrEqual(spans[2][0] + 1e-6); expect(spans[2][1]).toBeCloseTo(2);
  });
  it('um projeto vira kit e veste outro, com música só se houver licença', () => {
    const p = find(); setField(p, 'price', 'R$ 5');
    const song = media('som', { kind: 'audio', name: 'som.mp3', width: 0, height: 0 }); p.media.push(song);
    p.tracks.push({ ...structuredClone(mainTrack(p)), id: 'a', kind: 'audio', name: 'Áudio', clips: [makeClip(makeSide(song))] });
    expect(kitFrom(p, 'k', 'Meu').music).toBeNull();
    const kit = kitOrNull(kitFrom(p, 'k', 'Meu', id => id === 'som'))!;
    expect(kit.music?.asset).toBe('som'); expect(kit.required).toContain('price');
    const q = film('w'); applyKit(q, kit, s => s, song); setField(q, 'price', 'R$ 8');
    expect(texts(q)).toContain('R$ 8'); expect(q.media.some(m => m.id === 'som')).toBe(true);
    expect(JSON.stringify(kit)).not.toContain('R$ 5');
    expect(() => parseProject(JSON.stringify(q))).not.toThrow();
  });
});

describe('pacote da publicação', () => {
  const done = { arquivos: { video: 'a.mp4', capa: 'a.jpg', legenda: null }, duracao: 20, largura: 1080, altura: 1920, bytes: 5, sha256: 'x', criado_em: '2026-12-30T00:00:00Z' };
  it('cada canal pode ter o seu texto, e nada sai aprovado', () => {
    const p = find(); setField(p, 'number', '3'); setField(p, 'product', 'Mochila'); setField(p, 'tags', '#achado, achado promoção');
    p.post!.own = { tiktok: { title: 'Só no TikTok' } };
    const [yt, tt] = PLATFORMS.map(a => packageOf(p, a, done));
    expect([yt.titulo, tt.titulo]).toEqual(['Nº 3: Mochila', 'Só no TikTok']);
    expect(yt.hashtags).toEqual(['#achado', '#promoção']); expect(yt.aprovado).toBe(false); expect(yt.publicidade).toBe(true); expect(yt.pendencias.length).toBeGreaterThan(3);
    expect(packageText(yt)).toContain('Mochila');
    expect(fileBase(p, PLATFORMS[0], '2026-12-30')).toBe('2026-12-30 - Nº 3: Mochila - YouTube Shorts');
    p.post!.own.shorts = { title: 'a'.repeat(101) };
    expect(textProblems(p, 'shorts')).toEqual(['title']);
  });
  it('sem nada escrito não há título', () => { const p = film(); expect(headline(p)).toBe(''); expect(textProblems(p, 'shorts')).toEqual(['noTitle']); expect(tagsOf('# ,')).toEqual([]); });
  it('reconhece o mesmo corte numa cópia e um corte diferente', () => {
    const p = film(), copy = film('outro'); copy.media[0].name = p.media[0].name;
    expect(cutPrint(copy)).toBe(cutPrint(p));
    activeSide(mainTrack(copy).clips[0]).in = 1;
    expect(cutPrint(copy)).not.toBe(cutPrint(p));
    const log = [{ print: cutPrint(p), canal: 'TikTok', titulo: 'Oi', arquivo: 'a', sha256: null, quando: '' }];
    expect(alreadyMade(log, cutPrint(p), 'TikTok', '')?.same).toBe('cut'); expect(alreadyMade(log, 'z', 'TikTok', ' oi ')?.same).toBe('title'); expect(alreadyMade(log, cutPrint(p), 'Reels', 'Oi')).toBeNull();
  });
  it('o limite de tamanho diz a perda e recusa o que não cabe', () => {
    expect(fitSize(100, 192e3, 30, 12e6, 12e6)).toEqual({ bitrate: 12e6, loss: 'none' });
    const tight = fitSize(16, 192e3, 60, 12e6, 12e6)!;
    expect((tight.bitrate + 192e3) / 8 * 60).toBeLessThanOrEqual(16e6); expect(tight.loss).toBe('heavy');
    expect(fitSize(16, 192e3, 3600, 12e6, 12e6)).toBeNull();
  });
  it('a biblioteca acha por nome ou etiqueta, com ou sem acento', () => {
    const list: Asset[] = [{ media: media('bella'), tags: ['Vovó', 'Personagem'], license: '', added: 0 }, { media: media('fundo'), tags: [], license: '', added: 0 }];
    expect(searchAssets(list, 'vovo bella').length).toBe(1); expect(searchAssets(list, '', 'personagem').length).toBe(1); expect(searchAssets(list, 'gato').length).toBe(0);
  });
});
