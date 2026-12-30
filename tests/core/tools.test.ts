import { readFileSync, readdirSync } from 'node:fs';
import { describe, expect, it } from 'vitest';
import { makeClip, makeSide } from '../../src/core/project';
import { applyResult, parseTool, viewFor, type Permission } from '../../src/core/tools';
import { validateProject } from '../../src/core/validate';
import { runSandboxed } from '../../src/engine/sandbox';
import { add, sample } from './helpers';

const project = () => { const p = sample(); p.tracks.find(t => t.kind === 'main')!.clips = []; const id = p.media.find(m => m.kind === 'video')!.id; add(p, 'main', id); add(p, 'main', id); p.tracks.find(t => t.kind === 'video')!.clips.push(makeClip(makeSide(null, { text: 'segredo da loja', duration: 2 }), { id: 'titulo', start: 0 })); p.media[0].name = 'cliente-joao.mp4'; return validateProject(p); };
const change = (granted: Permission[], edit: (v: any) => void) => { const p = project(), v = structuredClone(viewFor(p, granted)); edit(v); return applyResult(p, granted, JSON.parse(JSON.stringify(v))); };
const main = (v: any): any[] => v.tracks.find((t: any) => t.kind === 'main').clips;
const title = (v: any): any => v.tracks.flatMap((t: any) => t.clips).find((c: any) => c.id === 'titulo')!;

describe('permissões dos plugins', () => {
  it('devolver igual não muda nada', () => { const p = project(), out = applyResult(p, [], JSON.parse(JSON.stringify(viewFor(p, [])))); expect(out.changes).toEqual([]); expect(out.project).toEqual(p); });
  it('sem permissão, textos e nomes nem aparecem para o plugin, e não se perdem', () => {
    const p = project();
    expect(JSON.stringify(viewFor(p, ['look', 'timeline']))).not.toMatch(/segredo|joao/);
    expect(JSON.stringify(viewFor(p, ['texts', 'names']))).toMatch(/segredo.*/);
    expect(JSON.stringify(change(['look'], v => { title(v).sides[0].scale = 2; }).project)).toContain('segredo da loja');
  });
  it('cada mudança exige a sua permissão', () => {
    const cases: [Permission, (v: any) => void][] = [
      ['texts', v => { title(v).sides[0].text = 'novo'; }], ['timeline', v => { title(v).start = 3; }], ['timeline', v => { main(v).pop(); }], ['look', v => { main(v)[0].sides[0].scale = 2; }],
      ['look', v => { main(v)[0].sides[0].keys.scale = [{ t: 0, v: 1, ease: 'linear' }]; }], ['sound', v => { main(v)[0].sides[0].volume = 0.5; }], ['sound', v => { main(v)[0].sides[0].keys.volume = [{ t: 0, v: 1, ease: 'linear' }]; }], ['markers', v => { v.markers.push(1.5); }]];
    for (const [needs, edit] of cases) {
      expect(change([needs], edit).changes).toHaveLength(1);
      expect(() => change((['texts', 'timeline', 'look', 'sound', 'markers', 'names'] as const).filter(p => p !== needs), edit)).toThrow('sem permissão');
    }
  });
  const every: Permission[] = ['texts', 'timeline', 'look', 'sound', 'markers', 'names'];
  it('há coisas que nenhuma permissão libera', () => {
    for (const edit of [(v: any) => { v.width = 10; }, (v: any) => { v.media[0].name = 'x'; }, (v: any) => { v.media.pop(); }, (v: any) => { v.tracks.pop(); }, (v: any) => { v.tracks[0].muted = true; }, (v: any) => { v.film = {}; }, (v: any) => { main(v)[0].sides[0].mediaId = 'outra'; },
      (v: any) => { main(v)[0].sides[0].novidade = 1; }, (v: any) => { main(v)[0].sides[0].keys.toString = []; }, (v: any) => { main(v)[0].sides[1] = structuredClone(main(v)[0].sides[0]); }, (v: any) => { main(v)[0].constructor = 1; }, (v: any) => { title(v).sides[0].fill = '{x}'; }]) expect(() => change(every, edit)).toThrow('sem permissão');
  });
  it('divide um clipe copiando, e cria texto novo', () => {
    const out = change(every, v => { const c = main(v)[0], half = c.sides[0].duration / 2, b = structuredClone(c); b.copyOf = c.id; b.id = 'parte'; b.start = c.start + half; b.sides[0].in += half * c.sides[0].speed; b.sides[0].duration = half; c.sides[0].duration = half; main(v).splice(1, 0, b);
      v.tracks.find((t: any) => t.kind === 'video').clips.push({ id: 'n', start: 5, sides: [{ text: 'Oferta', duration: 2 }, null] }); });
    expect(out.changes).toEqual([{ change: 'added', count: 2 }, { change: 'moved', count: 1 }]);
    expect(out.texts).toEqual([{ at: 5, before: '', after: 'Oferta' }]);
  });
  it('recusa clipes repetidos, inventados, na trilha errada e lixo', () => {
    expect(() => change(every, v => { main(v).push(main(v)[0]); })).toThrow('mesmo id');
    expect(() => change(every, v => { main(v).push({ ...main(v)[0], id: 'z', copyOf: 'nada' }); })).toThrow('não existe');
    expect(() => change(every, v => { v.tracks.find((t: any) => t.kind === 'audio').clips.push(main(v).pop()); })).toThrow('trilha errada');
    expect(() => change(every, v => { v.markers = ['a']; })).toThrow('marcadores');
    expect(() => change(every, v => { main(v)[0].start = 'x'; })).toThrow('inválido');
    for (const junk of [null, 3, [], {}]) expect(() => applyResult(project(), every, junk)).toThrow();
  });
});

describe('manifesto', () => {
  const file = (over: object, code = 'function run(p) { return p; }') => `/*${JSON.stringify({ flipcut: 1, id: 'x.y', name: 'X', version: '1', permissions: ['look'], ...over })}*/\n${code}`;
  it('lê e recusa o que não conhece', () => {
    expect(parseTool(file({}))).toMatchObject({ id: 'x.y', permissions: ['look'], options: [] });
    for (const bad of [{ permissions: ['network'] }, { permissions: 'look' }, { id: '../x' }, { flipcut: 2 }, { name: '' }, { options: [{ key: 'a', label: 'A', type: 'file' }] }, { permissions: ['toString'] }]) expect(() => parseTool(file(bad))).toThrow();
    expect(() => parseTool('function run() {}')).toThrow('manifesto');
  });
  it('os três exemplos funcionam', async () => {
    const dir = new URL('../../src/tools/', import.meta.url), names = readdirSync(dir);
    expect(names).toHaveLength(3);
    for (const name of names) {
      const tool = parseTool(readFileSync(new URL(name, dir), 'utf8')), p = project(), options = { ...Object.fromEntries(tool.options.map(o => [o.key, o.default])), from: 'Loja', to: 'praça', gap: 0 };
      const ran = await runSandboxed(tool.code, JSON.stringify([viewFor(p, tool.permissions), options])), out = applyResult(p, tool.permissions, JSON.parse(ran.result));
      expect([name, out.changes.length]).toEqual([name, 1]);
      if (/palavra/.test(name)) expect(out.texts).toEqual([{ at: 0, before: 'segredo da loja', after: 'segredo da praça' }]);
    }
  });
});

describe('caixa de areia', () => {
  const run = (code: string, time?: number) => runSandboxed(code, '[{"a":1},{}]', time);
  it('não alcança rede, arquivos, página nem processo', async () => {
    const names = ['fetch', 'XMLHttpRequest', 'WebSocket', 'importScripts', 'postMessage', 'self', 'window', 'document', 'process', 'require', 'indexedDB', 'caches', 'navigator', 'Worker', 'WebAssembly', 'setTimeout', 'std', 'os', '__input', '__call'];
    const ran = await run(`function run() { return ${JSON.stringify(names)}.filter(n => { try { return typeof (0, eval)(n) !== 'undefined'; } catch { return false; } }); }`);
    expect(JSON.parse(ran.result)).toEqual([]);
    await expect(run("import('fs'); async function f() { return await import('fs'); } function run() { f(); throw Error('nada carregou'); }")).rejects.toThrow('nada carregou');
    expect((await run("function run() { return (() => {}).constructor('return typeof process + typeof fetch')(); }")).result).toBe('"undefinedundefined"');
  });
  it('para laço sem fim, memória e pilha sem fim', async () => {
    await expect(run('function run() { while (true); }', 200)).rejects.toThrow('demorou');
    await expect(run('while (true) try { while (true); } catch {}', 200)).rejects.toThrow('demorou');
    await expect(run('function run() { const a = []; for (;;) a.push(new Array(1e5).fill(1)); }')).rejects.toThrow('memória');
    await expect(run('function run() { return run(); }')).rejects.toThrow();
    // Depois de tudo isso, um plugin normal ainda roda.
    expect((await run('function run(p) { note("oi"); return p; }'))).toEqual({ result: '{"a":1}', notes: ['oi'] });
  });
  it('trocar JSON ou devolver nada não engana quem recebe', async () => {
    expect((await run("JSON.stringify = () => 'x'; function run(p) { return p; }")).result).toBe('{"a":1}');
    await expect(run('function run() {}')).rejects.toThrow('não devolveu');
    await expect(run('const a = 1;')).rejects.toThrow('função run');
    await expect(run('function run() { throw new TypeError("quebrei"); }')).rejects.toThrow('TypeError: quebrei');
  });
});
