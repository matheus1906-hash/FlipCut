// Cena 3D de um clipe: só dados. O desenho fica em engine/stage3d.ts.
import { keyedAt } from './animate';
import { cube, type Mesh, type V3 } from './mesh';
import { isMoving, type Modifier } from './modifiers';
import type { Rule } from './rules';
import type { Keyframe } from './types';

export const SOLIDS = {
  text: 'Texto com volume', box: 'Caixa', round: 'Caixa arredondada', sphere: 'Esfera', cylinder: 'Cilindro', cone: 'Cone', torus: 'Rosca', knot: 'Nó', gem: 'Pedra', capsule: 'Cápsula',
  star: 'Estrela', heart: 'Coração', arrow: 'Seta', coin: 'Moeda', spring: 'Mola', ribbon: 'Fita', screen: 'Tela', card: 'Cartão', phone: 'Celular', laptop: 'Notebook', tv: 'Televisão', frame: 'Quadro',
  mesh: 'Malha editável', plane: 'Plano', path: 'Caminho', lamp: 'Luz', empty: 'Ponto de apoio',
  terrain: 'Montanhas', ocean: 'Oceano', grid: 'Grade de luz', tunnel: 'Túnel', dust: 'Partículas', podium: 'Pódio', building: 'Prédio', model: 'Modelo importado',
  fire: 'Fogo', smoke: 'Fumaça', explosion: 'Explosão', debris: 'Destroços', rain: 'Chuva', lightning: 'Raio', shield: 'Campo de força', portal: 'Portal', beam: 'Feixe de energia',
  tesseract: 'Hipercubo (4D)', simplex: 'Pentácoro (4D)', orthoplex: 'Hexadecácoro (4D)', icositetrachoron: 'Icositetrácoro (4D)', clifford: 'Rosca de Clifford (4D)', klein: 'Garrafa de Klein (4D)', hopf: 'Laços de Hopf (4D)',
} as const;
export type SolidKind = keyof typeof SOLIDS;
/** Formas de quatro dimensões: giram também no eixo que não enxergamos. */
export const HYPER = ['tesseract', 'simplex', 'orthoplex', 'icositetrachoron', 'clifford', 'klein', 'hopf'] as const satisfies readonly SolidKind[];
export type HyperKind = (typeof HYPER)[number];
export const isHyper = (kind: SolidKind): kind is HyperKind => (HYPER as readonly SolidKind[]).includes(kind);
export const FINISHES = { matte: 'Fosco', gloss: 'Brilhante', metal: 'Metal', chrome: 'Cromado', glass: 'Vidro', glow: 'Neon', toon: 'Desenho', wire: 'Aramado' } as const;
export type Finish = keyof typeof FINISHES;
export const LAYOUTS = { single: 'Um só', row: 'Em linha', grid: 'Em grade', ring: 'Em roda', globe: 'Em esfera', helix: 'Em espiral', cloud: 'Espalhados', stack: 'Empilhados', depth: 'Em fila para o fundo' } as const;
export type Layout = keyof typeof LAYOUTS;
export const MOTIONS = {
  none: 'Parado', spin: 'Girar', turn: 'Vaivém', float: 'Flutuar', pulse: 'Pulsar', bounce: 'Quicar', orbit: 'Orbitar', tumble: 'Rolar no ar', wave: 'Onda', rise: 'Subir', fall: 'Cair',
  drop: 'Entrar caindo', grow: 'Entrar crescendo', flip: 'Entrar virando', gather: 'Juntar as peças', slide: 'Entrar deslizando',
} as const;
export type Motion = keyof typeof MOTIONS;
export const CAMERAS = {
  free: 'Livre, com keyframes', still: 'Parada', orbit: 'Dar a volta', sway: 'Balançar de leve', push: 'Aproximar', pull: 'Afastar', crane: 'Subir', dive: 'Descer', fly: 'Voar para a frente', side: 'Passar de lado', reveal: 'Revelar girando', handheld: 'Na mão', impact: 'Tremer com o impacto', bullet: 'Volta rápida com o tempo lento', whip: 'Chicote',
} as const;
export type CameraMove = keyof typeof CAMERAS;
export const LIGHTS = { studio: 'Estúdio', sun: 'Sol', sunset: 'Pôr do sol', neon: 'Neon', drama: 'Dramática', soft: 'Suave', night: 'Noite', stage: 'Palco' } as const;
export type Light = keyof typeof LIGHTS;
export const BACKDROPS = { none: 'Transparente', color: 'Cor lisa', gradient: 'Degradê', stars: 'Estrelas', sky: 'Céu com sol', photo: 'Foto em volta (360°)' } as const;
export type Backdrop = keyof typeof BACKDROPS;

export const TEXTURES = {
  none: 'Lisa', checker: 'Xadrez', stripes: 'Listras', dots: 'Bolinhas', gradient: 'Degradê', bricks: 'Tijolos', noise: 'Nuvens', marble: 'Mármore', wood: 'Madeira', cells: 'Células', cracks: 'Rachaduras', waves: 'Ondas', magic: 'Mágica', leather: 'Couro', rust: 'Ferrugem', scales: 'Escamas', weave: 'Tecido trançado',
} as const;
export type TextureKind = keyof typeof TEXTURES;
/** Material físico, no lugar do acabamento pronto. */
export interface Surface {
  rough: number; metal: number; glow: number; clear: number; glass: number; ior: number; velvet: number; rainbow: number; alpha: number;
  texture: TextureKind; scale: number; blur: number; bump: number;
}
export const makeSurface = (over: Partial<Surface> = {}): Surface => ({ rough: 0.4, metal: 0, glow: 0, clear: 0, glass: 0, ior: 1.45, velvet: 0, rainbow: 0, alpha: 1, texture: 'none', scale: 3, blur: 0.3, bump: 0, ...over });

export const BODIES = { none: 'Sem física', solid: 'Corpo que cai e bate', fixed: 'Obstáculo', cloth: 'Pano', soft: 'Gelatina', field: 'Ímã (atrai ou repele)' } as const;
export type BodyKind = keyof typeof BODIES;
export const PINS = { none: 'Solto', top: 'Preso em cima', corners: 'Preso pelos cantos', left: 'Preso de um lado' } as const;
export type Pin = keyof typeof PINS;
export interface Body { kind: BodyKind; mass: number; bounce: number; grip: number; stiff: number; pull: number; pin: Pin; start: number }
export const makeBody = (over: Partial<Body> = {}): Body => ({ kind: 'none', mass: 1, bounce: 0.3, grip: 0.5, stiff: 0.7, pull: 5, pin: 'top', start: 0, ...over });

export const LAMPS = { point: 'Lâmpada', spot: 'Holofote', sun: 'Sol', panel: 'Painel' } as const;
export type LampKind = keyof typeof LAMPS;
export interface Lamp { kind: LampKind; power: number; angle: number; soft: number }

/** O que pode ter keyframes em um objeto e na câmera. */
export const SOLID_KEYS = ['x', 'y', 'z', 'rx', 'ry', 'rz', 'size', 'sx', 'sy', 'sz'] as const;
export type SolidKey = (typeof SOLID_KEYS)[number];
export const CAMERA_KEYS = ['x', 'y', 'z', 'tx', 'ty', 'tz', 'roll', 'zoom', 'blur', 'focus'] as const;
export type CameraKey = (typeof CAMERA_KEYS)[number];
export type Keys<K extends string> = Partial<Record<K, Keyframe[]>>;

export interface Solid {
  id: string; name: string; hidden: boolean;
  /** Objeto que este acompanha. */
  parent: string;
  kind: SolidKind; text: string;
  /** Qual animação do modelo importado tocar; vazio toca a primeira. */
  action: string;
  /** Fotos e vídeos nas superfícies, ou o arquivo de um modelo importado. */
  media: string[];
  x: number; y: number; z: number; rx: number; ry: number; rz: number;
  size: number;
  /** Escala em cada eixo, além do tamanho. */
  sx: number; sy: number; sz: number;
  /** Espessura de textos e formas recortadas; altura em caixas e prédios. */
  thick: number;
  color: string; accent: string; finish: Finish;
  layout: Layout; count: number; spread: number;
  motion: Motion; speed: number; amount: number;
  /** Pontos e faces da malha editável; num caminho, só os pontos. */
  mesh: Mesh | null;
  closed: boolean;
  /** Ângulo até o qual arestas ficam lisas; 0 mostra cada face. */
  smooth: number;
  modifiers: Modifier[]; rules: Rule[]; surface: Surface | null; body: Body; lamp: Lamp;
  keys: Keys<SolidKey>;
}
export interface Camera {
  move: CameraMove; distance: number; height: number; zoom: number; speed: number;
  /** Câmera livre: onde está e para onde olha. */
  x: number; y: number; z: number; tx: number; ty: number; tz: number; roll: number;
  /** Objeto que a câmera acompanha com o olhar. */
  target: string;
  /** Abertura da lente: quanto maior, mais desfocado o que está fora do foco. Foco 0 é automático. */
  blur: number; focus: number;
  keys: Keys<CameraKey>;
}
export interface Scene3D {
  solids: Solid[];
  camera: Camera;
  light: Light; brightness: number;
  backdrop: Backdrop; color: string; accent: string; fog: number; floor: boolean;
  /** Céu: altura e direção do sol, em graus. Foto: mídia de 360°. */
  sunHeight: number; sunTurn: number; photo: string;
  gravity: number; wind: number;
  /** Amostras por quadro. Acima de 1 há borrão de movimento, desfoque da lente e bordas perfeitas. */
  samples: number; shutter: number;
  /** Sombra nos cantos. */
  corners: number;
}

/** Cores com que cada simulação nasce. */
const NATURAL: Partial<Record<SolidKind, Partial<Solid>>> = {
  fire: { color: '#ff9a2e', accent: '#c2260a' }, smoke: { color: '#b9bec7', accent: '#2c3038' }, explosion: { color: '#ffab3d', accent: '#b8260c' }, debris: { color: '#8a7f73', finish: 'matte' }, rain: { color: '#cfe0f5' },
  lightning: { color: '#bfd4ff', accent: '#3b5bff' }, shield: { color: '#7fd4ff', accent: '#1b5cff' }, portal: { color: '#ffb23e', accent: '#d9480f' }, beam: { color: '#8fe3ff', accent: '#1f6bff' },
};
const BEND: V3[] = [[-2, 0, 0], [-1, 0.8, 0.8], [0, 0, 0], [1, -0.8, -0.8], [2, 0, 0]];
export const isSimulation = (kind: SolidKind) => kind in NATURAL;

export const makeSolid = (kind: SolidKind, over: Partial<Solid> = {}): Solid => ({
  id: crypto.randomUUID(), name: '', hidden: false, parent: '', sx: 1, sy: 1, sz: 1, mesh: kind === 'mesh' ? cube() : kind === 'path' ? { points: BEND.map(q => [...q] as V3), faces: [] } : null, closed: false, smooth: 35, modifiers: [], rules: [], surface: null, body: makeBody(), lamp: { kind: 'point', power: 1, angle: 45, soft: 0.5 }, keys: {},
  kind, text: kind === 'text' ? 'FLIPCUT' : '', action: '', media: [], x: 0, y: 0, z: 0, rx: 0, ry: 0, rz: 0, size: 1, thick: 0.25,
  color: '#ffb224', accent: '#4fc9de', finish: 'gloss', layout: 'single', count: 1, spread: 1, motion: 'none', speed: 1, amount: 1, ...kind === 'lamp' ? { color: '#ffffff', rx: 90, y: 2.5 } : {}, ...kind === 'path' ? { thick: 0.12 } : {}, ...NATURAL[kind], ...over,
});
type SceneOver = Partial<Omit<Scene3D, 'camera'>> & { camera?: Partial<Scene3D['camera']> };
export const makeScene = (solids: Solid[], over: SceneOver = {}): Scene3D => ({
  solids, light: 'studio', brightness: 1, backdrop: 'gradient', color: '#1b2233', accent: '#07080c', fog: 0, floor: false, sunHeight: 18, sunTurn: 30, photo: '', gravity: 9.8, wind: 0, samples: 1, shutter: 0.5, corners: 0, ...over,
  camera: { move: 'sway', distance: 6, height: 0.4, zoom: 1, speed: 1, x: 0, y: 1.2, z: 6, tx: 0, ty: 0, tz: 0, roll: 0, target: '', blur: 0, focus: 0, keys: {}, ...over.camera },
});

/** Mídias usadas nas superfícies, sem repetir. */
export const mediaOfScene = (s: Scene3D): string[] => [...new Set([...s.solids.flatMap(x => x.media), ...(s.backdrop === 'photo' && s.photo ? [s.photo] : [])])];
export const HAS_SCREEN: ReadonlySet<SolidKind> = new Set(['mesh', 'plane', 'box', 'round', 'sphere', 'cylinder', 'screen', 'card', 'phone', 'laptop', 'tv', 'frame', 'coin', 'tunnel', 'podium']);

/** Valores do objeto e da câmera em `t`, com os keyframes aplicados. */
export const solidAt = (s: Solid, t: number) => Object.fromEntries(SOLID_KEYS.map(k => [k, keyedAt(s.keys[k], s[k], t)])) as Record<SolidKey, number>;
export const cameraAt = (c: Camera, t: number) => Object.fromEntries(CAMERA_KEYS.map(k => [k, keyedAt(c.keys[k], c[k], t)])) as Record<CameraKey, number>;

/** Formas feitas de faces: aceitam modificadores e podem virar malha editável. */
const FIXED: ReadonlySet<SolidKind> = new Set(['phone', 'laptop', 'tv', 'frame', 'podium', 'terrain', 'ocean', 'grid', 'tunnel', 'dust', 'ribbon', 'lamp', 'empty', 'path', 'model']);
export const isShape = (kind: SolidKind) => !FIXED.has(kind) && !isSimulation(kind) && !isHyper(kind);
/** Peças ligadas por nomes nas cenas prontas: troca o nome pelo código de cada uma. */
export function wire(solids: Solid[]): Solid[] {
  const id = (name: string) => solids.find(s => s.name === name)?.id ?? '';
  for (const s of solids) { s.parent = id(s.parent); for (const x of [...s.rules, ...s.modifiers]) x.target = id(x.target); }
  return solids;
}
export const nameOfSolid = (s: Solid) => s.name || (s.kind === 'text' && s.text) || SOLIDS[s.kind];

export const solidById = (s: Scene3D, id: string) => id ? s.solids.find(x => x.id === id) ?? null : null;
/** Quem este objeto usa: pai, alvos das regras e ferramentas dos modificadores. */
export const needsOf = (s: Solid) => [s.parent, ...s.rules.filter(r => r.on).map(r => r.target), ...s.modifiers.filter(m => m.on).map(m => m.target)].filter(Boolean);
/** Ordem em que cada um vem depois de quem usa. Quem fecha um círculo é tratado como livre. */
export function inOrder(solids: Solid[]): number[] {
  const place = new Map(solids.map((s, i) => [s.id, i])), out: number[] = [], state = solids.map(() => 0);
  const visit = (i: number) => {
    if (state[i]) return;
    state[i] = 1;
    for (const id of needsOf(solids[i])) { const k = place.get(id); if (k !== undefined) visit(k); }
    out.push(i);
  };
  solids.forEach((_, i) => visit(i));
  return out;
}
/** Se `child` depender de `parent`, haveria um círculo. */
export function wouldLoop(scene: Scene3D, child: string, parent: string): boolean {
  const seen = new Set<string>(), todo = [parent];
  for (const id of todo) { if (id === child) return true; if (seen.has(id)) continue; seen.add(id); const s = solidById(scene, id); if (s) todo.push(...needsOf(s)); }
  return false;
}
/** Muda com o tempo por dentro: a forma precisa ser refeita a cada quadro. */
export const reshapes = (scene: Scene3D, s: Solid): boolean => isMoving(s.modifiers) || s.modifiers.some(m => { const o = m.on && solidById(scene, m.target); return !!o && o.id !== s.id && (travels(o) || travels(s)); });
const travels = (s: Solid) => Object.keys(s.keys).length > 0 || s.rules.some(r => r.on) || s.motion !== 'none' || !!s.parent || s.body.kind !== 'none' || isMoving(s.modifiers);
