// Cena 3D de um clipe: só dados. O desenho fica em engine/stage3d.ts.

export const SOLIDS = {
  text: 'Texto com volume', box: 'Caixa', round: 'Caixa arredondada', sphere: 'Esfera', cylinder: 'Cilindro', cone: 'Cone', torus: 'Rosca', knot: 'Nó', gem: 'Pedra', capsule: 'Cápsula',
  star: 'Estrela', heart: 'Coração', arrow: 'Seta', coin: 'Moeda', spring: 'Mola', ribbon: 'Fita', screen: 'Tela', card: 'Cartão', phone: 'Celular', laptop: 'Notebook', tv: 'Televisão', frame: 'Quadro',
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
  still: 'Parada', orbit: 'Dar a volta', sway: 'Balançar de leve', push: 'Aproximar', pull: 'Afastar', crane: 'Subir', dive: 'Descer', fly: 'Voar para a frente', side: 'Passar de lado', reveal: 'Revelar girando', handheld: 'Na mão', impact: 'Tremer com o impacto', bullet: 'Volta rápida com o tempo lento', whip: 'Chicote',
} as const;
export type CameraMove = keyof typeof CAMERAS;
export const LIGHTS = { studio: 'Estúdio', sun: 'Sol', sunset: 'Pôr do sol', neon: 'Neon', drama: 'Dramática', soft: 'Suave', night: 'Noite', stage: 'Palco' } as const;
export type Light = keyof typeof LIGHTS;
export const BACKDROPS = { none: 'Transparente', color: 'Cor lisa', gradient: 'Degradê', stars: 'Estrelas' } as const;
export type Backdrop = keyof typeof BACKDROPS;

export interface Solid {
  kind: SolidKind; text: string;
  /** Qual animação do modelo importado tocar; vazio toca a primeira. */
  action: string;
  /** Fotos e vídeos nas superfícies, ou o arquivo de um modelo importado. */
  media: string[];
  x: number; y: number; z: number; rx: number; ry: number; rz: number;
  size: number;
  /** Espessura de textos e formas recortadas; altura em caixas e prédios. */
  thick: number;
  color: string; accent: string; finish: Finish;
  layout: Layout; count: number; spread: number;
  motion: Motion; speed: number; amount: number;
}
export interface Scene3D {
  solids: Solid[];
  camera: { move: CameraMove; distance: number; height: number; zoom: number; speed: number };
  light: Light; brightness: number;
  backdrop: Backdrop; color: string; accent: string; fog: number; floor: boolean;
}

/** Cores com que cada simulação nasce. */
const NATURAL: Partial<Record<SolidKind, Partial<Solid>>> = {
  fire: { color: '#ff9a2e', accent: '#c2260a' }, smoke: { color: '#b9bec7', accent: '#2c3038' }, explosion: { color: '#ffab3d', accent: '#b8260c' }, debris: { color: '#8a7f73', finish: 'matte' }, rain: { color: '#cfe0f5' },
  lightning: { color: '#bfd4ff', accent: '#3b5bff' }, shield: { color: '#7fd4ff', accent: '#1b5cff' }, portal: { color: '#ffb23e', accent: '#d9480f' }, beam: { color: '#8fe3ff', accent: '#1f6bff' },
};
export const isSimulation = (kind: SolidKind) => kind in NATURAL;

export const makeSolid = (kind: SolidKind, over: Partial<Solid> = {}): Solid => ({
  kind, text: kind === 'text' ? 'FLIPCUT' : '', action: '', media: [], x: 0, y: 0, z: 0, rx: 0, ry: 0, rz: 0, size: 1, thick: 0.25,
  color: '#ffb224', accent: '#4fc9de', finish: 'gloss', layout: 'single', count: 1, spread: 1, motion: 'none', speed: 1, amount: 1, ...NATURAL[kind], ...over,
});
type SceneOver = Partial<Omit<Scene3D, 'camera'>> & { camera?: Partial<Scene3D['camera']> };
export const makeScene = (solids: Solid[], over: SceneOver = {}): Scene3D => ({
  solids, light: 'studio', brightness: 1, backdrop: 'gradient', color: '#1b2233', accent: '#07080c', fog: 0, floor: false, ...over,
  camera: { move: 'sway', distance: 6, height: 0.4, zoom: 1, speed: 1, ...over.camera },
});

/** Mídias usadas nas superfícies, sem repetir. */
export const mediaOfScene = (s: Scene3D): string[] => [...new Set(s.solids.flatMap(x => x.media))];
export const HAS_SCREEN: ReadonlySet<SolidKind> = new Set(['box', 'round', 'sphere', 'cylinder', 'screen', 'card', 'phone', 'laptop', 'tv', 'frame', 'coin', 'tunnel', 'podium']);
