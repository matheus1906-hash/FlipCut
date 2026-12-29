import { describe, expect, it } from 'vitest';
import { doubtsIn, findFixes, fixText, fixWords, fixesIn, joinTerms, parseTerms, replaceText, retime, showTerms } from '../../src/core/dictionary';
import type { Word } from '../../src/core/speech';

const TERMS = parseTerms('Bella\nVictor Krauss\nAchadinhos BR\nOPERAÇÃO BELLA\nMercado Livre\nRyzen\nGalaxy\nObjetivo Principal');
const say = (text: string): Word[] => text.split(' ').map((w, i) => ({ text: ` ${w}`, start: i, end: i + 0.9 }));
/** Só o que vem marcado, como quem aceita a lista sem mexer. */
const corrected = (text: string) => fixText(text, fixesIn(text, TERMS).filter(f => f.sure));

describe('dicionário de nomes', () => {
  it.each([
    ['O Víctor Kraus chegou.', 'O Victor Krauss chegou.'],
    ['E o vitor krause, claro', 'E o Victor Krauss, claro'],
    ['Veja no mercado livre!', 'Veja no Mercado Livre!'],
    ['aqui é o achadinhos br', 'aqui é o Achadinhos BR'],
    ['Começa a operação Bela.', 'Começa a OPERAÇÃO BELLA.'],
    ['tem um ryzen dentro', 'tem um Ryzen dentro'],
    ['O objeixo principal é', 'O Objetivo Principal é'],
    ['a pequena Bela correu', 'a pequena Bella correu'],
  ])('%s', (before, after) => expect(corrected(before)).toBe(after));

  it.each(['que coisa mais bela', 'uma galáxia distante', 'o mercado estava livre', 'ele fez a operação ontem', 'bem-vindo à vida', 'comprei, no mercado. Livre de taxas'])('não mexe sozinho em "%s"', text => {
    expect(corrected(text)).toBe(text);
  });
  it('mostra a dúvida, sem marcar', () => {
    expect(fixesIn('que coisa mais bela', TERMS)).toEqual([{ at: 3, count: 1, from: 'bela', to: 'Bella', sure: false }]);
  });
  it('não sugere trocar o que já está certo', () => expect(fixesIn('Victor Krauss e Bella na OPERAÇÃO BELLA do Achadinhos BR', TERMS)).toEqual([]));
  it('usa os erros conhecidos, mesmo sem parecer com o nome', () => {
    const terms = parseTerms('Ryzen = raio zen, raisin');
    expect(fixText('um raio zen novo', fixesIn('um raio zen novo', terms))).toBe('um Ryzen novo');
  });
  it('mantém o tempo da fala ao trocar o número de palavras', () => {
    const words = say('eu e o acha dinhos br hoje.'), out = fixWords(words, findFixes(words.map(w => w.text), TERMS));
    expect(out.map(w => w.text).join('').trim()).toBe('eu e o Achadinhos BR hoje.');
    expect(out[3].start).toBe(3); expect(out[4].end).toBeCloseTo(5.9); expect(out[5]).toEqual(words[6]);
    out.slice(1).forEach((w, i) => expect(w.start).toBeGreaterThanOrEqual(out[i].start));
  });
  it('lê, junta e escreve listas', () => {
    const list = parseTerms('\uFEFF# nomes\r\nBella\r\n\r\n  Victor   Krauss = Vítor Kraus ; Victor Craus,Vítor Kraus\nbella\n---');
    expect(list).toEqual([{ text: 'Bella', also: [] }, { text: 'Victor Krauss', also: ['Vítor Kraus', 'Victor Craus'] }]);
    expect(parseTerms(showTerms(list))).toEqual(list);
    expect(joinTerms(parseTerms('BELLA'), list).map(t => t.text)).toEqual(['BELLA', 'Victor Krauss']);
    expect(parseTerms(Array.from({ length: 3000 }, (_, i) => `Nome${i}`).join('\n'))).toHaveLength(1000);
  });
  it('mil legendas e duzentos nomes não travam a tela', () => {
    const terms = parseTerms(Array.from({ length: 200 }, (_, i) => `Marca ${String.fromCharCode(97 + i % 26)}ona${i} Silva`).join('\n')), began = performance.now();
    for (let i = 0; i < 1000; i++) { fixesIn(`a frase número ${i} fala de um produto`, terms); doubtsIn(`a frase número ${i} fala de um produto`, terms); }
    expect(performance.now() - began).toBeLessThan(1500); // 0,4 s no servidor de testes; eram 5,3 s
  });
});

describe('reescrever legendas', () => {
  it('mantém o ritmo do que não mudou', () => {
    expect(retime('eu vi o vitor ontem', 'eu vi o Victor Krauss ontem', [0, 0.2, 0.4, 0.5, 0.9])).toEqual([0, 0.2, 0.4, 0.5, 0.7, 0.9]);
    expect(retime('a b c', 'a c', [0, 0.3, 0.6])).toEqual([0, 0.6]);
    expect(retime('a b', 'a b c', [])).toEqual([]);
  });
  it('procura e troca palavras inteiras, sem confundir acentos nem símbolos', () => {
    expect(replaceText('Bela, belamente bela', 'bela', 'Bella')).toBe('Bella, belamente Bella');
    expect(replaceText('belamente', 'bela', 'X', false)).toBe('Xmente');
    expect(replaceText('custa $5 (hoje)', '$5 (hoje)', '$& reais', false)).toBe('custa $& reais');
    expect(replaceText('ação e reação', 'ação', 'x')).toBe('x e reação');
  });
  it('aponta nomes que não conhece', () => {
    expect(doubtsIn('Hoje o Ricardo e a Bella. Depois fomos', TERMS)).toEqual(['Ricardo']);
    expect(doubtsIn('TUDO EM MAIÚSCULAS', TERMS)).toEqual([]);
  });
});
