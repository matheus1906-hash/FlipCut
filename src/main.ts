import './style.css';
import {
  clipAt, findClip, flipClip, insertClip, makeClip, makeSide, newProject, projectDuration, removeClip,
  splitClip, type Media,
} from './model';
import { Store } from './store';
import { Library, loadProject, saveProject } from './library';
import { Renderer } from './renderer';
import { Player } from './player';
import { MEDIA_DRAG, Timeline } from './timeline';
import { renderInspector } from './inspector';
import { exportProject } from './export';
import { $, formatTime, h, toast } from './dom';

const store = new Store();
const lib = new Library();
const player = new Player(new Renderer($<HTMLCanvasElement>('#view')), lib, () => store.project);
let selected: string | null = null;

const timeline = new Timeline(store, {
  time: () => player.time,
  seek: t => player.seek(Math.round(t * store.project.fps) / store.project.fps),
  select,
  selected: () => selected,
});

function select(id: string | null) {
  if (id === selected) return;
  store.commit();
  selected = id;
  timeline.render();
  renderInspector(store, selected);
  updateButtons();
}

function updateButtons() {
  $<HTMLButtonElement>('#undo').disabled = !store.canUndo;
  $<HTMLButtonElement>('#redo').disabled = !store.canRedo;
  $<HTMLButtonElement>('#flip').disabled = !selected;
  const empty = projectDuration(store.project) === 0;
  for (const id of ['#export', '#split', '#play']) $<HTMLButtonElement>(id).disabled = empty;
}

function renderMedia() {
  const { media } = store.project;
  $('#media').replaceChildren(...media.length ? media.map(m => {
    const thumb = h('span', { className: 'thumb' }, m.thumb ? '' : 'Áudio');
    if (m.thumb) thumb.style.backgroundImage = `url(${m.thumb})`;
    return h('button', {
      className: 'item', draggable: true, title: `Adicionar ${m.name} à linha do tempo`,
      onclick: () => addMedia(m),
      ondragstart: (e: DragEvent) => e.dataTransfer?.setData(MEDIA_DRAG, m.id),
    }, thumb, h('span', { className: 'label' }, m.name));
  }) : [h('p', { className: 'hint' }, 'Arraste vídeos, fotos ou músicas para cá. Os arquivos ficam só no seu computador.')]);
}

let saving = 0;
store.onChange(live => {
  if (live) { player.refresh(); return; }
  const p = store.project;
  if (!findClip(p, selected)) selected = null;
  timeline.render();
  renderMedia();
  renderInspector(store, selected);
  $<HTMLInputElement>('#name').value = p.name;
  $<HTMLSelectElement>('#format').value = `${p.width}x${p.height}`;
  $<HTMLSelectElement>('#fps').value = String(p.fps);
  updateButtons();
  player.seek(player.time);
  clearTimeout(saving);
  saving = window.setTimeout(() => {
    saveProject(p).catch(() => toast('Não foi possível salvar o projeto neste navegador.'));
  }, 300);
});

player.onTick = () => {
  const { fps } = store.project;
  $('#clock').textContent = `${formatTime(player.time, fps)} / ${formatTime(projectDuration(store.project), fps)}`;
  $('#play').textContent = player.playing ? 'Pausar' : 'Reproduzir';
  timeline.tick(player.playing);
};

function addMedia(m: Media) {
  const clip = makeClip(makeSide(m));
  store.update(p => insertClip(p, m.kind === 'audio' ? 'audio' : 'main', clip, m.kind === 'audio' ? player.time : Infinity));
  select(clip.id);
}

async function importFiles(files: Iterable<File>) {
  for (const f of files) {
    try {
      const media = await lib.import(f);
      store.update(p => { p.media.push(media); });
    } catch (e) {
      console.error(e);
      toast(`Não foi possível abrir ${f.name}: ${e instanceof Error ? e.message : e}`);
    }
  }
}

function split() {
  const t = player.time;
  const { tracks } = store.project;
  const chosen = findClip(store.project, selected)?.clip;
  const target = (chosen && clipAt([chosen], t))
    ?? clipAt(tracks.main, t) ?? clipAt(tracks.overlay, t) ?? clipAt(tracks.audio, t);
  let right: string | null = null;
  if (target) store.update(p => { right = splitClip(p, target.id, t); });
  if (right) select(right); else toast('Coloque o cursor no meio de um clipe para cortar.');
}

const flip = () => { const id = selected; if (id) store.update(p => flipClip(p, id)); };
const remove = () => { const id = selected; if (id) store.update(p => removeClip(p, id)); };
const toggle = () => player.playing ? player.pause() : player.play();

$('#import').onclick = () => $('#file').click();
$<HTMLInputElement>('#file').onchange = e => {
  const input = e.target as HTMLInputElement;
  void importFiles([...input.files!]);
  input.value = '';
};
$('#title').onclick = () => {
  const clip = makeClip(makeSide(null, { text: 'Seu título' }));
  store.update(p => insertClip(p, 'overlay', clip, player.time));
  select(clip.id);
};
$('#split').onclick = split;
$('#flip').onclick = flip;
$('#play').onclick = toggle;
$('#undo').onclick = () => store.undo();
$('#redo').onclick = () => store.redo();
$<HTMLInputElement>('#name').onchange = e => {
  const name = (e.target as HTMLInputElement).value.trim();
  store.update(p => { p.name = name || p.name; });
};
$<HTMLSelectElement>('#format').onchange = e => {
  const [width, height] = (e.target as HTMLSelectElement).value.split('x').map(Number);
  store.update(p => { p.width = width; p.height = height; });
};
$<HTMLSelectElement>('#fps').onchange = e => store.update(p => { p.fps = +(e.target as HTMLSelectElement).value; });
$<HTMLInputElement>('#zoom').oninput = e => timeline.setZoom(4 * 100 ** (+(e.target as HTMLInputElement).value / 100) * 1.5);
$('#new').onclick = async () => {
  if (!confirm('Começar um projeto novo? O projeto atual e suas mídias serão apagados deste navegador.')) return;
  player.pause();
  store.replace(newProject());
  await lib.clear();
};

$('#export').onclick = async () => {
  player.pause();
  store.commit();
  const dialog = $<HTMLDialogElement>('#exporting');
  const ctl = new AbortController();
  $('#cancel').onclick = () => ctl.abort();
  dialog.oncancel = () => ctl.abort();
  const progress = (r: number) => {
    dialog.querySelector('progress')!.value = r;
    $('#percent').textContent = `${Math.floor(r * 100)}%`;
  };
  progress(0);
  dialog.showModal();
  try {
    const { blob, ext } = await exportProject(structuredClone(store.project), lib, progress, ctl.signal);
    const url = URL.createObjectURL(blob);
    h('a', { href: url, download: `${store.project.name.replace(/[\\/:*?"<>|]/g, '-')}.${ext}` }).click();
    setTimeout(() => URL.revokeObjectURL(url), 60_000);
    toast('Vídeo exportado.');
  } catch (e) {
    if (!ctl.signal.aborted) {
      console.error(e);
      toast(`A exportação falhou: ${e instanceof Error ? e.message : e}`);
    }
  } finally { dialog.close(); }
};

addEventListener('dragover', e => { if (e.dataTransfer?.types.includes('Files')) e.preventDefault(); });
addEventListener('drop', e => {
  if (!e.dataTransfer?.files.length) return;
  e.preventDefault();
  void importFiles([...e.dataTransfer.files]);
});

addEventListener('keydown', e => {
  const el = e.target as HTMLElement;
  if ($<HTMLDialogElement>('#exporting').open || el.matches('textarea, select, input:not([type=range]):not([type=checkbox])')) return;
  const key = e.key.toLowerCase();
  if (e.ctrlKey || e.metaKey) {
    if (key !== 'z' && key !== 'y') return;
    e.preventDefault();
    if (key === 'y' || e.shiftKey) store.redo(); else store.undo();
    return;
  }
  if (e.altKey || (el.matches('input[type=range]') && key.startsWith('arrow'))) return;
  const step = (n: number) => { player.pause(); player.seek(player.time + n / store.project.fps); };
  const actions: Record<string, () => void> = {
    ' ': toggle, s: split, f: flip, delete: remove, backspace: remove,
    arrowleft: () => step(e.shiftKey ? -10 : -1), arrowright: () => step(e.shiftKey ? 10 : 1),
    home: () => player.seek(0), end: () => player.seek(Infinity),
  };
  if (!actions[key]) return;
  e.preventDefault();
  actions[key]();
});
// O espaço reproduz mesmo com um botão em foco.
addEventListener('keyup', e => { if (e.key === ' ' && (e.target as HTMLElement).matches('button')) e.preventDefault(); });

try {
  const saved = await loadProject();
  if (saved) {
    const lost = await lib.restore(saved);
    if (lost.length) toast(`Mídias não encontradas: ${lost.join(', ')}`);
  }
  store.replace(saved ?? newProject());
} catch (e) {
  console.error(e);
  store.replace(newProject());
  toast('O navegador bloqueou o armazenamento. O projeto não será salvo.');
}
