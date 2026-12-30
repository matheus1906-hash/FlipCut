// Resultados que a pessoa digitou ou trouxe num arquivo CSV. Só compara o que já aconteceu: não prevê nada.
import { InvalidProject } from './validate';

export const VERSIONS = ['', 'A', 'B'] as const;
export type Version = (typeof VERSIONS)[number];
export interface Result { id: string; name: string; /** Nome igual nos dois vídeos de um teste. */ test: string; version: Version; views: number; /** Porcentagem média assistida; nulo quando não informado. */ retention: number | null; comments: number | null; subscribers: number | null }

export const MOST_RESULTS = 2000, MOST_VIEWS = 1e11;
/** Abaixo disso, uma ou duas pessoas mudam o resultado. */
export const FEW_VIEWS = 500;
const LONGEST = 200;

export const makeResult = (over: Partial<Result> = {}): Result => ({ id: crypto.randomUUID(), name: '', test: '', version: '', views: 0, retention: null, comments: null, subscribers: null, ...over });

/** Aceita o que está guardado, sem confiar nele. */
export function readResults(v: unknown): Result[] {
  if (!Array.isArray(v)) return [];
  const count = (x: unknown) => typeof x === 'number' && Number.isFinite(x) ? Math.min(MOST_VIEWS, Math.max(-MOST_VIEWS, Math.round(x))) : null;
  return v.slice(0, MOST_RESULTS).flatMap(x => {
    if (!x || typeof x !== 'object') return [];
    const r = x as Record<string, unknown>, text = (t: unknown) => typeof t === 'string' ? t.slice(0, LONGEST) : '';
    return [makeResult({ name: text(r.name), test: text(r.test), version: VERSIONS.find(o => o === r.version) ?? '', views: Math.max(0, count(r.views) ?? 0), subscribers: count(r.subscribers), comments: count(r.comments) === null ? null : Math.max(0, count(r.comments)!),
      retention: typeof r.retention === 'number' && r.retention >= 0 && r.retention <= 1000 ? r.retention : null, ...(typeof r.id === 'string' && r.id && { id: r.id.slice(0, 64) }) })];
  });
}

/** Lê CSV com vírgula, ponto e vírgula ou tabulação, com aspas e quebras de linha dentro das células. */
export function parseTable(text: string): string[][] {
  const body = text.replace(/^\uFEFF/, ''), first = body.split(/\r?\n/, 1)[0], comma = [';', '\t', ','].reduce((best, c) => first.split(c).length > first.split(best).length ? c : best, ',');
  const rows: string[][] = [];
  let row: string[] = [], cell = '', quoted = false;
  const endCell = () => { row.push(cell.trim()); cell = ''; }, endRow = () => { endCell(); if (row.some(Boolean)) rows.push(row); row = []; };
  for (let i = 0; i < body.length; i++) {
    const c = body[i];
    if (quoted) { if (c !== '"') cell += c; else if (body[i + 1] === '"') { cell += c; i++; } else quoted = false; }
    else if (c === '"' && !cell.trim()) { quoted = true; cell = ''; }
    else if (c === comma) endCell();
    else if (c === '\n') endRow();
    else if (c !== '\r') cell += c;
  }
  endRow();
  return rows;
}

/** Contagem inteira: ponto, vírgula e espaço só separam milhares. */
export function readCount(s: string): number | null { const v = s.replace(/(?<=\d)[.,\s](?=\d{3}(?!\d))/g, '').replace(/[.,]0+$/, ''); return /^[+-]?\d+$/.test(v) ? Number(v) : null; }
/** Porcentagem: o último ponto ou vírgula separa as casas. */
export function readPercent(s: string): number | null { const v = s.replace(/[%\s]/g, '').replace(',', '.'); return /^\d+(\.\d+)?$/.test(v) ? Number(v) : null; }

const plain = (s: string) => s.normalize('NFD').replace(/\p{M}/gu, '').toLowerCase();
/** Nomes de coluna do YouTube Studio e das planilhas deste painel nos sete idiomas, já sem acento (em japonês, sem o sinal de sonoro). */
const COLUMNS: [keyof Omit<Result, 'id'>, RegExp][] = [
  ['name', /^(titulo|video title|title|nome|name|video|titre|titel|タイトル|标题)/], ['test', /^(teste|test|par|prueba|テスト|测试)( |$)/], ['version', /^(versao|version|lado|ハーション|版本)( |$)/],
  ['views', /^(visualizacoes|views|visualizaciones|vistas|vues|aufrufe|再生回数|观看次数)$/],
  ['retention', /^(porcentagem (media )?(visualizada|assistida)|porcentagem media|average percentage viewed|porcentaje (medio|promedio)|retencao|retention|retencion|zuschauerbindung|維持率|留存率)/],
  ['comments', /^(comentarios|comments|commentaires|kommentare|コメント|评论)/], ['subscribers', /^(inscritos|subscribers|suscriptores|abonnes|abonnenten|登録者|订阅者)( \(.*)?$/],
];

/** "Bella no parque - A" ou "(abertura B)" no fim do nome: o par e o lado. */
export function guessTest(name: string): { test: string; version: Version } {
  const m = /^(.*?)[\s_–—-]*\(?(?:(?:abertura|vers[aã]o|version|opening)\s+([ab])|(?<=[-–—_(]\s*)([AB]))\)?$/iu.exec(name.replace(/\.\w{2,4}$/, '').trim());
  const side = m?.[2]?.toUpperCase() ?? (m?.[3] && /[AB]/.test(m[3]) ? m[3] : '');
  return m?.[1] && (side === 'A' || side === 'B') ? { test: m[1].trim(), version: side } : { test: '', version: '' };
}

export function importResults(text: string): { rows: Result[]; skipped: number } {
  const [head, ...body] = parseTable(text), names = (head ?? []).map(plain), at = new Map(COLUMNS.map(([key, name]) => [key, names.findIndex(n => name.test(n))] as const));
  if (at.get('views') === -1 || at.get('name') === -1) throw new InvalidProject('colunas de título e visualizações');
  let skipped = 0;
  const rows = body.flatMap(line => {
    const cell = (key: keyof Omit<Result, 'id'>) => line[at.get(key)!] ?? '', name = cell('name').slice(0, LONGEST), views = readCount(cell('views'));
    if (!name && /^total/i.test(line[0])) return []; // o Studio põe a soma na primeira linha
    if (!name || views === null || views < 0) { skipped++; return []; }
    const guess = guessTest(name), side = cell('version').toUpperCase();
    return [makeResult({ name, views, test: cell('test').slice(0, LONGEST) || guess.test, version: side === 'A' || side === 'B' ? side : guess.version, retention: readPercent(cell('retention')), comments: readCount(cell('comments')), subscribers: readCount(cell('subscribers')) })];
  });
  return { rows: rows.slice(0, MOST_RESULTS), skipped: skipped + Math.max(0, rows.length - MOST_RESULTS) };
}

export function exportResults(rows: readonly Result[], head: readonly string[]): string {
  // Um texto que começa como fórmula seria executado pela planilha.
  const cell = (v: string | number | null) => { const s = typeof v === 'string' ? v.replace(/^(?=[=+\-@\t\r])/, "'") : String(v ?? ''); return /[",;\n\r]/.test(s) ? `"${s.replaceAll('"', '""')}"` : s; };
  return `\uFEFF${[head, ...rows.map(r => [r.name, r.test, r.version, r.views, r.retention, r.comments, r.subscribers])].map(l => l.map(cell).join(',')).join('\r\n')}\r\n`;
}

export const METRICS = { retention: 'Retenção', comments: 'Comentários por mil visualizações', subscribers: 'Inscritos por mil visualizações' } as const;
export type Metric = keyof typeof METRICS;
/** `few`: poucas visualizações. `close`: diferença que pode ser acaso. */
export type Verdict = 'A' | 'B' | 'close' | 'few';
export interface Compared { metric: Metric; a: number; b: number; verdict: Verdict }
export interface Test { name: string; a: Result; b: Result; metrics: Compared[] }

/** Junta os vídeos repetidos do mesmo lado, pesando a retenção pelas visualizações. */
function together(rows: Result[]): Result {
  const views = rows.reduce((n, r) => n + r.views, 0), sum = (key: 'comments' | 'subscribers') => rows.some(r => r[key] === null) ? null : rows.reduce((n, r) => n + r[key]!, 0);
  return { ...rows[0], views, comments: sum('comments'), subscribers: sum('subscribers'), retention: rows.some(r => r.retention === null) || !views ? null : rows.reduce((n, r) => n + r.retention! * r.views, 0) / views };
}

/** Diferença de retenção, em pontos, que vale apontar. Sem os dados de cada pessoa não dá para medir o acaso. */
const RETENTION_GAP = 5;
export function compareTests(rows: readonly Result[]): Test[] {
  const groups = new Map<string, Result[]>();
  for (const r of rows) if (r.test.trim() && r.version) { const key = plain(r.test.trim()); groups.set(key, [...groups.get(key) ?? [], r]); }
  return [...groups.values()].flatMap(all => {
    const [sideA, sideB] = (['A', 'B'] as const).map(v => all.filter(r => r.version === v));
    if (!sideA.length || !sideB.length) return [];
    const a = together(sideA), b = together(sideB), few = Math.min(a.views, b.views) < FEW_VIEWS, metrics: Compared[] = [];
    if (a.retention !== null && b.retention !== null) { const gap = a.retention - b.retention; metrics.push({ metric: 'retention', a: a.retention, b: b.retention, verdict: few ? 'few' : Math.abs(gap) < RETENTION_GAP ? 'close' : gap > 0 ? 'A' : 'B' }); }
    for (const metric of ['comments', 'subscribers'] as const) {
      const x = a[metric], y = b[metric];
      if (x === null || y === null || !a.views || !b.views) continue;
      // Compara duas taxas: só aponta um lado quando o acaso explicaria a diferença em menos de 5% das vezes.
      const all = Math.max(0, x + y) / (a.views + b.views), spread = Math.sqrt(all * Math.max(0, 1 - all) * (1 / a.views + 1 / b.views)), z = spread ? (x / a.views - y / b.views) / spread : 0;
      metrics.push({ metric, a: x / a.views * 1000, b: y / b.views * 1000, verdict: few || x + y < 10 ? 'few' : Math.abs(z) < 1.96 ? 'close' : z > 0 ? 'A' : 'B' });
    }
    return [{ name: a.test, a, b, metrics }];
  });
}
