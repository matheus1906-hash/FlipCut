// Atualização dentro do programa: descobre a versão nova, baixa, confere e troca. Projetos e preferências ficam em outra pasta e não são tocados.
import { spawn } from 'node:child_process';
import { chmod, copyFile, mkdir, rename, rm, writeFile } from 'node:fs/promises';
import { dirname, join } from 'node:path';
import { download, matches, readText, request, type Fetch } from './net';

const FEED = 'https://api.github.com/repos/matheus1906-hash/FlipCut/releases/latest';
const DOWNLOADS = 'https://github.com/matheus1906-hash/FlipCut/releases/download/';
const HOSTS = ['api.github.com', 'github.com', 'objects.githubusercontent.com', 'release-assets.githubusercontent.com'];
const MAX_FEED = 1024 * 1024, MAX_SIZE = 1.5 * 1024 ** 3;

export type Kind = 'exe' | 'dmg' | 'AppImage' | 'deb';
export interface Release { version: string; notes: string; name: string; url: string; size: number; sha256: string }
export interface Status { state: 'idle' | 'checking' | 'none' | 'available' | 'downloading' | 'ready' | 'error'; version?: string; notes?: string; done?: number; size?: number; error?: string; manual?: boolean }

const parts = (v: string) => /^v?(\d{1,5})\.(\d{1,5})\.(\d{1,5})$/.exec(v)?.slice(1).map(Number) ?? null;
/** Só avança: uma versão igual ou anterior nunca é oferecida. */
export function isNewer(candidate: string, current: string): boolean {
  const a = parts(candidate), b = parts(current);
  if (!a || !b) return false;
  const i = a.findIndex((n, j) => n !== b[j]);
  return i >= 0 && a[i] > b[i];
}

/** Lê a resposta do GitHub sem confiar em nada além do formato esperado. */
export function releaseFrom(json: unknown, current: string, kind: Kind, arch: string): Release | null {
  const r = json as { tag_name?: unknown; body?: unknown; draft?: unknown; prerelease?: unknown; assets?: unknown };
  if (typeof r?.tag_name !== 'string' || r.draft || r.prerelease || !Array.isArray(r.assets) || !isNewer(r.tag_name, current)) return null;
  const version = r.tag_name.replace(/^v/, ''), names = new RegExp(`^FlipCut-${version.replaceAll('.', '\\.')}-\\w+-(\\w+)\\.${kind}$`);
  const same = (a: string) => ({ x64: ['x64', 'x86_64', 'amd64'], arm64: ['arm64', 'aarch64'] })[arch]?.includes(a) ?? a === arch;
  for (const a of r.assets as { name?: unknown; browser_download_url?: unknown; size?: unknown; digest?: unknown }[]) {
    const match = typeof a.name === 'string' && names.exec(a.name), sha = typeof a.digest === 'string' && /^sha256:([0-9a-f]{64})$/.exec(a.digest);
    if (!match || !sha || !same(match[1]) || typeof a.size !== 'number' || !(a.size > 0 && a.size < MAX_SIZE)) continue;
    // O endereço é montado aqui: o que veio na resposta só serve para conferir.
    const url = `${DOWNLOADS}${r.tag_name}/${a.name as string}`;
    if (a.browser_download_url !== url) continue;
    return { version, notes: typeof r.body === 'string' ? r.body.slice(0, 4000) : '', name: a.name as string, url, size: a.size, sha256: sha[1] };
  }
  return null;
}

export interface Place { version: string; arch: string; platform: NodeJS.Platform; exe: string; appImage?: string; folder: string; quit(): void; openFile(path: string): void }
const kindOf = (p: Place): Kind => p.platform === 'win32' ? 'exe' : p.platform === 'darwin' ? 'dmg' : p.appImage ? 'AppImage' : 'deb';

export class Updater {
  status: Status = { state: 'idle' };
  private release: Release | null = null;
  private file = '';
  private busy: Promise<void> | null = null;

  constructor(private place: Place, private get: Fetch = fetch) {}

  /** Uma tarefa por vez; pedidos repetidos esperam a que já corre. */
  private once(task: () => Promise<void>) {
    return this.busy ??= task().catch((e: unknown) => { this.status = { ...this.status, state: 'error', error: e instanceof Error ? e.message : String(e) }; }).finally(() => { this.busy = null; });
  }

  check() {
    if (this.status.state === 'ready' || this.status.state === 'downloading') return Promise.resolve();
    return this.once(async () => {
      this.status = { state: 'checking' };
      const text = await readText(await request(FEED, HOSTS, this.get), MAX_FEED);
      this.release = releaseFrom(JSON.parse(text), this.place.version, kindOf(this.place), this.place.arch);
      this.status = this.release ? { state: 'available', version: this.release.version, notes: this.release.notes, size: this.release.size, manual: kindOf(this.place) === 'deb' } : { state: 'none' };
    });
  }

  download() {
    const { release } = this;
    if (!release || !['available', 'error'].includes(this.status.state)) return Promise.resolve();
    return this.once(async () => {
      this.status = { state: 'downloading', version: release.version, notes: release.notes, size: release.size, done: 0, manual: this.status.manual };
      await rm(this.place.folder, { recursive: true, force: true });
      await mkdir(this.place.folder, { recursive: true, mode: 0o700 });
      const file = join(this.place.folder, release.name);
      await download(await request(release.url, HOSTS, this.get), file, release.size, release.sha256, done => { this.status.done = done; });
      this.file = file;
      this.status = { ...this.status, state: 'ready' };
    });
  }

  /** Troca o programa e abre a versão nova. A página já salvou o projeto antes de pedir. */
  async install() {
    if (this.status.state !== 'ready' || !this.file) throw new Error('nenhuma atualização pronta');
    const { place, file } = this;
    // Entre baixar e instalar podem passar horas: outro programa pode ter trocado o arquivo nesse meio-tempo.
    if (!this.release || !await matches(file, this.release.sha256)) {
      await rm(file, { force: true });
      this.file = '';
      this.status = { ...this.status, state: 'error', error: 'o arquivo baixado não confere com o oficial' };
      throw new Error(this.status.error);
    }
    switch (kindOf(place)) {
      case 'exe': spawn(file, ['--updated', '/S', '--force-run'], { detached: true, stdio: 'ignore' }).unref(); place.quit(); break;
      case 'AppImage': {
        // Copia ao lado e troca de uma vez: se faltar energia no meio, o programa antigo continua inteiro.
        const next = `${place.appImage!}.novo`;
        await copyFile(file, next); await chmod(next, 0o755); await rename(next, place.appImage!);
        spawn(place.appImage!, [], { detached: true, stdio: 'ignore' }).unref(); place.quit(); break;
      }
      case 'dmg': {
        const script = join(place.folder, 'trocar.sh');
        await writeFile(script, MAC_SCRIPT, { mode: 0o700 });
        // …/FlipCut.app/Contents/MacOS/FlipCut → …/FlipCut.app
        spawn('/bin/bash', [script, String(process.pid), file, dirname(dirname(dirname(place.exe)))], { detached: true, stdio: 'ignore' }).unref(); place.quit(); break;
      }
      case 'deb': place.openFile(file); // o sistema pede a senha e instala
    }
  }
}

/** Espera o programa fechar, copia a versão nova ao lado e troca. Se algo falhar, a antiga volta. */
export const MAC_SCRIPT = `set -u
pid="$1"; image="$2"; app="$3"; mount="$(mktemp -d)"
for _ in $(seq 1 100); do kill -0 "$pid" 2>/dev/null || break; sleep 0.2; done
if hdiutil attach "$image" -nobrowse -readonly -quiet -mountpoint "$mount"; then
  rm -rf "$app.novo"
  if ditto "$mount/FlipCut.app" "$app.novo"; then
    rm -rf "$app.antigo"
    if mv "$app" "$app.antigo"; then mv "$app.novo" "$app" && rm -rf "$app.antigo" || mv "$app.antigo" "$app"; fi
  fi
  hdiutil detach "$mount" -quiet
fi
open "$app"
`;
