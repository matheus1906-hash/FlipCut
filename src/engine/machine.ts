import { USAGES, budgetFor, type Budget, type Machine, type Usage } from '../core/resources';
import * as storage from './storage';

export interface Settings {
  /** Versão das preferências: ao mudar os padrões, as antigas não os seguram. */
  version: number;
  usage: Usage;
  /** 'auto' ajusta a nitidez conforme a máquina dá conta. */
  preview: 'auto' | number;
  /** Quando criar cópias leves para editar. */
  proxies: 'auto' | 'manual';
  proxySize: 360 | 540 | 720 | 1080;
  /** Editar com as cópias leves; a exportação usa sempre os originais. */
  useProxies: boolean;
  /** Deixar quadros pesados prontos na memória enquanto o app está parado. */
  cache: boolean;
}
export const DEFAULTS: Settings = { version: 2, usage: 'max', preview: 'auto', proxies: 'auto', proxySize: 720, useProxies: true, cache: true };

export interface MachineInfo extends Machine { gpu: string }

/** Núcleos e placa vêm do navegador; a memória total, do app de computador, no endereço da página. */
export function detectMachine(): MachineInfo {
  const told = Number(new URLSearchParams(location.search).get('memory'));
  const guessed = (navigator as { deviceMemory?: number }).deviceMemory ?? 8;
  return { cores: navigator.hardwareConcurrency || 4, memoryGB: told > 0 && told < 4096 ? told : guessed, gpu: gpuName() };
}

function gpuName(): string {
  const gl = new OffscreenCanvas(1, 1).getContext('webgl2');
  const info = gl?.getExtension('WEBGL_debug_renderer_info');
  const full = info ? String(gl!.getParameter(info.UNMASKED_RENDERER_WEBGL)) : '';
  gl?.getExtension('WEBGL_lose_context')?.loseContext();
  // "ANGLE (NVIDIA, NVIDIA GeForce RTX 4070 Direct3D11 vs_5_0 ps_5_0, D3D11)" → "NVIDIA GeForce RTX 4070"
  return (/^ANGLE \([^,]+, (.+?)(?: Direct3D| \(|,|\))/.exec(full)?.[1] ?? full).slice(0, 60);
}

/** Preferências de desempenho, guardadas neste computador. */
export class Tuning {
  readonly machine = detectMachine();
  settings: Settings = { ...DEFAULTS };
  private listeners: (() => void)[] = [];

  get budget(): Budget { return budgetFor(this.machine, this.settings.usage); }
  onChange(fn: () => void) { this.listeners.push(fn); }

  async load() {
    const saved = await storage.get<Partial<Settings>>('state', 'settings');
    if (saved && USAGES.includes(saved.usage as Usage)) this.settings = { ...DEFAULTS, ...saved, ...(saved.version === DEFAULTS.version ? {} : { usage: DEFAULTS.usage, version: DEFAULTS.version }) };
    this.notify();
  }

  async set(change: Partial<Settings>) {
    Object.assign(this.settings, change);
    this.notify();
    await storage.put('state', 'settings', this.settings);
  }

  private notify() { for (const fn of this.listeners) fn(); }
}
