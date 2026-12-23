import { newProject } from './project';
import type { Project } from './types';

type Listener = (live: boolean) => void;
const LIMIT = 100;

/** Estado do projeto com desfazer e refazer. */
export class Store {
  private past: Project[] = [];
  private future: Project[] = [];
  private gesture: Project | null = null;
  private listeners: Listener[] = [];

  constructor(public project: Project = newProject()) {}

  onChange(fn: Listener) { this.listeners.push(fn); }
  get canUndo() { return this.past.length > 0; }
  get canRedo() { return this.future.length > 0; }

  update<T>(fn: (p: Project) => T): T {
    this.commit();
    const before = structuredClone(this.project);
    const result = fn(this.project);
    this.push(before);
    this.emit(false);
    return result;
  }

  /** Mudança contínua (arrastar um controle): vira um único passo no histórico. */
  live(fn: (p: Project) => void) {
    this.gesture ??= structuredClone(this.project);
    fn(this.project);
    this.emit(true);
  }

  commit() {
    if (!this.gesture) return;
    const before = this.gesture;
    this.gesture = null;
    this.push(before);
    this.emit(false);
  }

  undo() { this.travel(this.past, this.future); }
  redo() { this.travel(this.future, this.past); }

  replace(p: Project) {
    this.project = p;
    this.past = []; this.future = []; this.gesture = null;
    this.emit(false);
  }

  private emit(live: boolean) { for (const fn of this.listeners) fn(live); }

  private push(before: Project) {
    if (JSON.stringify(before) === JSON.stringify(this.project)) return;
    this.past.push(before);
    if (this.past.length > LIMIT) this.past.shift();
    this.future.length = 0; // mesma lista: undo() já pode ter uma referência a ela
  }

  private travel(from: Project[], to: Project[]) {
    this.commit();
    const p = from.pop();
    if (!p) return;
    to.push(this.project);
    this.project = p;
    this.emit(false);
  }
}
