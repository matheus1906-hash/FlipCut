// Projetos de demonstração das fotos e do vídeo do README, montados com as filmagens livres de footage.mjs.
import { copyFileSync, existsSync, statSync, writeFileSync } from 'node:fs';
import { execFileSync } from 'node:child_process';
import { basename, join } from 'node:path';
import { createServer } from 'vite';
import { ROOT } from '../tests/e2e/harness.mjs';
import { FOLDER, footage, prepareFootage } from './footage.mjs';

const SOUNDS = { trilha: ['Trilha', 'musica-tensa'], pulso: ['Pulso', 'musica-animada'], orquestra: ['Orquestra', 'orquestra'], impacto: ['Impacto', 'impacto'], passagem: ['Passagem', 'passagem'], suspense: ['Suspense', 'suspense'] };

/** Roteiros: nome, tamanho, filmagens, instante da capa e montagem. */
const FILMS = ({ fx, look, push }) => [
  ['Órbita', [1920, 1080], ['Aurora', 'Face da Lua', 'Amanhecer em órbita'], 1.2, k => {
    [0, 1, 2].forEach(i => k.main(i, 3.4, { keys: push(3.4) }, i ? ['dissolve-film', 0.8] : undefined));
    k.title('cinema', 'ÓRBITA', 0.4, 2.6); k.title('chapter', 'O lado de lá', 3.8, 2.4); k.music('orquestra');
  }],
  ['Retrato', [1080, 1350], ['Olhar', 'Vigia'], 1, k => { [0, 1].forEach(i => k.main(i, 2.2, { nodes: look('teal-orange'), scale: 2.3 }, i ? ['whip', 0.4] : undefined)); k.music('pulso'); }],
  ['Torre', [2560, 1080], ['Torre dourada', 'Oficina', 'Vigia'], 1, k => { [0, 1, 2].forEach(i => k.main(i, 2.2, { nodes: look('golden'), scale: 1.34 }, i ? ['light-leak', 0.5] : undefined)); k.title('cinema', 'A TORRE', 0.3, 1.8); k.music('orquestra'); }],
  ['Turno da noite', [1080, 1920], ['Operador', 'Hologramas'], 1, k => { [0, 1].forEach(i => k.main(i, 1.8, { scale: 3.17, x: i ? 0 : -0.3 }, i ? ['glitch', 0.4] : undefined)); k.title('hook', 'TURNO DA NOITE', 0.2, 1.6); k.music('pulso'); }],
  ['Neon', [1920, 1080], ['Amanhecer em órbita', 'Cidade ao anoitecer', 'Laboratório neon', 'Operador', 'Olhar', 'Silhueta na luz', 'Torre dourada', 'Hologramas', 'Vigia', 'Robô'], 6.9, k => {
    const cuts = [[3], [2.4, 'dissolve-film', 0.9], [2.6, 'glitch', 0.5], [2.6, 'whip', 0.5], [2.5, 'zoom-in', 0.6], [2.3, 'flash', 0.5], [2.2, 'light-leak', 0.7], [1.7, 'glitch', 0.4], [2.2, 'dissolve-film', 0.7], [1.7, 'whip', 0.4]];
    cuts.forEach(([duration, id, time], i) => { k.main(i, duration, { nodes: look(i === 1 ? 'blockbuster' : 'teal-orange').map(n => ({ ...n, mix: 0.45 })), keys: i % 2 ? push(duration, 1.02, 1.12) : {} }, id && [id, time]); if (i) k.sound(i % 3 ? 'passagem' : 'impacto', k.end - duration - 0.2, 0.6); });
    k.scene('title-chrome', 3, 'NEON', {}, ['flash', 0.5]);
    k.title('cinema', 'O FUTURO CHEGOU', 0.5, 2.2, { scale: 0.8 }); k.title('cinema', 'E ESTÁ ACORDADO', 10.9, 2, { scale: 0.7, y: 0.36 });
    k.adjust(5.2, 7.6, { effects: [fx('grain')] }); k.sound('suspense', 19, 0.7); k.music('trilha', 0.7); k.master('master-cinema');
  }],
];

/** Grava os projetos e devolve, para cada um, os arquivos que a janela de abrir deve receber. */
export async function prepareDemos() {
  await prepareFootage();
  const vite = await createServer({ root: ROOT, server: { middlewareMode: true, hmr: false, ws: false }, appType: 'custom', logLevel: 'error' });
  try {
    const kit = await vite.ssrLoadModule('/src/core/catalog/kit.ts');
    const duration = file => +execFileSync('ffprobe', ['-v', 'error', '-show_entries', 'format=duration', '-of', 'csv=p=0', file]);
    const thumb = file => `data:image/jpeg;base64,${execFileSync('ffmpeg', ['-v', 'error', '-ss', '0.4', '-i', file, '-frames:v', '1', '-vf', 'scale=320:-2', '-f', 'mjpeg', '-q:v', '4', '-']).toString('base64')}`;
    const media = (file, id, kind) => ({ id, name: basename(file), kind, size: statSync(file).size, duration: duration(file), width: kind === 'video' ? 1920 : 0, height: kind === 'video' ? 1080 : 0, hasAudio: kind === 'audio', thumb: kind === 'video' ? thumb(file) : '' });
    const sounds = new Map(Object.entries(SOUNDS).map(([id, [name, source]]) => {
      const file = join(FOLDER, `${name}.mp3`);
      if (!existsSync(file)) copyFileSync(join(ROOT, `public/samples/${source}.mp3`), file);
      return [id, media(file, `som-${id}`, 'audio')];
    }));
    return FILMS(kit).map(([name, size, clips, cover, build], film) => {
      const k = new kit.Kit({ label: name, size, fps: 24 }, clips.map((c, i) => media(footage(c), `filme-${film}-${i}`, 'video')), new Map([...sounds].map(([id, m]) => [id, { ...m, id: `filme-${film}-${m.id}` }])), text => text);
      build(k);
      const used = new Set(k.p.tracks.flatMap(t => t.clips.flatMap(c => c.sides[0].mediaId ?? [])));
      k.p.media = k.p.media.filter(m => used.has(m.id));
      const project = join(FOLDER, `${name}.flipcut`);
      writeFileSync(project, JSON.stringify(k.p));
      return { name, cover, project, files: k.p.media.map(m => join(FOLDER, m.name)) };
    });
  } finally { await vite.close(); }
}

/** Abre um projeto de demonstração como uma pessoa faria: primeiro o projeto, depois as mídias. */
export async function openDemo(page, demo) {
  await page.setInputFiles('#file', demo.project);
  await page.waitForSelector('#home', { state: 'hidden' });
  await page.waitForTimeout(700);
  await page.setInputFiles('#file', demo.files);
  await page.waitForTimeout(2500 + demo.files.length * 400);
}
