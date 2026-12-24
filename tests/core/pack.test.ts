import { describe, expect, it } from 'vitest';
import { WrongPassword, isLocked, lock, makePack, readPack, unlock } from '../../src/core/pack';
import { makeClip, makeSide, newProject } from '../../src/core/project';
import type { Media, Project } from '../../src/core/types';

const media: Media = { id: 'aaa', name: 'v.mp4', kind: 'video', size: 5, duration: 5, width: 10, height: 10, hasAudio: false, thumb: '' };
const project = (): Project => { const p = newProject(); p.name = 'Férias'; p.media = [media]; p.tracks[1].clips = [makeClip(makeSide(media))]; return p; };
const files = new Map([['aaa', new Blob(['12345'])]]);
const sealed = async (blob: Blob, password: string) => new Response(lock(blob, password)).blob();

describe('pacote de projeto', () => {
  it('leva o projeto e as mídias, com identificadores novos', async () => {
    const { project: p, files: f } = await readPack(makePack(project(), files));
    expect([p.name, p.media[0].name]).toEqual(['Férias', 'v.mp4']);
    expect(p.media[0].id).not.toBe('aaa');
    expect(p.tracks[1].clips[0].sides[0].mediaId).toBe(p.media[0].id);
    expect(await f.get(p.media[0].id)!.text()).toBe('12345');
  });
  it('recusa pacote cortado, trocado ou com projeto inválido', async () => {
    const pack = makePack(project(), files);
    await expect(readPack(pack.slice(0, 700))).rejects.toThrow();
    await expect(readPack(new Blob(['x'.repeat(4000)]))).rejects.toThrow(/danificado/);
    await expect(readPack(makePack({ ...project(), width: 'x' as unknown as number }, files))).rejects.toThrow(/inválido/);
  });
  it('com senha, não deixa ver nada e só abre com a certa', async () => {
    const pack = makePack(project(), files), locked = await sealed(pack, 'segredo-bom');
    expect([await isLocked(pack), await isLocked(locked)]).toEqual([false, true]);
    expect(await locked.text()).not.toContain('Férias');
    await expect(unlock(locked, 'errada')).rejects.toBeInstanceOf(WrongPassword);
    expect((await readPack(await unlock(locked, 'segredo-bom'))).project.name).toBe('Férias');
  });
  it('percebe qualquer byte mudado, pedaço cortado ou trocado de lugar', async () => {
    const big = new Blob([new Uint8Array(9 * 1024 * 1024).fill(7)]), locked = new Uint8Array(await (await sealed(big, 'segredo-bom')).arrayBuffer()), size = 4 * 1024 * 1024 + 16;
    const touched = locked.slice(); touched[locked.length - 30] ^= 1;
    await expect(unlock(new Blob([touched]), 'segredo-bom')).rejects.toBeInstanceOf(WrongPassword);
    await expect(unlock(new Blob([locked.slice(0, 32 + size * 2)]), 'segredo-bom')).rejects.toBeInstanceOf(WrongPassword);
    const swapped = locked.slice(); swapped.set(locked.slice(32 + size, 32 + 2 * size), 32); swapped.set(locked.slice(32, 32 + size), 32 + size);
    await expect(unlock(new Blob([swapped]), 'segredo-bom')).rejects.toBeInstanceOf(WrongPassword);
    expect((await unlock(new Blob([locked]), 'segredo-bom')).size).toBe(big.size);
  });
});
