import { mkdtempSync, readFileSync, readdirSync, writeFileSync, existsSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { describe, expect, it } from 'vitest';
import { Batch, EXIT, isPlainName, parseBatch, type BatchArgs, type Finish } from '../../electron/batch';
import { serve, type Services } from '../../electron/services';

const base = ['--lote=in', '--modelo=bella', '--saida=out'];
describe('pedidos da linha de comando', () => {
  it('sem --lote o programa abre normalmente', () => { expect(parseBatch(['.', '--lang=pt-BR', '--saida=x'], '/a')).toEqual({ kind: 'none' }); });
  it('aceita os dois jeitos de escrever e completa o resto', () => {
    const got = parseBatch(['--lote', 'in', '--modelo=bella', '--saida', 'out', '--canais=shorts,shorts', '--legenda=nao', '--peso=50'], '/a');
    expect(got).toMatchObject({ kind: 'run', args: { channels: ['shorts'], language: null, limit: 50, fps: 30, framed: 'auto', model: 'whisper-small', check: false } });
  });
  it('recusa o que não conhece, em vez de adivinhar', () => {
    for (const bad of [[], ['--canais=youtube'], ['--legenda=portugues'], ['--quadros=24'], ['--peso=-1'], ['--peso=0'], ['--precisao=x'], ['--enquadrar=x']]) expect(parseBatch(bad.length ? [...base, ...bad] : ['--lote=in'], '/a').kind, bad.join()).toBe('error');
    expect(parseBatch(['--ajuda'], '/a').kind).toBe('help');
  });
});
it('nomes de saída nunca viram caminho', () => {
  for (const bad of ['', '../a.mp4', 'a/b.mp4', 'a\\b.mp4', '..', '.oculto', 'C:a', 'con.txt', 'a\u0000b', 'fim.', 'x'.repeat(221)]) expect(isPlainName(bad), bad).toBe(false);
  expect(isPlainName('2026-12-30 - Café da vovó - Shorts.mp4')).toBe(true);
});

describe('lote', () => {
  const start = async (over: Partial<BatchArgs> = {}) => {
    const dir = mkdtempSync(join(tmpdir(), 'lote-')), out = join(dir, 'saida');
    writeFileSync(join(dir, 'b.mp4'), 'vídeo b'); writeFileSync(join(dir, 'a.mp4'), 'vídeo a'); writeFileSync(join(dir, 'a.json'), '\uFEFF{"titulo":"A"}'); writeFileSync(join(dir, 'b.json'), '{quebrado'); writeFileSync(join(dir, 'senha.txt'), 'segredo');
    const ends: Finish[] = [], lines: string[] = [];
    const batch = await Batch.start({ input: dir, kit: 'bella', out, channels: ['shorts'], language: 'pt', model: 'whisper-small', framed: 'auto', fps: 30, limit: 0, names: '', report: join(out, 'relatorio.json'), check: false, ...over }, l => lines.push(l), e => ends.push(e));
    const ask = (route: string, body?: BodyInit) => serve(new Request(`app://flipcut/servicos/${route}`, body === undefined ? {} : { method: 'POST', body }), { batch } as unknown as Services).then(r => r!);
    return { dir, out, ends, lines, ask };
  };
  it('conta os vídeos em ordem, com os dados ao lado, e nenhum caminho', async () => {
    const { ask, dir } = await start(), text = await (await ask('lote')).text(), job = JSON.parse(text) as { items: { name: string; data: unknown; error: string | null }[] };
    expect(job.items.map(i => i.name)).toEqual(['a.mp4', 'b.mp4']);
    expect(job.items[0].data).toEqual({ titulo: 'A' });
    expect(job.items[1].error).toMatch(/com erro: b\.json/);
    expect(text).not.toContain(dir);
    expect(await (await ask('lote/entrada/0')).text()).toBe('vídeo a');
    expect((await ask('lote/entrada/9')).status).toBe(404);
  });
  it('grava aos pedaços, sem passar por cima de outro, e apaga o que não terminou', async () => {
    const { ask, out, ends } = await start(), create = async (name: string) => await (await ask('lote/criar', name)).json() as { id: number; name: string };
    const one = await create('v.mp4');
    await ask(`lote/saida/${one.id}/3`, 'def'); await ask(`lote/saida/${one.id}/0`, 'abc'); await ask(`lote/saida/${one.id}/fechar`, '');
    expect(await (await ask(`lote/saida/${one.id}`)).text()).toBe('abcdef');
    const two = await create('v.mp4'); expect(two.name).toBe('v (2).mp4');
    expect((await ask('lote/criar', '../fora.mp4')).status).toBe(502);
    await ask('lote/fim', JSON.stringify({ report: { ok: 1 }, code: EXIT.pending }));
    const [day] = readdirSync(out).filter(n => /^\d{4}-\d\d-\d\d$/.test(n));
    expect(readdirSync(join(out, day))).toEqual(['v.mp4']);
    expect(ends[0].code).toBe(3);
    expect(JSON.parse(readFileSync(join(out, 'relatorio.json'), 'utf8'))).toEqual({ ok: 1 });
  });
  it('fora da linha de comando, nada disso existe', async () => {
    for (const r of ['lote', 'lote/entrada/0']) expect((await serve(new Request(`app://flipcut/servicos/${r}`), {} as Services))!.status).toBe(404);
  });
  it('entrada sem vídeo é um pedido errado', async () => { await expect(start({ input: '/nao/existe' })).rejects.toThrow('a entrada não existe'); expect(existsSync('/nao')).toBe(false); });
});
