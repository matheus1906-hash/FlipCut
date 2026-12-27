import { describe, expect, it } from 'vitest';
import { FrameStore, Signatures } from '../../src/core/frame-store';
import { makeClip, makeSide, newProject } from '../../src/core/project';

const MB = 2 ** 20;
const project = () => {
  const p = newProject();
  p.media.push({ id: 'v', name: 'v', kind: 'video', size: 1, duration: 10, width: 1920, height: 1080, hasAudio: false, thumb: '' });
  const main = p.tracks.find(t => t.kind === 'main')!;
  main.clips.push(makeClip(makeSide(p.media[0])));
  return { p, side: main.clips[0].sides[0] };
};

describe('quadros prontos na memória', () => {
  it('só guarda o que é pesado de desenhar', () => {
    const { p, side } = project();
    expect(new Signatures(p).of(5)).toBe('');
    side.blur = 0.5;
    expect(new Signatures(p).of(5)).not.toBe('');
  });
  it('um quadro guardado deixa de valer quando o clipe muda', () => {
    const { p, side } = project(), store = new FrameStore(10 * MB);
    side.blur = 0.5;
    store.put(3, new Signatures(p).of(3), new ArrayBuffer(MB), 0);
    expect(store.ranges(new Signatures(p), p.fps)).toHaveLength(1);
    side.blur = 0.6;
    expect(store.get(3, new Signatures(p).of(3))).toBeNull();
    expect(store.ranges(new Signatures(p), p.fps)).toEqual([]);
  });
  it('respeita o limite e solta primeiro o que ficou para trás', () => {
    const store = new FrameStore(4 * MB);
    for (const i of [8, 9, 10, 11, 12]) store.put(i, 'x', new ArrayBuffer(MB), 10);
    expect([8, 9, 10, 11, 12].filter(i => store.has(i, 'x'))).toEqual([9, 10, 11, 12].slice(-3));
  });
});
