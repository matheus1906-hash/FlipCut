// Filmagens livres usadas nas fotos e no vídeo do README. Ficam em .demonstracao/, fora do repositório.
import { execFile, execFileSync } from 'node:child_process';
import { existsSync, mkdirSync, rmSync } from 'node:fs';
import { join } from 'node:path';
import { promisify } from 'node:util';
import { ROOT } from '../tests/e2e/harness.mjs';

export const FOLDER = join(ROOT, '.demonstracao');
const NASA = id => `https://images-assets.nasa.gov/video/${id}/${id}`;
const STEEL = join(FOLDER, 'tears_of_steel_1080p.mov'), STEEL_ZIP = 'https://download.blender.org/demo/movies/ToS/tears_of_steel_1080p.mov.zip';
const ORION = `${NASA('Artemis_I_Orion_in_space_animation4K_2021')}~medium.mp4`;

/** Nome, origem, início, duração, lado do assunto nos quadros largos (0 esquerda, 1 direita) e quanto da altura aproveitar. */
const SHOTS = [
  ['Laboratório neon', STEEL, 53.6, 2.8, 0.45], ['Silhueta na luz', STEEL, 216, 2.6, 0.35], ['Cidade ao anoitecer', STEEL, 70.2, 3, 0.5],
  ['Olhar', STEEL, 412.1, 2.8, 0.75], ['Operador', STEEL, 420.1, 4.6, 0.8], ['Torre dourada', STEEL, 438.5, 2.4, 0.2],
  ['Oficina', STEEL, 462.1, 2.8, 0.5], ['Robô', STEEL, 299.1, 1.8, 0.5], ['Hologramas', STEEL, 45.6, 1.8, 0.5], ['Vigia', STEEL, 434.1, 2.3, 0.6],
  ['Aurora', `${NASA('jsc2022m000172_Earth_in_4K_Expedition_65_Edition')}~large.mp4`, 2646, 6, 0.5], ['Amanhecer em órbita', ORION, 138, 4, 0.2, 0.79], ['Face da Lua', ORION, 74, 4, 0.5, 0.79],
];
export const footage = name => join(FOLDER, `${name}.mp4`);
const run = promisify(execFile);

export async function prepareFootage() {
  mkdirSync(FOLDER, { recursive: true });
  const missing = SHOTS.filter(([name]) => !existsSync(footage(name)));
  if (missing.some(s => s[1] === STEEL) && !existsSync(STEEL)) {
    const zip = join(FOLDER, 'filme.zip');
    execFileSync('curl', ['-fsSL', '-o', zip, STEEL_ZIP], { stdio: 'inherit' });
    execFileSync('unzip', ['-oqj', zip, '*.mov', '-d', FOLDER]);
    rmSync(zip);
  }
  for (let i = 0; i < missing.length; i += 3) {
    await Promise.all(missing.slice(i, i + 3).map(([name, source, start, duration, side, tall = 1]) =>
      run('ffmpeg', ['-v', 'error', '-y', '-ss', start, '-i', source, '-t', duration, '-an', '-vf', `crop=iw:trunc(ih*${tall}/2)*2,crop='min(iw,trunc(ih*16/9/2)*2)':'min(ih,trunc(iw*9/16/2)*2)':'(iw-ow)*${side}',scale=1920:1080:flags=lanczos`, '-c:v', 'libx264', '-crf', '15', '-preset', 'fast', '-g', '12', '-pix_fmt', 'yuv420p', footage(name)].map(String))));
  }
}
if (process.argv[1] === import.meta.filename) await prepareFootage();
