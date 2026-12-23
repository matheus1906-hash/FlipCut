import { newProject, type Project } from './model';

type Listener = (live: boolean) => void;

/** Estado do projeto com desfazer/refazer. */
export class Store {
  project: Project;
  private past: Project[] = [];
  private future: Project[] = [];
  private gesture: Project | null = null;
  private listeners: Listener[] = [];

  constructor(project = newProject()) { this.project = project; }

  onChange(fn: Listener) { this.listeners.push(fn); }
  private emit(live = false) { for (const fn of this.listeners) fn(live); }

  get canUndo() { return this.past.length > 0; }
  get canRedo() { return this.future.length > 0; }

  update(fn: (p: Project) => void) {
    this.commit();
    const before = structuredClone(this.project);
    fn(this.project);
    this.push(before);
    this.emit();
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
    this.emit();
  }

  undo() { this.commit(); this.travel(this.past, this.future); }
  redo() { this.commit(); this.travel(this.future, this.past); }

  replace(p: Project) {
    this.project = p;
    this.past = []; this.future = []; this.gesture = null;
    this.emit();
  }

  private push(before: Project) {
    if (JSON.stringify(before) === JSON.stringify(this.project)) return;
    this.past.push(before);
    if (this.past.length > 100) this.past.shift();
    this.future = [];
  }

  private travel(from: Project[], to: Project[]) {
    const p = from.pop();
    if (!p) return;
    to.push(this.project);
    this.project = p;
    this.emit();
  }
}
