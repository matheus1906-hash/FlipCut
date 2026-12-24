// Treina o classificador de pedidos dos agentes e mede o acerto com frases que não entraram no treino.
// Uso: node scripts/train-assistant.mjs   (Node 24 lê o TypeScript de features.ts direto)
import { readFileSync, writeFileSync } from 'node:fs';
import { BUCKETS, featuresOf } from '../src/core/agents/features.ts';

const LANGUAGES = ['pt', 'en', 'es', 'fr', 'de', 'ja', 'zh'], EPOCHS = 24, RATE = 0.6, DECAY = 2e-5;
/** Pessoas pedem com rodeios: o modelo aprende a ignorá-los. */
const POLITE = {
  pt: [['por favor ', ''], ['quero que você ', ''], ['', ' por favor'], ['você pode ', ''], ['preciso que ', '']], en: [['please ', ''], ['can you ', ''], ['', ' please'], ['i need you to ', '']],
  es: [['por favor ', ''], ['quiero que ', ''], ['', ' por favor'], ['puedes ', '']], fr: [['s\'il te plaît ', ''], ['je veux que tu ', ''], ['peux-tu ', '']], de: [['bitte ', ''], ['kannst du ', ''], ['ich möchte dass du ', '']],
  ja: [['', 'ください'], ['', 'ほしい'], ['すみません、', '']], zh: [['请', ''], ['帮我', ''], ['我想', '']],
};
/** Complementos que não mudam o pedido: ensinam que "vídeo", "cena" e "clipe" sozinhos não dizem nada. */
const NEUTRAL = {
  pt: ['no vídeo', 'em todas as cenas', 'nesse clipe', 'do projeto', 'agora', 'para mim'], en: ['in the video', 'in every scene', 'on this clip', 'in the project', 'now', 'for me'], es: ['en el vídeo', 'en todas las escenas', 'en este clip', 'ahora', 'para mí'],
  fr: ['dans la vidéo', 'dans toutes les scènes', 'sur ce clip', 'maintenant', 'pour moi'], de: ['im video', 'in jeder szene', 'in diesem clip', 'jetzt', 'für mich'], ja: ['動画の', 'シーンの', 'クリップの', '全部の'], zh: ['视频里', '场景中', '这个片段', '全部', '现在'],
};
const read = name => readFileSync(new URL(`assistant/${name}`, import.meta.url), 'utf8').split(/\r?\n/).filter(l => l && !l.startsWith('#')).map(l => l.split('|'));
const rows = read('phrases.txt'), intents = rows.map(r => r[0]);
const each = (table, fn) => table.forEach(([intent, ...cells]) => cells.forEach((cell, l) => { for (const text of cell.split(';')) fn(text.trim(), intents.indexOf(intent), LANGUAGES[l]); }));
const train = [], test = [];
let turn = 0;
each([...rows, ...read('more.txt')], (text, y, language) => {
  const add = t => train.push([featuresOf(t), y]);
  add(text);
  for (const [a, b] of POLITE[language]) add(a + text + b);
  const extra = NEUTRAL[language], spaced = !['ja', 'zh'].includes(language);
  for (let i = 0; i < 3; i++) { const x = extra[turn++ % extra.length]; add(spaced ? `${text} ${x}` : x + text); }
});
each(read('held-out.txt'), (text, y, language) => test.push({ text, y, language }));

let seed = 42;
const random = () => { seed = (seed * 16807) % 2147483647; return seed / 2147483647; };
const N = intents.length, weights = new Float32Array(BUCKETS * N), bias = new Float32Array(N), scores = new Float64Array(N);
function predict(features) {
  scores.set(bias);
  for (const [k, v] of features) for (let c = 0; c < N; c++) scores[c] += weights[k * N + c] * v;
  const top = Math.max(...scores);
  let sum = 0;
  for (let c = 0; c < N; c++) sum += scores[c] = Math.exp(scores[c] - top);
  for (let c = 0; c < N; c++) scores[c] /= sum;
  return scores;
}
for (let epoch = 0; epoch < EPOCHS; epoch++) {
  for (let i = train.length - 1; i > 0; i--) { const j = Math.floor(random() * (i + 1)); [train[i], train[j]] = [train[j], train[i]]; }
  const rate = RATE * (1 - epoch / EPOCHS) + 0.02;
  for (const [features, y] of train) {
    const p = predict(features);
    for (let c = 0; c < N; c++) {
      const error = p[c] - (c === y ? 1 : 0);
      bias[c] -= rate * error * 0.1;
      for (const [k, v] of features) weights[k * N + c] -= rate * (error * v + DECAY * weights[k * N + c]);
    }
  }
}

const scale = weights.reduce((m, v) => Math.max(m, Math.abs(v)), 0) / 127;
const packed = Int8Array.from(weights, v => Math.round(v / scale));
for (let i = 0; i < weights.length; i++) weights[i] = packed[i] * scale; // mede o modelo como ele vai no app
const right = {}, wrong = [];
for (const { text, y, language } of test) {
  const p = predict(featuresOf(text)), best = p.indexOf(Math.max(...p));
  (right[language] ??= [0, 0])[1]++;
  if (best === y) right[language][0]++; else wrong.push(`${language} "${text}": ${intents[y]} → ${intents[best]}`);
}
const hits = Object.values(right).reduce((s, [h]) => s + h, 0), accuracy = hits / test.length;
console.log(`${train.length} frases de treino, ${test.length} de medição, acerto ${(accuracy * 100).toFixed(1)}%`);
console.log(Object.entries(right).map(([l, [h, n]]) => `${l} ${h}/${n}`).join('  '));
console.log(wrong.join('\n'));
writeFileSync(new URL('../src/core/agents/model.json', import.meta.url), JSON.stringify({ intents, scale, bias: [...bias].map(v => +v.toFixed(4)), accuracy: +accuracy.toFixed(3), measuredWith: test.length, weights: Buffer.from(packed.buffer).toString('base64') }));
