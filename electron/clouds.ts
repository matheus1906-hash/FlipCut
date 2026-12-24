// Nuvens que já sincronizam uma pasta neste computador: acha a pasta e abre a escolha de arquivos nela. O programa nunca vê senha nem conta.
import { randomUUID } from 'node:crypto';
import { createReadStream } from 'node:fs';
import { readFile, readdir, stat } from 'node:fs/promises';
import { basename, join } from 'node:path';
import { Readable } from 'node:stream';

export const CLOUDS = {
  gdrive: { name: 'Google Drive', site: 'https://drive.google.com/' }, onedrive: { name: 'OneDrive', site: 'https://onedrive.live.com/' },
  dropbox: { name: 'Dropbox', site: 'https://www.dropbox.com/home' }, mega: { name: 'MEGA', site: 'https://mega.nz/' }, icloud: { name: 'iCloud Drive', site: 'https://www.icloud.com/iclouddrive/' },
  box: { name: 'Box', site: 'https://app.box.com/' }, pcloud: { name: 'pCloud', site: 'https://my.pcloud.com/' },
} as const;
export type CloudId = keyof typeof CLOUDS;
export const isCloud = (id: string): id is CloudId => Object.hasOwn(CLOUDS, id);
export interface Picked { token: string; name: string; size: number }

export interface Computer { platform: NodeJS.Platform; home: string; env: Record<string, string | undefined>; choose(folder: string | undefined, title: string): Promise<string[]>; browse(url: string): void }

const isFolder = (path: string) => stat(path).then(s => s.isDirectory(), () => false);
const names = (path: string) => readdir(path).catch(() => [] as string[]);

/** Lugares onde cada serviço costuma criar a pasta sincronizada. */
async function places(c: Computer): Promise<Record<CloudId, string[]>> {
  const { home, env } = c, at = (...p: string[]) => join(home, ...p);
  const found: Record<CloudId, string[]> = {
    gdrive: [at('Google Drive'), at('GoogleDrive'), at('Meu Drive'), at('My Drive')], onedrive: [env.OneDriveConsumer, env.OneDrive, env.OneDriveCommercial, at('OneDrive')].filter(x => x !== undefined),
    dropbox: [at('Dropbox')], mega: [at('MEGA'), at('MEGAsync'), at('Documents', 'MEGA'), at('Documents', 'MEGAsync')], icloud: [at('iCloudDrive'), at('Library', 'Mobile Documents', 'com~apple~CloudDocs')], box: [at('Box')], pcloud: [at('pCloudDrive'), 'P:\\'],
  };
  const inside = async (root: string) => (await names(root)).filter(n => /^(meu drive|my drive|mi unidad|mon drive|meine ablage)$/i.test(n) || n === 'マイドライブ' || n === '我的云端硬盘').map(n => join(root, n));
  if (c.platform === 'win32') for (const letter of 'GHIJKLMNOPQRSTUVWXYZDEF') found.gdrive.push(...await inside(`${letter}:\\`));
  if (c.platform === 'darwin') {
    const root = at('Library', 'CloudStorage');
    for (const n of await names(root)) {
      if (n.startsWith('GoogleDrive')) found.gdrive.unshift(...await inside(join(root, n)), join(root, n));
      else for (const [id, start] of [['onedrive', 'OneDrive'], ['dropbox', 'Dropbox'], ['box', 'Box']] as const) if (n.startsWith(start)) found[id].unshift(join(root, n));
    }
  }
  // O Dropbox anota onde a pessoa pôs a pasta.
  for (const base of [env.LOCALAPPDATA, env.APPDATA].filter(x => x !== undefined).map(x => join(x, 'Dropbox')).concat(at('.dropbox'))) {
    try {
      const info = JSON.parse(await readFile(join(base, 'info.json'), 'utf8')) as Record<string, { path?: unknown } | undefined>;
      for (const account of [info.personal, info.business]) if (typeof account?.path === 'string') found.dropbox.unshift(account.path);
    } catch { /* sem Dropbox */ }
  }
  return found;
}

export class Clouds {
  /** Só o que a pessoa escolheu na janela do sistema pode ser lido, por um código que ninguém adivinha. */
  private chosen = new Map<string, string>();
  constructor(private computer: Computer) {}

  private async folderOf(id: CloudId) { for (const p of (await places(this.computer))[id]) if (await isFolder(p)) return p; return undefined; }

  async list() {
    const all = await places(this.computer);
    return Promise.all((Object.keys(CLOUDS) as CloudId[]).map(async id => {
      let ready = false;
      for (const p of all[id]) if (await isFolder(p)) { ready = true; break; }
      return { id, name: CLOUDS[id].name, ready };
    }));
  }

  async pick(id: string): Promise<Picked[]> {
    if (!isCloud(id)) throw new Error('nuvem desconhecida');
    const files = await this.computer.choose(await this.folderOf(id), CLOUDS[id].name), picked: Picked[] = [];
    for (const path of files) {
      const info = await stat(path);
      if (!info.isFile()) continue;
      const token = randomUUID();
      this.chosen.set(token, path);
      picked.push({ token, name: basename(path), size: info.size });
    }
    return picked;
  }

  /** Entrega o arquivo uma vez; se ele só existe na nuvem, o próprio serviço o baixa durante a leitura. */
  async open(token: string): Promise<Response | null> {
    const path = this.chosen.get(token);
    if (!path) return null;
    this.chosen.delete(token);
    const { size } = await stat(path);
    return new Response(Readable.toWeb(createReadStream(path)) as ReadableStream<Uint8Array>, { headers: { 'content-type': 'application/octet-stream', 'content-length': String(size), 'x-content-type-options': 'nosniff' } });
  }

  visit(id: string) {
    if (!isCloud(id)) throw new Error('nuvem desconhecida');
    this.computer.browse(CLOUDS[id].site);
    return { ok: true };
  }
}
