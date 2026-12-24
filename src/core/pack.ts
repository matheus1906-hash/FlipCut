// Pacote para compartilhar: o projeto e as mídias num arquivo só.
// Por dentro é um .tar comum, que qualquer descompactador abre. Com senha, tudo vai cifrado (AES-GCM de 256 bits).
import { uid } from './project';
import type { Project } from './types';
import { validateProject } from './validate';

export const PACK_FILE = /\.flipcutpack$/i;
const BLOCK = 512, PROJECT = 'projeto.json', FOLDER = 'midias/';
const PROJECT_LIMIT = 100 * 1024 * 1024, MOST_FILES = 10_000;
const text = new TextEncoder();

export class PasswordNeeded extends Error { constructor() { super('este projeto é privado: digite a senha'); } }
export class WrongPassword extends Error { constructor() { super('senha errada ou arquivo alterado'); } }

function header(name: string, size: number): Uint8Array<ArrayBuffer> {
  const h = new Uint8Array(BLOCK), put = (s: string, at: number) => h.set(text.encode(s), at);
  put(name, 0); put('0000644\0', 100); put('0000000\0', 108); put('0000000\0', 116);
  put(`${size.toString(8).padStart(11, '0')}\0`, 124); put('00000000000\0', 136); put('        ', 148); put('0', 156); put('ustar\u000000', 257);
  put(`${h.reduce((a, b) => a + b, 0).toString(8).padStart(6, '0')}\0 `, 148);
  return h;
}
const padding = (size: number) => new Uint8Array((BLOCK - size % BLOCK) % BLOCK);

/** As mídias entram como estão, sem passar pela memória. */
export function makePack(p: Project, files: Map<string, Blob>): Blob {
  const json = new Blob([JSON.stringify(p)]), parts: BlobPart[] = [header(PROJECT, json.size), json, padding(json.size)];
  for (const m of p.media) {
    const file = files.get(m.id);
    if (file) parts.push(header(FOLDER + m.id, file.size), file, padding(file.size));
  }
  return new Blob([...parts, new Uint8Array(BLOCK * 2)], { type: 'application/x-flipcut' });
}

/** Troca os identificadores: um pacote de fora nunca pode ocupar o lugar de uma mídia que já está no app. */
function renamed(p: Project, files: Map<string, Blob>) {
  const ids = new Map([...p.media, ...p.tracks, ...p.tracks.flatMap(t => t.clips)].map(x => [x.id, uid()]));
  const fresh = (v: unknown): unknown => typeof v === 'string' ? ids.get(v) ?? v : Array.isArray(v) ? v.map(fresh) : v && typeof v === 'object' ? Object.fromEntries(Object.entries(v).map(([k, x]) => [k, fresh(x)])) : v;
  return { project: validateProject(fresh(p)), files: new Map([...files].map(([id, f]) => [ids.get(id)!, f])) };
}
export const asNew = (p: Project) => renamed(p, new Map()).project;

export async function readPack(pack: Blob): Promise<{ project: Project; files: Map<string, Blob> }> {
  const broken = () => new Error('pacote danificado ou incompleto'), found = new Map<string, Blob>(), decoder = new TextDecoder();
  for (let at = 0; at + BLOCK <= pack.size && found.size < MOST_FILES;) {
    const h = new Uint8Array(await pack.slice(at, at + BLOCK).arrayBuffer());
    if (!h[0]) break;
    const word = (from: number, length: number) => decoder.decode(h.subarray(from, from + length)).split('\0')[0].trim();
    const name = word(0, 100), size = parseInt(word(124, 12), 8);
    if (word(257, 5) !== 'ustar' || !Number.isSafeInteger(size) || size < 0 || at + BLOCK + size > pack.size) throw broken();
    found.set(name, pack.slice(at + BLOCK, at + BLOCK + size));
    at += BLOCK + size + padding(size).length;
  }
  const json = found.get(PROJECT);
  if (!json || json.size > PROJECT_LIMIT) throw broken();
  let data: unknown;
  try { data = JSON.parse(await json.text()); } catch { throw broken(); }
  const project = validateProject(data), files = new Map<string, Blob>();
  for (const m of project.media) { const file = found.get(FOLDER + m.id); if (file) files.set(m.id, file); }
  return renamed(project, files);
}

// Cifra: o conteúdo é dividido em pedaços, cada um com o seu número e a marca de último. Trocar, repetir ou cortar um pedaço é percebido.
const MAGIC = text.encode('FLIPCUT1'), SALT = 16, NONCE = 8, HEAD = MAGIC.length + SALT + NONCE, CHUNK = 4 * 1024 * 1024, TAG = 16;
const ROUNDS = 600_000;

async function keyFor(password: string, salt: Uint8Array<ArrayBuffer>) {
  const base = await crypto.subtle.importKey('raw', text.encode(password.normalize('NFKC')), 'PBKDF2', false, ['deriveKey']);
  return crypto.subtle.deriveKey({ name: 'PBKDF2', hash: 'SHA-256', salt, iterations: ROUNDS }, base, { name: 'AES-GCM', length: 256 }, false, ['encrypt', 'decrypt']);
}
const seal = (nonce: Uint8Array, index: number, last: boolean) => {
  const iv = new Uint8Array(12);
  iv.set(nonce); new DataView(iv.buffer).setUint32(NONCE, index);
  return { name: 'AES-GCM', iv, additionalData: new Uint8Array([last ? 1 : 0]) };
};

export async function isLocked(pack: Blob) {
  const start = new Uint8Array(await pack.slice(0, MAGIC.length).arrayBuffer());
  return start.length === MAGIC.length && start.every((v, i) => v === MAGIC[i]);
}

export function lock(plain: Blob, password: string): ReadableStream<Uint8Array<ArrayBuffer>> {
  const salt = crypto.getRandomValues(new Uint8Array(SALT)), nonce = crypto.getRandomValues(new Uint8Array(NONCE));
  let key: CryptoKey, index = 0;
  return new ReadableStream({
    async start(out) { key = await keyFor(password, salt); const head = new Uint8Array(HEAD); head.set(MAGIC); head.set(salt, MAGIC.length); head.set(nonce, MAGIC.length + SALT); out.enqueue(head); },
    async pull(out) {
      const from = index * CHUNK, last = from + CHUNK >= plain.size;
      out.enqueue(new Uint8Array(await crypto.subtle.encrypt(seal(nonce, index++, last), key, await plain.slice(from, from + CHUNK).arrayBuffer())));
      if (last) out.close();
    },
  }, { highWaterMark: 1 });
}

export async function unlock(pack: Blob, password: string): Promise<Blob> {
  const head = new Uint8Array(await pack.slice(0, HEAD).arrayBuffer());
  if (head.length < HEAD) throw new WrongPassword();
  const key = await keyFor(password, head.slice(MAGIC.length, MAGIC.length + SALT)), nonce = head.slice(MAGIC.length + SALT), size = CHUNK + TAG;
  const open = async (index: number) => {
    const from = HEAD + index * size, last = from + size >= pack.size;
    try { return { last, data: new Uint8Array(await crypto.subtle.decrypt(seal(nonce, index, last), key, await pack.slice(from, from + size).arrayBuffer())) }; } catch { throw new WrongPassword(); }
  };
  await open(0); // senha errada aparece logo, antes de ler o arquivo inteiro
  let index = 0;
  const stream = new ReadableStream<Uint8Array<ArrayBuffer>>({ async pull(out) { const { data, last } = await open(index++); out.enqueue(data); if (last) out.close(); } }, { highWaterMark: 1 });
  return new Response(stream).blob();
}
