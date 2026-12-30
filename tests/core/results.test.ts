import { describe, expect, it } from 'vitest';
import { LOCALES, dictionaryOf, type Locale } from '../../src/i18n';
import { compareTests, exportResults, guessTest, importResults, makeResult, parseTable, readCount, readPercent, readResults } from '../../src/core/results';

describe('resultados', () => {
  it('lê CSV com aspas, quebra de linha dentro da célula e ponto e vírgula', () => {
    expect(parseTable('\uFEFFa,b\r\n"x, ""y""","1\n2"\r\n\r\n')).toEqual([['a', 'b'], ['x, "y"', '1\n2']]);
    expect(parseTable('a;b;c\n1,5;2;3')).toEqual([['a', 'b', 'c'], ['1,5', '2', '3']]);
  });
  it('lê números nos dois jeitos de escrever', () => {
    expect(['1.234', '1,234', '1 234 567', '12', '-3', '12.0', 'x', ''].map(readCount)).toEqual([1234, 1234, 1234567, 12, -3, 12, null, null]);
    expect(['45,6', '45.6%', '101', '', '0:34'].map(readPercent)).toEqual([45.6, 45.6, 101, null, null]);
  });
  it('entende o arquivo do YouTube Studio e pula a linha da soma', () => {
    const { rows, skipped } = importResults('Conteúdo,Título do vídeo,Horário de publicação do vídeo,Duração,Visualizações,Tempo de exibição (horas),Inscritos,Porcentagem visualizada média (%),Comentários adicionados\nTotal,,,,3000,20,12,70,33\nabc,"Bella e a caixa - A","1 de dez. de 2026",22,2000,12,9,"78,5",30\ndef,Bella e a caixa - B,x,22,1000,8,3,60.1,3\nghi,Quebrado,x,22,muitos,,,,\n');
    expect(skipped).toBe(1);
    expect(rows.map(r => ({ ...r, id: '' }))).toEqual([
      { id: '', name: 'Bella e a caixa - A', test: 'Bella e a caixa', version: 'A', views: 2000, retention: 78.5, comments: 30, subscribers: 9 },
      { id: '', name: 'Bella e a caixa - B', test: 'Bella e a caixa', version: 'B', views: 1000, retention: 60.1, comments: 3, subscribers: 3 }]);
    expect(importResults('Video title,Views,Average percentage viewed (%),Subscribers\nCat,"1,200",55.5,4').rows[0]).toMatchObject({ views: 1200, retention: 55.5, subscribers: 4, comments: null });
    expect(() => importResults('a,b\n1,2')).toThrow('colunas');
  });
  it('não inventa par quando o título só termina em A', () => {
    expect(guessTest('Vitamina A')).toEqual({ test: '', version: '' });
    expect(guessTest('Caixa (abertura b).mp4')).toEqual({ test: 'Caixa', version: 'B' });
    expect(guessTest('Caixa_A')).toEqual({ test: 'Caixa', version: 'A' });
  });
  const pair = (a: object, b: object) => compareTests([makeResult({ name: 'a', test: 'Caixa', version: 'A', ...a }), makeResult({ name: 'b', test: 'caixa ', version: 'B', ...b })])[0].metrics.map(m => [m.metric, m.verdict]);
  it('só aponta um lado quando há gente bastante e a diferença não é acaso', () => {
    expect(pair({ views: 10_000, retention: 80, comments: 90, subscribers: 21 }, { views: 10_000, retention: 62, comments: 40, subscribers: 19 })).toEqual([['retention', 'A'], ['comments', 'A'], ['subscribers', 'close']]);
    expect(pair({ views: 60, retention: 90, comments: 9 }, { views: 9000, retention: 40, comments: 2 })).toEqual([['retention', 'few'], ['comments', 'few']]);
    expect(pair({ views: 5000, comments: 3 }, { views: 5000, comments: 1 })).toEqual([['comments', 'few']]);
  });
  it('sem par não compara', () => expect(compareTests([makeResult({ test: 'x', version: 'A', views: 1000 })])).toEqual([]));
  it('exporta sem deixar um título virar fórmula, e volta igual', () => {
    const rows = [makeResult({ name: '=HYPERLINK("x")', test: 'T', version: 'A', views: 10, retention: 50.5, comments: null, subscribers: -2 })], csv = exportResults(rows, ['Título', 'Teste', 'Versão', 'Visualizações', 'Retenção (%)', 'Comentários', 'Inscritos']);
    expect(csv).toContain(`"'=HYPERLINK(""x"")"`);
    expect(importResults(csv).rows[0]).toMatchObject({ test: 'T', version: 'A', views: 10, retention: 50.5, comments: null, subscribers: -2 });
  });
  it('a planilha baixada em qualquer idioma volta', () => {
    for (const locale of Object.keys(LOCALES) as Locale[]) { const words = dictionaryOf(locale), head = ['Título', 'Teste', 'Versão', 'Visualizações', 'Retenção (%)', 'Comentários', 'Inscritos'].map(x => (words as any)[x] ?? (words as any).get?.(x) ?? x); expect([locale, importResults(exportResults([makeResult({ name: 'X', test: 'T', version: 'B', views: 7, retention: 1.5, comments: 2, subscribers: 3 })], head)).rows[0]]).toMatchObject([locale, { test: 'T', version: 'B', views: 7, retention: 1.5, comments: 2, subscribers: 3 }]); }
  });
  it('dados guardados estragados não derrubam o painel', () => { expect(readResults('x')).toEqual([]); expect(readResults([null, { name: 3, views: Infinity, retention: -1, version: 'C' }])[0]).toMatchObject({ name: '', views: 0, retention: null, version: '' }); });
});
