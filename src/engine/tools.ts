// Plugins de edição instalados e a execução deles, cada vez num Worker novo que é descartado no fim.
import { ToolError, applyResult, parseTool, viewFor, type Outcome, type Tool, type Value } from '../core/tools';
import type { Project } from '../core/types';
import { MOST_TIME, type Ran } from './sandbox';
import * as storage from './storage';

const KEY = 'tools';
let tools: Tool[] = [];
export const installedTools = (): readonly Tool[] => tools;
const save = async (texts: string[]) => { await storage.put('state', KEY, texts); };
let texts = new Map<string, string>();

export async function loadTools() {
  const saved = await storage.get<unknown>('state', KEY).catch(() => []);
  texts = new Map(); tools = [];
  for (const text of Array.isArray(saved) ? saved : []) try { const t = parseTool(String(text)); texts.set(t.id, text); tools.push(t); } catch (e) { console.error('Plugin de edição', e); }
}
/** Só depois de a pessoa aceitar as permissões. */
export async function installTool(text: string): Promise<Tool> {
  const tool = parseTool(text);
  texts.set(tool.id, text); tools = [...tools.filter(t => t.id !== tool.id), tool];
  await save([...texts.values()]);
  return tool;
}
export async function removeTool(id: string) { texts.delete(id); tools = tools.filter(t => t.id !== id); await save([...texts.values()]); }

export interface Plan extends Outcome { notes: string[] }
/** Roda o plugin numa cópia e devolve o plano. O projeto aberto não muda aqui. */
export async function planWith(tool: Tool, p: Project, options: Record<string, Value>, signal: AbortSignal): Promise<Plan> {
  signal.throwIfAborted();
  const worker = new Worker(new URL('./tool-worker.ts', import.meta.url), { type: 'module' });
  try {
    const ran = await new Promise<Ran>((resolve, reject) => {
      const late = setTimeout(() => reject(new ToolError('demorou demais')), MOST_TIME * 3);
      signal.addEventListener('abort', () => { clearTimeout(late); reject(signal.reason as Error); }, { once: true });
      worker.onmessage = ({ data }: MessageEvent<{ ok?: Ran; error?: string }>) => { clearTimeout(late); if (data.ok) resolve(data.ok); else reject(new ToolError(data.error ?? 'não abriu')); };
      worker.onerror = () => { clearTimeout(late); reject(new ToolError('não abriu')); };
      worker.postMessage({ code: tool.code, input: JSON.stringify([viewFor(p, tool.permissions), options]) });
    });
    return { ...applyResult(p, tool.permissions, JSON.parse(ran.result)), notes: ran.notes };
  } finally { worker.terminate(); }
}
