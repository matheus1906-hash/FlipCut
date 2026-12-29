import { isWrongVersion, textFor } from '../../electron/translated';
import { createHash } from 'node:crypto';
import { existsSync, mkdtempSync, readFileSync, readdirSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { describe, expect, it, vi } from 'vitest';
import { Clouds } from '../../electron/clouds';
import { isAllowedAddress, request, type Fetch } from '../../electron/net';
import { serve, type Services } from '../../electron/services';
import { Updater, isNewer, releaseFrom, type Place } from '../../electron/update';

const body = Buffer.from('programa novo'), sha = createHash('sha256').update(body).digest('hex'), name = 'FlipCut-9.0.0-win-x64.exe';
const url = `https://github.com/matheus1906-hash/FlipCut/releases/download/v9.0.0/${name}`;
const release = (over: object = {}, asset: object = {}) => ({ tag_name: 'v9.0.0', body: 'Novidades', draft: false, prerelease: false, assets: [{ name, browser_download_url: url, size: body.length, digest: `sha256:${sha}`, ...asset }], ...over });
const place = (over: Partial<Place> = {}): Place => ({ version: '0.6.0', arch: 'x64', platform: 'win32', exe: 'C:\\FlipCut.exe', folder: join(mkdtempSync(join(tmpdir(), 'atualiza-')), 'nova'), quit: vi.fn(), openFile: vi.fn(), ...over });
const server = (feed: unknown, file: Buffer = body): Fetch => (async (address: string) => address.startsWith('https://api.github.com/') ? new Response(JSON.stringify(feed)) : new Response(new Uint8Array(file))) as Fetch;

describe('saída para a internet', () => {
  it('só aceita https nos servidores da lista', () => {
    const hosts = ['github.com'];
    expect(isAllowedAddress('https://github.com/a', hosts)).toBe(true);
    for (const bad of ['http://github.com/a', 'https://github.com.mau.com/', 'https://mau.com/github.com', 'https://github.com@mau.com/', 'https://x:y@github.com/', 'https://github.com:8443/', 'file:///etc/passwd', 'nada']) expect(isAllowedAddress(bad, hosts), bad).toBe(false);
  });
  it('recusa redirecionamento para fora da lista', async () => {
    const get = vi.fn(async () => new Response(null, { status: 302, headers: { location: 'https://mau.com/x' } }));
    await expect(request('https://github.com/a', ['github.com'], get as unknown as Fetch)).rejects.toThrow('endereço não permitido');
    expect(get).toHaveBeenCalledTimes(1);
  });
});

describe('atualização', () => {
  it('só avança de versão', () => {
    expect([isNewer('0.6.1', '0.6.0'), isNewer('v0.10.0', '0.9.9'), isNewer('1.0.0', '0.99.99')]).toEqual([true, true, true]);
    for (const v of ['0.6.0', '0.5.9', '0.6', '1.0.0-beta', 'latest', '']) expect(isNewer(v, '0.6.0'), v).toBe(false);
  });
  it('ignora publicações incompletas, trocadas ou sem código de conferência', () => {
    expect(releaseFrom(release(), '0.6.0', 'exe', 'x64')?.version).toBe('9.0.0');
    const bad = [release({ draft: true }), release({ prerelease: true }), release({ tag_name: 'v0.6.0' }), release({ assets: 'x' }), release({}, { digest: null }), release({}, { digest: 'sha256:abc' }), release({}, { size: 9e12 }), release({}, { name: '../../mau.exe' }),
      release({}, { browser_download_url: 'https://github.com/outro/FlipCut/releases/download/v9.0.0/x.exe' }), null, 'texto', {}];
    for (const r of bad) expect(releaseFrom(r, '0.6.0', 'exe', 'x64'), JSON.stringify(r)).toBeNull();
    expect(releaseFrom(release(), '0.6.0', 'exe', 'arm64')).toBeNull();
    expect(releaseFrom(release(), '0.6.0', 'dmg', 'x64')).toBeNull();
  });
  it('baixa, confere e só então fica pronta', async () => {
    const p = place(), u = new Updater(p, server(release()));
    await u.check(); expect(u.status).toMatchObject({ state: 'available', version: '9.0.0' });
    await u.download(); expect(u.status.state).toBe('ready');
    expect(readFileSync(join(p.folder, name))).toEqual(body);
  });
  it('apaga o arquivo e não instala se o conteúdo foi trocado', async () => {
    const p = place(), u = new Updater(p, server(release(), Buffer.from('programa mau!')));
    await u.check(); await u.download();
    expect(u.status).toMatchObject({ state: 'error', error: 'o arquivo baixado não confere com o oficial' });
    expect(readdirSync(p.folder)).toEqual([]);
    await expect(u.install()).rejects.toThrow('nenhuma atualização pronta');
    expect(p.quit).not.toHaveBeenCalled();
  });
  it('confere de novo na hora de instalar: arquivo trocado no disco não é aberto', async () => {
    const p = place(), u = new Updater(p, server(release()));
    await u.check(); await u.download();
    writeFileSync(join(p.folder, name), 'trocado por outro programa');
    await expect(u.install()).rejects.toThrow('não confere com o oficial');
    expect(p.quit).not.toHaveBeenCalled();
    expect(readdirSync(p.folder)).toEqual([]);
    await u.download(); expect(u.status.state).toBe('ready'); // dá para tentar de novo
  });
  it.skipIf(process.platform === 'win32')('troca o AppImage de uma vez e reinicia', async () => {
    const dir = mkdtempSync(join(tmpdir(), 'app-')), appImage = join(dir, 'FlipCut.AppImage'), script = Buffer.from(`#!/bin/sh\necho ok > "${join(dir, 'abriu')}"\n`), linux = 'FlipCut-9.0.0-linux-x86_64.AppImage';
    writeFileSync(appImage, 'velho');
    const feed = release({}, { name: linux, browser_download_url: url.replace(name, linux), size: script.length, digest: `sha256:${createHash('sha256').update(script).digest('hex')}` });
    const p = place({ platform: 'linux', appImage }), u = new Updater(p, server(feed, script));
    await u.check(); await u.download(); await u.install();
    expect(readFileSync(appImage)).toEqual(script);
    expect(p.quit).toHaveBeenCalledOnce();
    await vi.waitFor(() => expect(existsSync(join(dir, 'abriu'))).toBe(true));
    expect(existsSync(`${appImage}.novo`)).toBe(false);
  });
  it('fica como estava quando não há internet', async () => {
    const u = new Updater(place(), (async () => { throw new TypeError('fetch failed'); }) as Fetch);
    await u.check(); expect(u.status.state).toBe('error');
  });
});

describe('pedidos da página', () => {
  const services = (over: Partial<Services> = {}): Services => ({ updater: new Updater(place(), server(release())), songPath: async id => id === 7 ? 'music/a b/c#d.mp3' : id === 9 ? 'incompetech:A & B.mp3' : null,
    clouds: new Clouds({ platform: 'linux', home: tmpdir(), env: {}, choose: async () => [], browse: vi.fn() }), ...over });
  const ask = (route: string, method = 'GET', s = services()) => serve(new Request(`app://flipcut/servicos/${route}`, { method }), s);

  it('deixa passar os arquivos do app e recusa o que não conhece', async () => {
    expect(await serve(new Request('app://flipcut/index.html'), services())).toBeNull();
    for (const [route, method] of [['x', 'GET'], ['atualizacao/instalar', 'GET'], ['musica/../../etc', 'GET'], ['musica/7?u=https://mau.com', 'GET'], ['nuvens/arquivo/..%2fsegredo', 'GET'], ['nuvens/mau/escolher', 'POST']]) expect((await ask(route, method))?.ok ?? false, route).toBe(false);
  });
  it('busca só músicas da lista, sempre no acervo', async () => {
    const get = vi.fn(async (_address: string) => new Response('mp3', { headers: { 'content-type': 'audio/mpeg' } }));
    expect((await ask('musica/8', 'GET', services({ get: get as unknown as Fetch })))!.status).toBe(404);
    expect(get).not.toHaveBeenCalled();
    expect(await (await ask('musica/7', 'GET', services({ get: get as unknown as Fetch })))!.text()).toBe('mp3');
    expect(get.mock.calls[0][0]).toBe('https://files.freemusicarchive.org/storage-freemusicarchive-org/music/a%20b/c%23d.mp3');
  });
  it('cada fonte tem o seu endereço e só o tipo de arquivo que ela manda', async () => {
    const get = vi.fn(async (_address: string) => new Response('mp3', { headers: { 'content-type': 'application/octet-stream' } })), s = () => services({ get: get as unknown as Fetch });
    const song = await ask('musica/9', 'GET', s());
    expect(song!.headers.get('content-type')).toBe('audio/mpeg');
    expect(get.mock.calls[0][0]).toBe('https://incompetech.com/music/royalty-free/mp3-royaltyfree/A%20%26%20B.mp3');
    expect((await ask('musica/7', 'GET', s()))!.status).toBe(502);
  });
  it('não entrega como música o que não é música', async () => {
    const get = (async () => new Response('<html>', { headers: { 'content-type': 'text/html' } })) as Fetch;
    expect((await ask('musica/7', 'GET', services({ get })))!.status).toBe(502);
  });
  it('da nuvem, só sai o arquivo escolhido na janela do sistema, e uma vez', async () => {
    const home = mkdtempSync(join(tmpdir(), 'casa-')), file = join(home, 'video.mp4'), browse = vi.fn();
    writeFileSync(file, 'conteúdo');
    const s = services({ clouds: new Clouds({ platform: 'linux', home, env: {}, choose: async () => [file, home], browse }) });
    const picked = await (await ask('nuvens/gdrive/escolher', 'POST', s))!.json() as { token: string; name: string }[];
    expect(picked).toHaveLength(1);
    expect(JSON.stringify(picked)).not.toContain(home);
    expect(await (await ask(`nuvens/arquivo/${picked[0].token}`, 'GET', s))!.text()).toBe('conteúdo');
    expect((await ask(`nuvens/arquivo/${picked[0].token}`, 'GET', s))!.status).toBe(404);
    await ask('nuvens/mega/abrir-site', 'POST', s);
    expect(browse).toHaveBeenCalledWith('https://mega.nz/');
  });
});

describe('versão errada para o Mac', () => {
  it('avisa só no Mac com chip Apple rodando a versão Intel', () => {
    expect(isWrongVersion('darwin', true)).toBe(true);
    expect(isWrongVersion('darwin', false)).toBe(false);
    expect(isWrongVersion('win32', true)).toBe(false); // no Windows ARM não há outra versão para baixar
  });
  it('fala o idioma do sistema, ou inglês', () => {
    expect(textFor('pt-BR')[0]).toContain('Esta é a versão');
    expect(textFor('sv-SE')).toBe(textFor('en-US'));
    for (const id of ['pt', 'en', 'es', 'fr', 'de', 'ja', 'zh']) expect(textFor(id)[1]).toContain('mac-arm64.dmg');
  });
});
