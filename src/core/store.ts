import { newProject } from './project';
import type { Project } from './types';

type Listener = (live: boolean) => void;
const LIMIT = 100;

/**
 * Estado do projeto com desfazer e refazer.
 * O histórico guarda texto, não objetos: ocupa menos memória e cada edição copia o projeto uma vez só.
 */
export class Store {
  private past: string[] = [];
  private future: string[] = [];
  private listeners: Listener[] = [];
  private editing = false;
  private saved: string;

  constructor(public project: Project = newProject()) { this.saved = JSON.stringify(project); }

  /** Devolve a função que para de avisar. */
  onChange(fn: Listener) { this.listeners.push(fn); return () => { this.listeners = this.listeners.filter(x => x !== fn); }; }
  get canUndo() { return this.past.length > 0; }
  get canRedo() { return this.future.length > 0; }

  update<T>(fn: (p: Project) => T): T {
    this.commit();
    let result: T;
    // Uma edição que falha no meio não pode deixar o projeto pela metade.
    try { result = fn(this.project); } catch (e) { this.project = JSON.parse(this.saved); throw e; }
    this.push();
    this.emit(false);
    return result;
  }

  /** Mudança contínua (arrastar um controle): vira um único passo no histórico. */
  live(fn: (p: Project) => void) {
    this.editing = true;
    fn(this.project);
    this.emit(true);
  }

  commit() {
    if (!this.editing) return;
    this.editing = false;
    this.push();
    this.emit(false);
  }

  undo() { this.travel(this.past, this.future); }
  redo() { this.travel(this.future, this.past); }

  replace(p: Project) {
    this.project = p;
    this.saved = JSON.stringify(p);
    this.past = []; this.future = []; this.editing = false;
    this.emit(false);
  }

  private emit(live: boolean) { for (const fn of this.listeners) fn(live); }

  private push() {
    const now = JSON.stringify(this.project);
    if (now === this.saved) return;
    this.past.push(this.saved);
    this.saved = now;
    if (this.past.length > LIMIT) this.past.shift();
    this.future.length = 0; // mesma lista: undo() já pode ter uma referência a ela
  }

  private travel(from: string[], to: string[]) {
    this.commit();
    const text = from.pop();
    if (text === undefined) return;
    to.push(this.saved);
    this.saved = text;
    this.project = JSON.parse(text);
    this.emit(false);
  }
}
