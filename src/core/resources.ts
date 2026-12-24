// Quanto do computador o FlipCut usa. A pessoa escolhe; uma parte sempre fica para o sistema.
export const USAGES = ['light', 'balanced', 'max'] as const;
export type Usage = (typeof USAGES)[number];

export interface Machine { cores: number; memoryGB: number }
export interface Budget {
  /** Núcleos que ficam livres para o sistema e outros programas. */
  reservedCores: number;
  usableCores: number;
  /** Memória que a exportação e os caches podem ocupar. */
  memoryGB: number;
  /** Exportações parciais simultâneas, antes do limite de memória de cada tamanho. */
  exportWorkers: number;
  /** Maior resolução do preview, em relação ao projeto. */
  previewScale: number;
  /** Cor em 16 bits por canal no preview; a exportação sempre usa, se a placa permitir. */
  deepColor: boolean;
  /** Cria cópias leves de vídeos pesados em segundo plano. */
  proxies: boolean;
}

const SHARE: Record<Usage, { cores: number; memory: number; coresPerWorker: number }> = {
  light: { cores: 0.35, memory: 0.2, coresPerWorker: 4 },
  balanced: { cores: 0.65, memory: 0.35, coresPerWorker: 3 },
  max: { cores: 0.88, memory: 0.6, coresPerWorker: 2 },
};
const MAX_WORKERS = 8;
/** Sempre sobra isto para o sistema, mesmo no modo máximo. */
const MIN_FREE_MEMORY_GB = 2;

export function budgetFor({ cores, memoryGB }: Machine, usage: Usage): Budget {
  const share = SHARE[usage];
  const usableCores = Math.max(1, Math.min(cores - 1, Math.floor(cores * share.cores)));
  const memory = Math.max(0.5, Math.min(memoryGB * share.memory, memoryGB - MIN_FREE_MEMORY_GB));
  return {
    usableCores, reservedCores: Math.max(0, cores - usableCores), memoryGB: memory,
    exportWorkers: Math.max(1, Math.min(MAX_WORKERS, Math.floor(usableCores / share.coresPerWorker))),
    previewScale: usage === 'light' ? 0.5 : 1, deepColor: usage !== 'light', proxies: cores >= 4,
  };
}

/** Memória aproximada de um processo de exportação: texturas de trabalho, quadros na fila e o gravador. */
const workerMemoryGB = (width: number, height: number) => 0.25 + width * height * 4 * 24 / 2 ** 30;

export const workersFor = (b: Budget, width: number, height: number) =>
  Math.max(1, Math.min(b.exportWorkers, Math.floor(b.memoryGB / workerMemoryGB(width, height))));

/** Ajusta a nitidez do preview conforme a máquina dá conta: cai rápido quando falta fôlego e sobe devagar. */
export class QualityGovernor {
  private static readonly STEPS = [0.25, 0.35, 0.5, 0.75, 1];
  private index: number;
  private slow = 0;
  private fast = 0;

  constructor(private limit: number) { this.index = this.top(); }

  get scale() { return QualityGovernor.STEPS[this.index]; }

  setLimit(limit: number) { this.limit = limit; this.index = this.top(); }

  /** `cost`: tempo gasto no quadro; `budget`: tempo disponível para ele. Devolve true se a nitidez mudou. */
  report(cost: number, budget: number): boolean {
    const load = cost / budget;
    this.slow = load > 1.15 ? this.slow + 1 : Math.max(0, this.slow - 0.5);
    this.fast = load < 0.45 ? this.fast + 1 : 0;
    if (this.slow >= 6 && this.index > 0) return this.move(-1);
    if (this.fast >= 120 && this.index < this.top()) return this.move(1);
    return false;
  }

  private top() { return QualityGovernor.STEPS.findLastIndex(s => s <= this.limit); }
  private move(step: number) { this.index += step; this.slow = this.fast = 0; return true; }
}

/** Num arraste, se os quadros demoram, a imagem fica em meia resolução até a pessoa soltar. */
export class DraftGovernor {
  private last = 0;
  private slow = 0;
  get scale() { return this.slow >= 3 ? 0.5 : 1; }
  report(live: boolean, now: number) {
    const gap = now - this.last;
    this.last = now;
    if (!live) this.slow = 0;
    // Uma pausa longa é a mão parada, não lentidão.
    else if (gap > 28 && gap < 400) this.slow++;
  }
}
