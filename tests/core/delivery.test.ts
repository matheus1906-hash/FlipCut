import { createHash } from 'node:crypto';
import { describe, expect, it } from 'vitest';
import { DELIVERIES, bitrateFor, bottleneck, bytesOf, checksOf, deliveryById, freeName, learnSpeed, noTime, rateFor, usualBitrate, type Expected, type Measured } from '../../src/core/delivery';
import { Hold } from '../../src/core/hold';
import { Sha256 } from '../../src/core/sha256';

describe('entregas prontas', () => {
  it('não passa da taxa do projeto nem do limite do destino', () => {
    const reels = deliveryById('reels')!, shorts = deliveryById('shorts')!;
    expect([rateFor(reels, 60), rateFor(shorts, 60), rateFor(shorts, 24)]).toEqual([30, 60, 24]);
    expect(bitrateFor(shorts, 30)).toBe(12e6); expect(bitrateFor(shorts, 60)).toBe(18e6); expect(bitrateFor(deliveryById('master')!, 30)).toBeUndefined();
    expect(new Set(DELIVERIES.map(d => d.id)).size).toBe(DELIVERIES.length);
  });
  it('prevê o tamanho', () => {
    expect(bytesOf(12e6, 192e3, 60) / 1e6).toBeCloseTo(91.4, 1);
    expect(usualBitrate('avc', 1920, 1080, 'high')).toBeGreaterThan(usualBitrate('av1', 1920, 1080, 'high'));
    expect(usualBitrate('avc', 1920, 1080, 'max') / 1e6).toBeCloseTo(11.6, 1); // a mesma conta do gravador
  });
  it('aprende o ritmo da máquina e ignora medidas impossíveis', () => {
    let s = learnSpeed({}, 'avc:gpu', 100);
    expect(s['avc:gpu']).toBe(100);
    s = learnSpeed(s, 'avc:gpu', 200); expect(s['avc:gpu']).toBeCloseTo(165);
    expect(learnSpeed(s, 'avc:gpu', Infinity)).toBe(s); expect(learnSpeed(s, 'x', Number.NaN)).toBe(s);
  });
  it('aponta a etapa mais demorada', () => {
    expect(bottleneck({ read: 1, draw: 2, write: 6, sound: 1 })).toEqual({ stage: 'write', share: 0.6 });
    expect(bottleneck(noTime())).toBeNull();
  });
  it('não grava por cima de outro arquivo', () => {
    const there = new Set(['Vídeo.mp4', 'Vídeo (2).mp4', 'sem']);
    expect(freeName('Vídeo.mp4', n => there.has(n))).toBe('Vídeo (3).mp4');
    expect(freeName('sem', n => there.has(n))).toBe('sem (2)'); expect(freeName('novo.mp4', n => there.has(n))).toBe('novo.mp4');
  });
});

describe('conferência do arquivo', () => {
  const want: Expected = { width: 1080, height: 1920, fps: 30, duration: 10, video: true, lufs: -14 };
  const good: Measured = { width: 1080, height: 1920, frames: 300, duration: 10.02, sound: true, lufs: -14.3, peak: 0.9, captions: true, sha256: null };
  const wrong = (over: Partial<Measured>, w: Partial<Expected> = {}) => checksOf({ ...want, ...w }, { ...good, ...over }).filter(c => !c.ok).map(c => c.id);
  it('aprova o que saiu como pedido', () => { expect(wrong({})).toEqual([]); expect(checksOf(want, good)).toHaveLength(6); });
  it.each([[{ duration: 9 }, 'duration'], [{ width: 720 }, 'size'], [{ frames: 299 }, 'rate'], [{ sound: false, lufs: null }, 'sound'], [{ lufs: -20 }, 'loudness'], [{ lufs: null }, 'loudness'], [{ captions: false }, 'captions']] as const)('avisa: %o', (over, id) => expect(wrong(over)).toEqual([id]));
  it('silêncio pedido e silêncio entregue não é erro; sem legenda, nada a conferir', () => { expect(wrong({ lufs: null, captions: null }, { lufs: null })).toEqual([]); });
  it('só o som não cobra imagem', () => { expect(checksOf({ ...want, video: false }, { ...good, width: 0, height: 0, frames: 0, captions: null }).map(c => c.id)).toEqual(['duration', 'sound', 'loudness']); });
});

describe('SHA-256 em pedaços', () => {
  it.each([0, 1, 55, 56, 63, 64, 65, 119, 128, 1000, 100_003])('%i bytes dão o mesmo que o do sistema', size => {
    const data = Uint8Array.from({ length: size }, (_, i) => i * 31 + (i >> 5)), hash = new Sha256();
    for (let i = 0; i < size; i += 777) hash.add(data.subarray(i, i + 777));
    expect(hash.hex()).toBe(createHash('sha256').update(data).digest('hex'));
  });
});

describe('pausa', () => {
  it('segura quem espera, solta ao continuar e não conta o tempo parado', async () => {
    const hold = new Hold(true), order: string[] = [];
    const waiting = hold.wait().then(() => order.push('andou'));
    await new Promise(ok => setTimeout(ok, 30));
    order.push('ainda parado'); hold.set(false);
    await waiting;
    expect(order).toEqual(['ainda parado', 'andou']); expect(hold.lost).toBeGreaterThan(20);
  });
  it('cancelar durante a pausa não fica preso', async () => {
    const hold = new Hold(true), ctl = new AbortController(), waiting = hold.wait(ctl.signal);
    ctl.abort(new Error('cancelado'));
    await expect(waiting).rejects.toThrow('cancelado');
  });
});
