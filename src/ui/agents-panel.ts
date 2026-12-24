import { AGENTS, BY_AGENT, FULL_EDIT, carryOut, propose, type AgentId, type Proposal, type Said } from '../core/agents/team';
import type { Facts } from '../core/agents/facts';
import { understand, type Intent } from '../core/agents/intent';
import { activeSide, mediaById, projectDuration } from '../core/project';
import type { Store } from '../core/store';
import { analyze } from '../engine/analyze';
import type { Library } from '../engine/library';
import { tr } from '../i18n';
import { h, messageOf, toast } from './dom';
import { icon } from './icons';

/** Como cada tarefa aparece nos botões de "você quis dizer". */
export const TASKS: Record<Intent, string> = {
  silence: 'Cortar silêncios', shorten: 'Encurtar o vídeo', beat: 'Cortar na batida', scenes: 'Separar por cena', badshots: 'Tirar trechos ruins', colorfix: 'Corrigir a cor', cinema: 'Visual de cinema',
  warm: 'Visual quente', cold: 'Visual frio', mono: 'Preto e branco', vintage: 'Visual antigo', voice: 'Limpar a voz', level: 'Nivelar o volume', duck: 'Baixar a música na fala', captions: 'Legendas',
  transitions: 'Transições', motion: 'Zoom e movimento', title: 'Título de abertura', vertical: 'Formato vertical', review: 'Revisar o projeto',
};
interface Hooks { captions(): void; show(clip: string): void }
type State = { step: 'idle' } | { step: 'working'; text: string; ratio: number } | { step: 'plan'; plan: Proposal[]; chosen: Set<Proposal>; unsure: { text: string; options: Intent[] }[]; intents: Intent[]; seconds: number | null };

/** Conversa com os agentes: a pessoa pede, eles olham o material, mostram o plano e só mexem com o sim dela. */
export class AgentsPanel {
  readonly root = h('div', { className: 'agents' });
  private state: State = { step: 'idle' };
  private facts = new Map<string, Facts>();
  private request = '';
  private job: AbortController | null = null;

  constructor(private store: Store, private lib: Library, private hooks: Hooks) {}

  /** O plano foi feito para outro momento do projeto: descarta para não aplicar em cima de algo diferente. */
  projectChanged() { if (this.state.step === 'plan') { this.state = { step: 'idle' }; this.render(); } }

  render() {
    const box = h('textarea', { value: this.request, rows: 3, maxLength: 500, placeholder: tr('Ex.: tira os silêncios, deixa com cara de cinema e baixa a música quando eu falo'), 'aria-label': tr('Seu pedido') });
    box.oninput = () => { this.request = box.value; };
    box.onkeydown = e => { if (e.key === 'Enter' && !e.shiftKey) { e.preventDefault(); void this.ask(); } };
    const working = this.state.step === 'working', empty = !projectDuration(this.store.project);
    const team = (Object.keys(AGENTS) as AgentId[]).map(id => h('button', { className: 'agent', disabled: working || empty, 'data-agent': id, onclick: () => this.run(BY_AGENT[id], null) },
      h('strong', {}, tr(AGENTS[id].name)), h('span', {}, tr(AGENTS[id].does))));
    this.root.replaceChildren(
      h('h2', {}, tr('O que você quer fazer com este vídeo?')), box,
      h('div', { className: 'node-tools' }, h('button', { className: 'primary', disabled: working || empty, onclick: () => this.ask() }, tr('Montar plano')),
        h('button', { disabled: working || empty, 'data-agent': 'director', onclick: () => this.run(FULL_EDIT, null) }, icon('sparkle'), tr('Editar tudo por mim'))),
      ...(empty ? [h('p', { className: 'hint' }, tr('Ponha pelo menos um clipe na linha do tempo para os agentes trabalharem.'))] : []),
      ...this.body(), h('h2', {}, tr('Ou chame um especialista')), h('div', { className: 'team' }, ...team),
      h('p', { className: 'hint' }, tr('Os agentes rodam no seu computador, sem internet. Eles medem imagem e som e seguem regras de edição: não são uma IA de conversa, e podem entender errado. Você revisa antes.')));
  }

  private body(): Node[] {
    const { state } = this;
    if (state.step === 'idle') return [];
    if (state.step === 'working') return [h('div', { className: 'converting' }, h('span', {}, state.text), h('progress', { value: state.ratio, max: 1 }), h('button', { onclick: () => this.job?.abort() }, tr('Parar')))];
    const { plan, chosen, unsure } = state;
    const doubts = unsure.map(u => h('div', { className: 'doubt' }, h('span', {}, tr('Não entendi bem “{text}”. Era isto?', { text: u.text })),
      h('div', { className: 'chips' }, ...u.options.map(o => h('button', { onclick: () => this.run([...new Set([...state.intents, o])], state.seconds, state.unsure.filter(x => x !== u)) }, tr(TASKS[o]))))));
    if (!plan.length) return [...doubts, ...(doubts.length ? [] : [h('p', { className: 'empty' }, tr('Olhei tudo e não achei nada para mudar nesse pedido.'))])];
    const apply = h('button', { className: 'primary', disabled: !chosen.size, onclick: () => this.carryOut(plan.filter(x => chosen.has(x))) }, tr('Aplicar o que está marcado'));
    return [...doubts, h('h2', {}, tr('Plano')), h('div', { className: 'plan' }, ...plan.map(x => this.row(x, chosen, () => { apply.disabled = !chosen.size; }))),
      h('div', { className: 'buttons' }, h('button', { onclick: () => { this.state = { step: 'idle' }; this.render(); } }, tr('Descartar')), apply)];
  }

  private row(x: Proposal, chosen: Set<Proposal>, changed: () => void) {
    const text = ({ text, values }: Said) => tr(text, values);
    const can = !!(x.apply ?? x.open), tick = h('input', { type: 'checkbox', checked: chosen.has(x), disabled: !can });
    tick.onchange = () => { if (tick.checked) chosen.add(x); else chosen.delete(x); changed(); };
    return h('div', { className: 'proposal' }, h('label', {}, ...(can ? [tick] : [h('i', { className: 'notice' }, '!')]), h('span', {}, h('small', {}, tr(AGENTS[x.agent].name)), h('strong', {}, text(x.title)), h('span', {}, text(x.why)))),
      ...(x.clip ? [h('button', { onclick: () => this.hooks.show(x.clip!) }, tr('Mostrar'))] : []));
  }

  private async ask() {
    const text = this.request.trim();
    if (!text) return;
    const { intents, unsure, seconds } = understand(text);
    if (!intents.length && !unsure.length) { toast(tr('Não entendi o pedido. Fale do vídeo: cortes, cor, som, legendas, transições…')); return; }
    await this.run(intents, seconds, unsure);
  }

  private async run(intents: readonly Intent[], seconds: number | null, unsure: { text: string; options: Intent[] }[] = []) {
    this.store.commit();
    this.job?.abort();
    const job = this.job = new AbortController();
    try {
      await this.look(job.signal);
      const plan = propose(intents, { project: this.store.project, factsOf: id => this.facts.get(id), levelsOf: id => this.lib.levels.get(id), seconds, title: tr(this.store.project.name) });
      this.state = { step: 'plan', plan, chosen: new Set(plan.filter(x => x.apply ?? x.open)), unsure, intents: [...intents], seconds };
    } catch (e) {
      this.state = { step: 'idle' };
      if (!job.signal.aborted) { console.error(e); toast(messageOf(e)); }
    }
    if (this.job === job) { this.job = null; this.render(); }
  }

  /** Mede só o que está na linha do tempo e ainda não foi medido. */
  private async look(signal: AbortSignal) {
    const { project } = this.store;
    const used = new Set(project.tracks.filter(t => t.kind !== 'audio').flatMap(t => t.clips).map(c => activeSide(c).mediaId)), todo = [...used].filter(id => id && !this.facts.has(id) && this.lib.files.has(id)) as string[];
    for (const [i, id] of todo.entries()) {
      const media = mediaById(project, id)!, progress = (k: number) => { this.state = { step: 'working', text: tr('Olhando {name}…', { name: media.name }), ratio: (i + k) / todo.length }; this.render(); };
      progress(0);
      this.facts.set(id, await analyze(media, this.lib.files.get(id)!, this.lib.images.get(id), progress, signal));
    }
  }

  private carryOut(plan: Proposal[]) {
    this.state = { step: 'idle' };
    this.request = '';
    this.store.update(p => carryOut(p, plan)); // tudo num passo só: um Desfazer volta ao que era
    this.render();
    toast(tr('Pronto: {count} mudanças. Desfazer volta tudo de uma vez.', { count: plan.length }));
    if (plan.some(x => x.open === 'captions')) this.hooks.captions();
  }
}
