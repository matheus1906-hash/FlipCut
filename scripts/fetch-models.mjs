// Baixa os modelos de fala que vão dentro do instalador. O app não acessa a rede; quem baixa é quem compila.
// Cada arquivo é preso a uma versão e conferido por SHA-256.
import { createHash } from 'node:crypto';
import { createReadStream } from 'node:fs';
import { copyFile, mkdir, readFile, rename, writeFile } from 'node:fs/promises';
import { createRequire } from 'node:module';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';

const HERE = dirname(fileURLToPath(import.meta.url));
const FOLDER = join(HERE, '..', 'public', 'models');
const LIST = join(HERE, 'models.json');
const FILES = ['config.json', 'generation_config.json', 'preprocessor_config.json', 'tokenizer.json', 'tokenizer_config.json',
  'onnx/encoder_model_quantized.onnx', 'onnx/decoder_model_merged_quantized.onnx'];
const ATTEMPTS = 6;

async function hashOf(path) {
  const hash = createHash('sha256');
  try { for await (const chunk of createReadStream(path)) hash.update(chunk); } catch { return null; }
  return hash.digest('hex');
}

async function download(url) {
  for (let attempt = 1; ; attempt++) {
    try {
      const reply = await fetch(url);
      if (!reply.ok) throw new Error(`${reply.status} em ${url}`);
      return Buffer.from(await reply.arrayBuffer());
    } catch (e) {
      if (attempt === ATTEMPTS) throw e;
      // 3, 6, 12, 24 e 48 s: o servidor às vezes recusa por excesso de pedidos (429) e só volta depois de um tempo.
      await new Promise(ok => setTimeout(ok, 1500 * 2 ** attempt));
    }
  }
}

// `--lock` anota os códigos dos arquivos atuais; use só ao trocar de versão, e revise a diferença.
const locking = process.argv.includes('--lock');
const models = JSON.parse(await readFile(LIST, 'utf8'));
await Promise.all(Object.entries(models).flatMap(([name, model]) => FILES.map(async file => {
  const path = join(FOLDER, name, file);
  if (!locking && await hashOf(path) === model.sha256[file]) return;
  const bytes = await download(`https://huggingface.co/${model.source}/resolve/${model.revision}/${file}`);
  const found = createHash('sha256').update(bytes).digest('hex');
  if (locking) model.sha256[file] = found;
  else if (found !== model.sha256[file]) throw new Error(`${name}/${file} não é o arquivo esperado`);
  await mkdir(dirname(path), { recursive: true });
  await writeFile(`${path}.parcial`, bytes);
  await rename(`${path}.parcial`, path);
})));
if (locking) await writeFile(LIST, `${JSON.stringify(models, null, 2)}\n`);

// Detectores de rosto e de corpo, para a legenda não cobrir quem aparece.
await mkdir(join(FOLDER, 'detect'), { recursive: true });
await Promise.all(Object.entries(JSON.parse(await readFile(join(HERE, 'detectors.json'), 'utf8'))).map(async ([name, { url, sha256 }]) => {
  const path = join(FOLDER, 'detect', name);
  if (await hashOf(path) === sha256) return;
  const bytes = await download(url);
  if (createHash('sha256').update(bytes).digest('hex') !== sha256) throw new Error(`${name} não é o arquivo esperado`);
  await writeFile(`${path}.parcial`, bytes);
  await rename(`${path}.parcial`, path);
}));

// Leitor de textos na imagem: já vem conferido pelo npm; aqui só vai para a pasta que entra no instalador.
const { resolve } = createRequire(import.meta.url), READER = join(FOLDER, 'reader');
await mkdir(READER, { recursive: true });
await copyFile(join(dirname(resolve('tesseract.js/package.json')), 'dist/worker.min.js'), join(READER, 'worker.js'));
await copyFile(join(dirname(resolve('tesseract.js-core/package.json')), 'tesseract-core-simd-lstm.wasm.js'), join(READER, 'core.js'));
await Promise.all(['por', 'eng', 'spa', 'fra', 'deu', 'jpn', 'chi_sim'].map(l => copyFile(join(dirname(resolve(`@tesseract.js-data/${l}/package.json`)), `4.0.0_best_int/${l}.traineddata.gz`), join(READER, `${l}.traineddata.gz`))));
console.log('Modelos de fala, de rosto e de leitura prontos.');
