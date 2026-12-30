import { describe, expect, it } from 'vitest';
import { expired, printOf, type VersionMark } from '../../src/core/versions';
// @ts-expect-error script sem tipos
import { isFine, libraries, notesFor } from '../../scripts/audit.mjs';

const MIN = 60_000, HOUR = 60 * MIN, DAY = 24 * HOUR, now = Date.UTC(2026, 11, 30, 12, 30);
const every = (step: number, until: number, reason: VersionMark['reason'] = 'time') => Array.from({ length: Math.floor(until / step) }, (_, i) => ({ at: now - i * step, reason }));

describe('versões anteriores', () => {
  it('guarda todas da última hora, uma por hora no dia e uma por dia no mês', () => {
    const list = every(10 * MIN, 60 * DAY), gone = new Set(expired(list, now)), kept = list.filter(v => !gone.has(v.at));
    expect(kept.filter(v => now - v.at < HOUR)).toHaveLength(6);
    expect(kept.length).toBeLessThanOrEqual(40);
    expect(kept.some(v => now - v.at > 5 * DAY)).toBe(true);
    expect(kept.every(v => now - v.at <= 30 * DAY)).toBe(true);
  });
  it('a cópia feita antes de restaurar não sai por causa de uma de rotina', () => {
    const at = now - 3 * HOUR;
    expect(expired([{ at, reason: 'restore' }, { at: at + MIN, reason: 'time' }], now)).toEqual([]);
  });
  it('podar de novo não tira mais nada', () => {
    const list = every(10 * MIN, 3 * DAY), gone = new Set(expired(list, now));
    expect(expired(list.filter(v => !gone.has(v.at)), now)).toEqual([]);
  });
  it('a mais nova nunca sai', () => { for (const n of [1, 41, 300]) expect(expired(every(MIN, n * MIN), now)).not.toContain(now); });
  it('conteúdo igual com campos em outra ordem é igual', () => {
    expect(printOf({ a: 1, b: { c: [1, 2], d: 3 } })).toBe(printOf({ b: { d: 3, c: [1, 2] }, a: 1 }));
    expect(printOf([1, 2])).not.toBe(printOf([2, 1]));
  });
});

describe('relatório de cada versão', () => {
  it('conhece licenças compostas', () => {
    expect(isFine('(MIT OR GPL-3.0)')).toBe(true);
    expect(isFine('Apache-2.0 AND LGPL-3.0-or-later')).toBe(false);
    expect(isFine('não informada')).toBe(false);
  });
  it('separa o que vai no programa do que só monta', () => {
    const list = libraries({ packages: { '': {}, 'node_modules/a': { version: '1', license: 'MIT' }, 'node_modules/x/node_modules/@b/c': { version: '2', dev: true }, 'node_modules/@img/z': { version: '3', license: 'LGPL-3.0' } } });
    expect(list).toEqual([{ name: 'a', version: '1', license: 'MIT', shipped: true }, { name: '@b/c', version: '2', license: 'não informada', shipped: false }, { name: '@img/z', version: '3', license: 'LGPL-3.0', shipped: false }]);
  });
  it('acha as notas da versão certa', () => {
    const text = '# N\n\n## 2.0.0: b\n\nnova\n\n## 1.0.0: a\n\nvelha\n';
    expect(notesFor(text, '2.0.0')).toBe('## 2.0.0: b\n\nnova');
    expect(notesFor(text, '1.0.0')).toBe('## 1.0.0: a\n\nvelha');
    expect(() => notesFor(text, '3.0.0')).toThrow('não fala');
  });
});
