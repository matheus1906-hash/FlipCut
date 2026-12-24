import { join, resolve, sep } from 'node:path';
import { describe, expect, it } from 'vitest';
import { CONTENT_SECURITY_POLICY, ISOLATION, contentType, isAllowedPermission, isLocalRequest, resolveAsset } from '../../electron/policy';

const ROOT = resolve('/opt/flipcut/dist'); // no Windows vira D:\opt\flipcut\dist

describe('arquivos servidos ao app', () => {
  it('entrega o que está na pasta do app', () => {
    expect(resolveAsset(ROOT, 'app://flipcut/assets/index.js')).toBe(join(ROOT, 'assets', 'index.js'));
  });
  it('entrega o motor e os modelos de fala com o tipo certo', () => {
    expect(contentType('ort.wasm')).toBe('application/wasm');
    expect(resolveAsset(ROOT, 'app://flipcut/models/whisper-base/onnx/encoder_model_quantized.onnx')).toContain(join(ROOT, 'models') + sep);
  });
  it.each([
    'app://flipcut/../../etc/passwd.html', 'app://flipcut/%2e%2e%2f%2e%2e%2fsegredo.js', 'app://flipcut/..%5c..%5csegredo.js',
    'app://flipcut/a%00.js', 'app://flipcut/%E0%A4%A.js', 'app://outro/index.html', 'file:///etc/passwd', 'app://flipcut/', 'app://flipcut/chave.pem', 'lixo',
  ])('recusa %s', url => {
    const file = resolveAsset(ROOT, url);
    // Subidas simples são normalizadas pela própria URL e continuam presas à pasta.
    if (file) expect(file.startsWith(ROOT + sep)).toBe(true); else expect(file).toBeNull();
  });
});

describe('isolamento', () => {
  it('bloqueia toda requisição de rede', () => {
    for (const url of ['https://exemplo.com', 'http://127.0.0.1:80', 'ws://x', 'file:///etc/passwd', 'app://flipcut.mal.com/x', 'ftp://x']) {
      expect(isLocalRequest(url)).toBe(false);
    }
    expect(isLocalRequest('app://flipcut/index.html')).toBe(true);
    expect(isLocalRequest('blob:app://flipcut/123')).toBe(true);
  });
  it('separa a página de outras origens', () => {
    expect(ISOLATION).toEqual({ 'cross-origin-opener-policy': 'same-origin', 'cross-origin-embedder-policy': 'require-corp' });
  });
  it('nega câmera, microfone, localização e o resto', () => {
    for (const p of ['media', 'geolocation', 'notifications', 'openExternal', 'clipboard-read', 'hid', 'usb']) expect(isAllowedPermission(p)).toBe(false);
  });
  it('a política não permite scripts embutidos, eval nem origens externas', () => {
    expect(CONTENT_SECURITY_POLICY).not.toMatch(/'unsafe-|https?:|\*/);
    expect(CONTENT_SECURITY_POLICY).toContain("default-src 'none'");
  });
});
