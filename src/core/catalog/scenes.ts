// Cenas 3D prontas. `SLOT` marca onde entram as fotos e os vídeos do projeto.
import { grid } from '../mesh';
import { makeModifier } from '../modifiers';
import { makeRule } from '../rules';
import { makeBody, makeScene, makeSolid, makeSurface, wire, type Scene3D, type Solid } from '../scene';
import type { Keyframe } from '../types';

export const SLOT = 'slot';
export interface SceneTemplate { id: string; label: string; category: 'Títulos 3D' | 'Produto' | 'Fotos e vídeos' | 'Fundos' | 'Cenários' | 'Formas' | 'Cinema' | '4D' | 'Física' | 'Modelagem' | 'Materiais'; make: () => Scene3D }

const s = makeSolid;
type Over = NonNullable<Parameters<typeof makeScene>[1]>;
const scene = (category: SceneTemplate['category'], id: string, label: string, solids: () => Solid[], over: Over = {}): SceneTemplate =>
  ({ id, label, category, make: () => makeScene(solids(), over) });
/** Modificador e regra com alguns valores trocados; o alvo é o nome de outra peça. */
const mod = (type: string, values: number[] = [], target = '') => { const m = makeModifier(type); return { ...m, values: m.values.map((v, i) => values[i] ?? v), target }; };
const rule = (type: string, target = '', values: number[] = []) => { const r = makeRule(type); return { ...r, values: r.values.map((v, i) => values[i] ?? v), target }; };
const keys = (...list: [t: number, v: number][]): Keyframe[] => list.map(([t, v]) => ({ t, v, ease: 'smooth' }));
const falls = makeBody({ kind: 'solid' }), stays = makeBody({ kind: 'fixed' });
const fine = { samples: 16, corners: 0.8, floor: true } as const;
const dust = (color: string, accent = color, over: Partial<Solid> = {}) => s('dust', { count: 12, color, accent, thick: 0.15, motion: 'float', ...over });

export const SCENES: SceneTemplate[] = [
  scene('Títulos 3D', 'title-gold', 'Ouro de cinema', () => [s('text', { finish: 'metal', color: '#ffc14d', accent: '#8a5410', thick: 0.35, motion: 'turn', amount: 0.5 }), dust('#ffcf70')],
    { light: 'drama', color: '#2a1c08', accent: '#050302', camera: { move: 'push' } }),
  scene('Títulos 3D', 'title-chrome', 'Cromado', () => [s('text', { finish: 'chrome', color: '#dfe7f5', accent: '#5b6d8c', motion: 'drop' })], { floor: true, color: '#33415e', accent: '#0b0e16', camera: { move: 'sway', height: 0.7 } }),
  scene('Títulos 3D', 'title-neon', 'Letreiro neon', () => [s('text', { finish: 'glow', color: '#ff3ea5', accent: '#3a0a28', thick: 0.12, motion: 'pulse', amount: 0.4 }), s('grid', { color: '#21d4fd', accent: '#134a63', motion: 'slide' })],
    { light: 'neon', color: '#1b0b30', accent: '#05020c', fog: 0.25 }),
  scene('Títulos 3D', 'title-letters', 'Letras que se juntam', () => [s('text', { motion: 'gather', finish: 'gloss', color: '#4fc9de', accent: '#114a57' })], { camera: { move: 'still' } }),
  scene('Títulos 3D', 'title-wave', 'Letras em onda', () => [s('text', { motion: 'wave', color: '#ff6b5e', accent: '#7a1f3d' })], { light: 'soft', color: '#ffe3d1', accent: '#f0a08a' }),
  scene('Títulos 3D', 'title-toon', 'Desenho animado', () => [s('text', { finish: 'toon', color: '#ffd23f', accent: '#ee4266', thick: 0.4, motion: 'bounce', amount: 0.5 }), s('star', { layout: 'cloud', count: 24, size: 0.4, color: '#ffffff', accent: '#ffd23f', finish: 'toon', motion: 'tumble' })],
    { light: 'soft', color: '#3bceac', accent: '#0ead69' }),
  scene('Títulos 3D', 'title-space', 'No espaço', () => [s('text', { finish: 'metal', color: '#c7d6ff', accent: '#33406b' }), s('sphere', { x: 5, y: 2.2, z: -9, size: 4, color: '#c0714a', finish: 'matte', motion: 'spin', speed: 0.2 })], { backdrop: 'stars', color: '#10183a', accent: '#02030a', light: 'night', camera: { move: 'pull' } }),
  scene('Títulos 3D', 'title-glass', 'Vidro', () => [s('text', { finish: 'glass', color: '#a8e6ff', accent: '#e9fbff', motion: 'turn', amount: 0.6 }), s('sphere', { layout: 'cloud', count: 18, size: 0.7, color: '#ff8fab', accent: '#ffb224', motion: 'float' })], { light: 'soft', color: '#274b6d', accent: '#0d1b2a' }),
  scene('Títulos 3D', 'title-flip', 'Virada letra por letra', () => [s('text', { motion: 'flip', color: '#ffffff', accent: '#ffb224' })], { floor: true, camera: { move: 'still' } }),
  scene('Títulos 3D', 'title-transparent', 'Título sem fundo', () => [s('text', { motion: 'grow', color: '#ffb224', accent: '#8a4a00' })], { backdrop: 'none', camera: { move: 'still' } }),

  scene('Produto', 'product-podium', 'Produto no pódio', () => [s('podium', { color: '#f2f2f2', finish: 'matte' }), s('round', { media: [SLOT], motion: 'spin', y: 0.35, thick: 0.25, size: 1.5 })], { floor: true, light: 'studio', color: '#dfe5ee', accent: '#9aa7ba', camera: { move: 'sway', height: 0.9 } }),
  scene('Produto', 'product-phone', 'Celular girando', () => [s('phone', { media: [SLOT], motion: 'turn', size: 1.3, color: '#22252c', finish: 'metal' })], { color: '#4a5bd4', accent: '#131a4a' }),
  scene('Produto', 'product-phones', 'Três celulares', () => [s('phone', { media: [SLOT], layout: 'row', count: 3, spread: 1.05, motion: 'wave', amount: 0.6, color: '#22252c', finish: 'metal' })], { color: '#ff8a5c', accent: '#8c2f39', camera: { move: 'reveal' } }),
  scene('Produto', 'product-laptop', 'Notebook na mesa', () => [s('laptop', { media: [SLOT], color: '#c8ccd4', finish: 'metal', size: 1.25, y: 0.1 })], { floor: true, color: '#5d6b82', accent: '#1c222e', camera: { move: 'push', height: 1.1 } }),
  scene('Produto', 'product-tv', 'Televisão', () => [s('tv', { media: [SLOT], color: '#16181d', size: 1.4, y: 0.2 })], { floor: true, light: 'soft', color: '#40352c', accent: '#171310', camera: { move: 'pull' } }),
  scene('Produto', 'product-box', 'Caixa do produto', () => [s('box', { media: [SLOT], thick: 0.32, size: 1.6, ry: 25, motion: 'spin', speed: 0.6 })], { floor: true, color: '#ffe0b5', accent: '#c98a4b' }),
  scene('Produto', 'product-coin', 'Moeda com logo', () => [s('coin', { media: [SLOT], size: 2, color: '#ffc14d', finish: 'metal', motion: 'spin', speed: 1.5 }), dust('#ffd98a')], { light: 'drama', color: '#33240b', accent: '#070502' }),
  scene('Produto', 'product-sale', 'Oferta', () => [s('text', { text: '-50%', size: 1.6, color: '#ffffff', accent: '#8f001c', motion: 'drop', thick: 0.4 }), s('coin', { layout: 'cloud', count: 40, size: 0.35, color: '#ffd23f', accent: '#ffae00', finish: 'metal', motion: 'fall' })], { color: '#ff2d55', accent: '#8f001c' }),

  scene('Fotos e vídeos', 'media-cube', 'Cubo de vídeos', () => [s('box', { media: [SLOT], thick: 0.25, size: 1.9, rx: 18, motion: 'spin' })], { floor: true }),
  scene('Fotos e vídeos', 'media-carousel', 'Carrossel', () => [s('card', { media: [SLOT], layout: 'ring', count: 8, size: 1.3, spread: 1.1, motion: 'orbit' })], { floor: true, camera: { move: 'still', distance: 7.5, height: 1.2 } }),
  scene('Fotos e vídeos', 'media-wall', 'Parede de telas', () => [s('screen', { media: [SLOT], layout: 'grid', count: 15, size: 1, spread: 1.32, motion: 'grow' })], { camera: { move: 'side', distance: 6 } }),
  scene('Fotos e vídeos', 'media-globe', 'Globo de fotos', () => [s('card', { media: [SLOT], layout: 'globe', count: 36, size: 0.62, spread: 1.1, motion: 'orbit', amount: 0.6 })], { backdrop: 'stars', color: '#13204a', accent: '#04060f', camera: { move: 'still', distance: 8 } }),
  scene('Fotos e vídeos', 'media-helix', 'Espiral de fotos', () => [s('card', { media: [SLOT], layout: 'helix', count: 24, size: 0.7, motion: 'orbit' })], { camera: { move: 'crane', distance: 7 } }),
  scene('Fotos e vídeos', 'media-corridor', 'Corredor de quadros', () => [s('frame', { media: [SLOT], layout: 'depth', count: 10, size: 1.2, x: -2.2, ry: 58, color: '#d9b26a', finish: 'metal' }), s('frame', { media: [SLOT], layout: 'depth', count: 10, size: 1.2, x: 2.2, ry: -58, color: '#d9b26a', finish: 'metal' })],
    { floor: true, light: 'soft', color: '#6e5a4a', accent: '#231a14', camera: { move: 'fly', distance: 4 } }),
  scene('Fotos e vídeos', 'media-screen', 'Tela flutuante', () => [s('card', { media: [SLOT], size: 2.1, motion: 'float' }), dust('#9fd8ff')], { color: '#23395d', accent: '#070c17' }),
  scene('Fotos e vídeos', 'media-stack', 'Fotos chegando', () => [s('card', { media: [SLOT], layout: 'cloud', count: 9, size: 1.2, spread: 0.55, motion: 'gather' })], { light: 'soft', color: '#f3e9dc', accent: '#c9b79c', camera: { move: 'pull' } }),
  scene('Fotos e vídeos', 'media-sphere', 'Planeta de vídeo', () => [s('sphere', { media: [SLOT], size: 2.4, motion: 'spin', speed: 0.5 })], { backdrop: 'stars', color: '#0c1533', accent: '#010208' }),
  scene('Fotos e vídeos', 'media-stage', 'Telão de palco', () => [s('screen', { media: [SLOT], size: 2.6, y: 0.6, z: -1 }), s('cylinder', { layout: 'row', count: 2, spread: 5.4, size: 0.9, thick: 0.7, color: '#1a1a22', y: -0.2, z: -0.5 }), dust('#c98bff', '#ff3ea5', { motion: 'rise' })],
    { floor: true, light: 'stage', color: '#26123f', accent: '#07030d', camera: { move: 'push' } }),

  scene('Fundos', 'back-tunnel', 'Túnel de luz', () => [s('tunnel', { color: '#21d4fd', accent: '#b721ff', finish: 'glow', thick: 0.2 })], { backdrop: 'color', color: '#05060f', fog: 0.3, camera: { move: 'still', height: 0 } }),
  scene('Fundos', 'back-hex', 'Túnel hexagonal', () => [s('tunnel', { color: '#ffb224', accent: '#ff3e55', finish: 'glow', count: 6, thick: 0.35 })], { backdrop: 'color', color: '#0a0503', fog: 0.3, camera: { move: 'still', height: 0 } }),
  scene('Fundos', 'back-dust', 'Poeira dourada', () => [dust('#ffd98a', '#ff9d3d', { count: 40 })], { color: '#2b1b0a', accent: '#050301' }),
  scene('Fundos', 'back-snow', 'Neve', () => [dust('#ffffff', '#cfe6ff', { count: 60, motion: 'fall', amount: 1.4 })], { color: '#6d8fb3', accent: '#1f2f47' }),
  scene('Fundos', 'back-bubbles', 'Bolhas', () => [s('sphere', { layout: 'cloud', count: 60, size: 0.45, finish: 'glass', color: '#bff3ff', accent: '#ffd6f3', motion: 'rise' })], { light: 'soft', color: '#3fb6d9', accent: '#0b3a5a' }),
  scene('Fundos', 'back-ribbons', 'Fitas', () => [s('ribbon', { color: '#ff5d8f', accent: '#ffb224' }), s('ribbon', { color: '#4fc9de', accent: '#ffffff', y: 0.9, z: -1.5, speed: 0.7 }), s('ribbon', { color: '#7b5cff', accent: '#ffffff', y: -0.9, z: -2.5, speed: 1.2 })], { color: '#251c4d', accent: '#080614' }),
  scene('Fundos', 'back-cubes', 'Cubos no ar', () => [s('round', { layout: 'cloud', count: 90, size: 0.45, color: '#ffb224', accent: '#ff3e55', motion: 'tumble' })], { color: '#3a1420', accent: '#0b0406' }),
  scene('Fundos', 'back-hearts', 'Chuva de corações', () => [s('heart', { layout: 'cloud', count: 70, size: 0.4, color: '#ff2d55', accent: '#ff9ec4', motion: 'fall' })], { light: 'soft', color: '#ffd1dc', accent: '#f08bab' }),
  scene('Fundos', 'back-stars', 'Voo entre estrelas', () => [dust('#ffffff', '#9fc4ff', { count: 90, motion: 'slide', thick: 0.1 })], { backdrop: 'color', color: '#02030a' }),
  scene('Fundos', 'back-spheres', 'Esferas em onda', () => [s('sphere', { layout: 'grid', count: 96, size: 0.42, spread: 1.15, color: '#4fc9de', accent: '#ffffff', motion: 'wave', amount: 1.6, rx: -55 })], { color: '#123a47', accent: '#04090c', camera: { move: 'orbit', speed: 0.3 } }),

  scene('Cenários', 'place-synthwave', 'Estrada retrô', () => [s('terrain', { color: '#7a1fa2', accent: '#ff3ea5', finish: 'wire', motion: 'slide' }), s('sphere', { size: 5, y: 1.6, z: -22, finish: 'glow', color: '#ff7a3d' }), s('grid', { color: '#ff3ea5', accent: '#ff3ea5', motion: 'slide' })],
    { light: 'neon', color: '#4b1259', accent: '#0b0216', camera: { move: 'still', height: 0.4 } }),
  scene('Cenários', 'place-mountains', 'Montanhas ao pôr do sol', () => [s('terrain', { color: '#8c6a5b', finish: 'matte', motion: 'slide', speed: 0.6 }), s('sphere', { size: 3, x: 3, y: 2.5, z: -24, finish: 'glow', color: '#ffd9a0' })], { light: 'sunset', color: '#ff9e6d', accent: '#5b3a78', fog: 0.12, camera: { move: 'sway', height: 0.8 } }),
  scene('Cenários', 'place-ocean', 'Oceano', () => [s('ocean', { color: '#0a5d7a' }), s('sphere', { size: 2.4, y: 2, z: -22, finish: 'glow', color: '#fff1c4' })], { light: 'sun', color: '#9fd6f2', accent: '#2a6b94', fog: 0.1, camera: { height: 1.2 } }),
  scene('Cenários', 'place-night-sea', 'Mar à noite', () => [s('ocean', { color: '#0b2036' }), s('sphere', { size: 1.8, x: -3, y: 3, z: -20, finish: 'glow', color: '#e8efff' })], { backdrop: 'stars', light: 'night', color: '#0d1a3a', accent: '#02040c' }),
  scene('Cenários', 'place-city', 'Cidade', () => [s('building', { layout: 'grid', count: 110, spread: 0.9, y: -1.2, z: -6, thick: 0.25, size: 1.2, color: '#5a6f9f', accent: '#8fa6d6', finish: 'metal' })], { floor: true, light: 'night', color: '#1a2347', accent: '#070a16', fog: 0.18, camera: { move: 'orbit', distance: 11, height: 5, speed: 0.4 } }),
  scene('Cenários', 'place-studio', 'Estúdio vazio', () => [s('podium', { color: '#ffffff', finish: 'matte' })], { floor: true, light: 'soft', color: '#f4f6fa', accent: '#b9c3d3' }),
  scene('Cenários', 'place-planet', 'Planeta com anéis', () => [s('sphere', { size: 2.6, color: '#d99a5b', accent: '#7a4b2a', finish: 'matte', motion: 'spin', speed: 0.3 }), s('torus', { size: 4.2, thick: 0.02, rx: 72, color: '#e9d3b0', finish: 'matte' }), s('sphere', { layout: 'ring', count: 3, size: 0.4, spread: 3.4, motion: 'orbit', color: '#b8c4d9', finish: 'matte' })],
    { backdrop: 'stars', light: 'sun', color: '#0d1230', accent: '#010207', camera: { distance: 8 } }),

  scene('Formas', 'shape-knot', 'Nó cromado', () => [s('knot', { size: 1.7, finish: 'chrome', color: '#e6ecff', motion: 'tumble', speed: 0.6 })], { light: 'neon', color: '#251a47', accent: '#06040f' }),
  scene('Formas', 'shape-gem', 'Pedra preciosa', () => [s('gem', { size: 1.8, finish: 'glass', color: '#35d0a5', motion: 'spin' }), dust('#b8ffe9')], { light: 'drama', color: '#0d3b30', accent: '#020a08' }),
  scene('Formas', 'shape-rings', 'Anéis girando', () => [s('torus', { size: 2.4, thick: 0.03, finish: 'metal', color: '#ffc14d', motion: 'tumble' }), s('torus', { size: 1.8, thick: 0.03, finish: 'metal', color: '#dfe7f5', motion: 'tumble', speed: -1.3 }), s('torus', { size: 1.2, thick: 0.03, finish: 'metal', color: '#e08a6a', motion: 'tumble', speed: 1.7 }), s('sphere', { size: 0.6, finish: 'glow', color: '#ffe9b0' })], { light: 'drama', color: '#20242e', accent: '#050608' }),
  scene('Formas', 'shape-heart', 'Coração pulsando', () => [s('heart', { size: 2, thick: 0.5, color: '#ff2d55', accent: '#ff9ec4', motion: 'pulse' })], { light: 'soft', color: '#ffd1dc', accent: '#e07a99' }),
  scene('Formas', 'shape-star', 'Estrela de prêmio', () => [s('star', { size: 2, thick: 0.4, finish: 'metal', color: '#ffc14d', motion: 'turn' }), s('star', { layout: 'cloud', count: 50, size: 0.2, finish: 'glow', color: '#ffe9b0', motion: 'fall' })], { light: 'stage', color: '#3d1d6b', accent: '#0a0414' }),
  scene('Formas', 'shape-arrows', 'Setas subindo', () => [s('arrow', { layout: 'row', count: 5, spread: 0.9, rz: 90, size: 0.9, color: '#5fd38a', accent: '#1f8a4c', motion: 'wave' })], { color: '#103d26', accent: '#040d08' }),
  scene('Formas', 'shape-springs', 'Molas', () => [s('spring', { layout: 'row', count: 4, spread: 1, color: '#4fc9de', accent: '#ff5d8f', motion: 'bounce', amount: 0.7 })], { floor: true, light: 'soft', color: '#e6f7fb', accent: '#9fcbd6' }),
  scene('Formas', 'shape-toys', 'Peças coloridas', () => [s('capsule', { layout: 'row', count: 3, y: 0.9, color: '#ff5d8f', accent: '#ffb224', motion: 'float' }), s('cone', { layout: 'row', count: 3, y: -0.6, color: '#4fc9de', accent: '#7b5cff', motion: 'spin' })], { light: 'soft', color: '#fff0d6', accent: '#e8c48f' }),

  // Elementos sem fundo ficam por cima da filmagem, em uma camada.
  scene('Cinema', 'film-explosion', 'Explosão', () => [s('explosion', { y: -0.3 })], { backdrop: 'none', camera: { move: 'impact', distance: 7 } }),
  scene('Cinema', 'film-explosion-blue', 'Explosão de energia', () => [s('explosion', { color: '#7fd4ff', accent: '#2a2bd6', y: -0.2 }), s('lightning', { size: 0.9, amount: 0.7 })], { backdrop: 'none', camera: { move: 'impact', distance: 7 } }),
  scene('Cinema', 'film-fire', 'Fogueira', () => [s('fire', { y: -0.3 }), s('smoke', { y: 0.9, amount: 0.8, size: 0.8, count: 20 })], { backdrop: 'none', camera: { move: 'still' } }),
  scene('Cinema', 'film-firewall', 'Parede de fogo', () => [s('fire', { spread: 4, count: 110, size: 1.3, y: -0.6 }), s('fire', { spread: 4, count: 60, size: 1.6, y: -0.7, z: -2 })], { backdrop: 'none', camera: { move: 'handheld' } }),
  scene('Cinema', 'film-smoke', 'Coluna de fumaça', () => [s('smoke', { y: -0.6 })], { backdrop: 'none', camera: { move: 'still' } }),
  scene('Cinema', 'film-black-smoke', 'Fumaça preta de incêndio', () => [s('smoke', { color: '#4a4744', accent: '#0b0a0a', count: 80, spread: 1.6, y: -0.8 }), s('fire', { y: -0.9, spread: 1.8, size: 0.8 })], { backdrop: 'none', camera: { move: 'still' } }),
  scene('Cinema', 'film-debris', 'Destroços voando', () => [s('debris', { y: -0.6 }), s('smoke', { y: -1, amount: 0.35, spread: 3, color: '#a79c8d', accent: '#4f463b' })], { backdrop: 'none', camera: { move: 'impact', distance: 7 } }),
  scene('Cinema', 'film-rain', 'Chuva forte', () => [s('rain', { count: 60 })], { backdrop: 'none', camera: { move: 'still' } }),
  scene('Cinema', 'film-storm', 'Tempestade com raios', () => [s('rain', { count: 70, amount: 2 }), s('lightning', { z: -6, y: 1, size: 2.4 }), s('smoke', { spread: 4, count: 90, size: 2.4, y: 2.4, z: -8, color: '#5a6272', accent: '#0c0f16', amount: 0.3 })],
    { light: 'night', color: '#151b28', accent: '#04060a', camera: { move: 'handheld' } }),
  scene('Cinema', 'film-lightning', 'Raio', () => [s('lightning')], { backdrop: 'none', camera: { move: 'still' } }),
  scene('Cinema', 'film-shield', 'Campo de força', () => [s('shield')], { backdrop: 'none', camera: { move: 'still' } }),
  scene('Cinema', 'film-shield-red', 'Escudo sob ataque', () => [s('shield', { color: '#ff7a5c', accent: '#c21f3a', amount: 1.5, speed: 2 }), s('beam', { color: '#ffd0a0', accent: '#ff4a1f', x: -7.3, size: 1, thick: 0.05 })], { backdrop: 'none', camera: { move: 'handheld' } }),
  scene('Cinema', 'film-portal', 'Portal de faíscas', () => [s('portal', { size: 1.2 })], { backdrop: 'none', camera: { move: 'still' } }),
  scene('Cinema', 'film-portal-blue', 'Portal para outro mundo', () => [s('portal', { size: 1.15, y: 0.55, color: '#7cc8ff', accent: '#5a1fd6' }), dust('#a9c7ff')], { color: '#101631', accent: '#030409', floor: true, light: 'night', camera: { move: 'push' } }),
  scene('Cinema', 'film-beam', 'Raio de energia', () => [s('beam')], { backdrop: 'none', camera: { move: 'handheld' } }),
  scene('Cinema', 'film-duel', 'Duelo de feixes', () => [s('beam', { x: -6, color: '#8fe3ff', accent: '#1f6bff' }), s('beam', { x: 6, rz: 180, color: '#ffb199', accent: '#e01f3d' }), s('explosion', { size: 0.35, amount: 0.7 }), s('shield', { size: 0.45, color: '#ffffff', accent: '#b06bff', amount: 2 })],
    { color: '#1a1030', accent: '#030208', light: 'drama', camera: { move: 'impact' } }),
  scene('Cinema', 'film-battle', 'Cidade em guerra', () => [s('building', { layout: 'grid', count: 70, spread: 1.25, y: -1.2, z: -8, color: '#4a4f5c', accent: '#22252d', finish: 'matte' }), s('fire', { x: -2.6, y: -0.8, z: -3 }), s('fire', { x: 3, y: -0.9, z: -5, size: 1.4 }),
    s('smoke', { x: 3, z: -5, y: 0, color: '#5a544e', accent: '#0d0c0c', size: 1.7, count: 70 }), s('explosion', { x: 0.4, y: -0.4, z: -3.4, size: 1.1 })], { floor: true, light: 'sunset', color: '#5b3a35', accent: '#120d10', fog: 0.25, camera: { move: 'handheld', height: 1.2, distance: 7 } }),
  scene('Cinema', 'film-space-battle', 'Batalha no espaço', () => [s('sphere', { x: 5, y: -2.6, z: -14, size: 7, color: '#3a6ea8', accent: '#1d3d66', finish: 'matte', motion: 'spin', speed: 0.1 }), s('explosion', { x: -1.6, y: 0.6, size: 0.8, motion: 'float' }), s('beam', { x: 1, y: 1, z: -4, rz: 24, thick: 0.03, color: '#ff8f7a', accent: '#ff2a2a' }), s('debris', { x: -1.6, y: 0.6, size: 0.7, color: '#6b7280', finish: 'metal', motion: 'float' })],
    { backdrop: 'stars', color: '#0a0d1c', accent: '#010103', camera: { move: 'bullet' } }),
  scene('Cinema', 'film-title-fire', 'Título em chamas', () => [s('text', { finish: 'metal', color: '#ffd9a0', accent: '#5b1d08', thick: 0.35, motion: 'grow' }), s('fire', { spread: 4, count: 90, size: 1.1, y: -0.9, z: -0.7 })], { light: 'sunset', color: '#1d0a05', accent: '#030101', camera: { move: 'push' } }),
  scene('Cinema', 'film-title-storm', 'Título na tempestade', () => [s('text', { finish: 'chrome', color: '#dfe9ff', accent: '#2b3a5c', thick: 0.35, motion: 'drop' }), s('lightning', { z: -2.4, size: 1.5, y: 0.4 }), s('rain', { count: 50 })], { light: 'night', color: '#131a2b', accent: '#030408', camera: { move: 'impact' } }),
  scene('Cinema', 'film-title-blast', 'Título depois da explosão', () => [s('text', { finish: 'metal', color: '#e8e3da', accent: '#3b2a1e', thick: 0.4, motion: 'gather', z: 0.4 }), s('explosion', { z: -1, size: 1.4 })], { light: 'drama', color: '#241712', accent: '#050303', camera: { move: 'impact' } }),

  scene('4D', 'hyper-cube', 'Hipercubo', () => [s('tesseract', { size: 1.5, finish: 'metal', color: '#ffb224', accent: '#ffe7b3' }), dust('#ffcf70')], { light: 'drama', color: '#2a1c08', accent: '#050302' }),
  scene('4D', 'hyper-neon', 'Hipercubo neon', () => [s('tesseract', { size: 1.6, thick: 0.1, finish: 'glow', color: '#21d4fd', accent: '#ff3ea5' }), s('grid', { color: '#21d4fd', accent: '#134a63', motion: 'slide' })], { light: 'neon', color: '#1b0b30', accent: '#05020c', fog: 0.2 }),
  scene('4D', 'hyper-glass', 'Cristal de 24 faces', () => [s('icositetrachoron', { size: 1.6, thick: 0.12, finish: 'chrome', color: '#cfe3ff', accent: '#4fc9de' }), s('icositetrachoron', { size: 0.8, thick: 0.1, speed: -1.4, finish: 'glow', color: '#7cf5ff', accent: '#ffffff' })], { light: 'studio', color: '#223a5e', accent: '#070b14' }),
  scene('4D', 'hyper-simplex', 'Pirâmide impossível', () => [s('simplex', { size: 1.6, thick: 0.5, finish: 'gloss', color: '#ff5c5c', accent: '#ffd23f' })], { light: 'soft', color: '#ffe3d1', accent: '#f0a08a', floor: true }),
  scene('4D', 'hyper-orthoplex', 'Estrela de dezesseis células', () => [s('orthoplex', { size: 1.5, thick: 0.2, finish: 'glow', color: '#b06bff', accent: '#ffd1ff' }), dust('#d9b3ff')], { backdrop: 'stars', light: 'night', color: '#140a2e', accent: '#010105' }),
  scene('4D', 'hyper-torus', 'Rosca que vira do avesso', () => [s('clifford', { size: 1.25, finish: 'gloss', color: '#ffb224', accent: '#23262e' })], { light: 'studio', color: '#3b4256', accent: '#0c0e14', camera: { move: 'orbit', distance: 6.5, height: 1.4 } }),
  scene('4D', 'hyper-torus-wire', 'Malha viva', () => [s('clifford', { size: 1.3, finish: 'wire', color: '#4fc9de', accent: '#ff3ea5' })], { light: 'neon', color: '#071a24', accent: '#010406' }),
  scene('4D', 'hyper-klein', 'Garrafa de Klein', () => [s('klein', { size: 1.5, rx: 55, finish: 'glass', color: '#35d0a5', accent: '#f4fffb' })], { light: 'soft', color: '#1d5c4d', accent: '#04110d', camera: { move: 'orbit', height: 1 } }),
  scene('4D', 'hyper-hopf', 'Laços de Hopf', () => [s('hopf', { size: 1.1, count: 30, thick: 0.45, finish: 'metal', color: '#ffb224', accent: '#ff3e6c' })], { light: 'studio', color: '#1c2030', accent: '#050609', camera: { move: 'orbit', distance: 7, height: 1.6 } }),
  scene('4D', 'hyper-portal', 'Viagem entre dimensões', () => [s('tunnel', { finish: 'glow', color: '#5b3bff', accent: '#ff3ea5', thick: 0.08, count: 4 }), s('tesseract', { size: 1.1, thick: 0.12, finish: 'chrome', color: '#ffffff', accent: '#21d4fd' })], { light: 'neon', color: '#0b0420', accent: '#000000', fog: 0.35, camera: { move: 'still' } }),
  scene('4D', 'hyper-title', 'Título no hipercubo', () => [s('text', { finish: 'metal', color: '#ffffff', accent: '#ffb224', size: 0.9, z: 1.1 }), s('tesseract', { size: 2.1, z: -1.6, thick: 0.1, finish: 'glow', color: '#ffb224', accent: '#ffe7b3' })], { light: 'drama', color: '#1a1d29', accent: '#040508' }),
  scene('4D', 'hyper-clear', 'Hipercubo sem fundo', () => [s('tesseract', { size: 1.4, finish: 'chrome', color: '#ffffff', accent: '#ffb224' })], { backdrop: 'none' }),

  scene('Fundos', 'back-cubes-wave', 'Mar de cubos', () => [s('box', { layout: 'grid', count: 140, spread: 0.62, size: 0.55, rx: -58, y: -0.4, z: -2, motion: 'wave', color: '#ffb224', accent: '#7a3d00', finish: 'gloss' })], { light: 'drama', color: '#1d1305', accent: '#050301', fog: 0.2 }),
  scene('Fundos', 'back-glass-balls', 'Bolhas de vidro', () => [s('sphere', { layout: 'cloud', count: 34, size: 0.9, spread: 1.4, finish: 'glass', color: '#9fdcff', motion: 'float' })], { light: 'soft', color: '#4b7bd6', accent: '#101b3f' }),
  scene('Fundos', 'back-double-helix', 'Dupla hélice', () => [s('sphere', { layout: 'helix', count: 90, size: 0.28, spread: 1.1, motion: 'spin', color: '#4fc9de', accent: '#ff3ea5', finish: 'gloss', rz: 25 })], { light: 'studio', color: '#0f2a36', accent: '#02080b' }),
  scene('Fundos', 'back-satin', 'Fitas de cetim', () => [s('ribbon', { size: 2.2, color: '#ff3e6c', accent: '#7a0f2b', finish: 'gloss', motion: 'wave' }), s('ribbon', { size: 2.2, y: 0.9, z: -1.5, color: '#ffb224', accent: '#8a4a00', finish: 'gloss', motion: 'wave', speed: 0.7 })], { light: 'soft', color: '#2a0f1c', accent: '#070205' }),
  scene('Cenários', 'place-aurora-peaks', 'Picos à noite', () => [s('terrain', { color: '#31456e', finish: 'matte', motion: 'slide', speed: 0.5 }), s('sphere', { size: 1.4, x: -3.4, y: 3.2, z: -22, finish: 'glow', color: '#f1f5ff' })], { backdrop: 'stars', light: 'night', color: '#0c3b46', accent: '#02060d', fog: 0.12 }),
  scene('Cenários', 'place-skyline-fly', 'Voo entre prédios', () => [s('building', { layout: 'grid', count: 140, spread: 1.05, y: -3.2, z: -14, size: 1.2, color: '#3b4666', accent: '#ffb224', finish: 'metal' })], { light: 'sunset', color: '#f08a4b', accent: '#2b1230', fog: 0.3, camera: { move: 'fly', height: 2.6 } }),
  scene('Formas', 'shape-spring', 'Mola saltitante', () => [s('spring', { size: 1.7, finish: 'chrome', color: '#e6ecff', motion: 'bounce', amount: 0.6 })], { light: 'studio', color: '#ff7a59', accent: '#5e1a0a', floor: true }),
  scene('Formas', 'shape-coins', 'Chuva de moedas', () => [s('coin', { layout: 'cloud', count: 70, size: 0.5, spread: 1.4, finish: 'metal', color: '#ffc14d', accent: '#8a5410', motion: 'fall' })], { light: 'drama', color: '#2a1c08', accent: '#050302' }),

  scene('Física', 'fall-letters', 'Letras que caem', () => [s('text', { y: 2.6, finish: 'gloss', color: '#ffb224', accent: '#7a3d00', body: { ...falls, bounce: 0.45, start: 0.6 }, rz: 4 })], { floor: true, color: '#33415e', accent: '#0b0e16', camera: { move: 'still', distance: 8, height: 1.2 } }),
  scene('Física', 'fall-dominoes', 'Dominós', () => [s('box', { layout: 'row', count: 14, spread: 0.36, size: 1, sx: 0.16, sy: 1.1, sz: 0.55, y: -0.65, thick: 0.25, color: '#ffffff', accent: '#ffb224', body: falls }), s('sphere', { x: -4.4, y: 1.2, size: 0.6, finish: 'metal', color: '#ff5c5c', body: { ...falls, mass: 6 }, rules: [] }), s('mesh', { name: 'Rampa', x: -4.6, y: -0.35, sx: 2, sy: 0.08, sz: 1, rz: -32, finish: 'matte', color: '#4b5568', body: stays })],
    { floor: true, light: 'soft', color: '#cfe0f5', accent: '#8ea6c4', camera: { move: 'side', distance: 7, height: 1.6 } }),
  scene('Física', 'fall-balls', 'Bolas na tigela', () => [s('sphere', { layout: 'cloud', count: 40, size: 0.55, spread: 0.28, y: 4.2, finish: 'gloss', color: '#ff3e6c', accent: '#4fc9de', body: { ...falls, bounce: 0.6 } }), s('sphere', { size: 2.6, y: 0.6, finish: 'glass', color: '#dff2ff', modifiers: [mod('bisect', [1, 0.1, 1, 0]), mod('solidify', [0.05])], body: stays })],
    { floor: true, color: '#3b4256', accent: '#0c0e14', camera: { move: 'orbit', distance: 8.5, height: 2.6, speed: 0.5 } }),
  scene('Física', 'fall-jelly', 'Gelatinas', () => [s('mesh', { name: 'Gelatina', y: 1.6, rz: 30, rx: 20, size: 1.2, color: '#ff3e6c', surface: makeSurface({ rough: 0.12, clear: 1, velvet: 0.4 }), modifiers: [mod('bevel', [0.12, 2]), mod('subdivide', [2])], body: makeBody({ kind: 'soft', stiff: 0.35 }) }), s('sphere', { x: 1.9, y: 2.8, size: 0.9, color: '#35d0a5', surface: makeSurface({ rough: 0.12, clear: 1 }), body: makeBody({ kind: 'soft', stiff: 0.3 }) }), s('sphere', { x: -1.8, y: 3.4, size: 0.8, color: '#ffb224', surface: makeSurface({ rough: 0.12, clear: 1 }), body: makeBody({ kind: 'soft', stiff: 0.5 }) })],
    { floor: true, light: 'soft', color: '#ffe3d1', accent: '#f0a08a', camera: { move: 'still', distance: 7, height: 1 } }),
  scene('Física', 'cloth-flag', 'Bandeira ao vento', () => [s('mesh', { name: 'Pano', mesh: grid(36, 22, 3.4, 2), smooth: 180, media: [SLOT], color: '#e63946', accent: '#ffffff', surface: makeSurface({ rough: 0.7, velvet: 0.5 }), body: makeBody({ kind: 'cloth', pin: 'left', stiff: 0.85 }) }), s('cylinder', { x: -1.78, y: -0.9, sx: 0.09, sz: 0.09, sy: 3.6, finish: 'metal', color: '#d5dbe6' })],
    { backdrop: 'sky', wind: 9, sunHeight: 24, camera: { move: 'sway', distance: 7, height: 0.2 } }),
  scene('Física', 'cloth-reveal', 'Pano sobre o produto', () => [s('mesh', { name: 'Pano', mesh: grid(44, 44, 4, 4), rx: -90, y: 1.9, smooth: 180, color: '#7a1f3d', accent: '#ff8fab', surface: makeSurface({ rough: 0.55, velvet: 1 }), body: makeBody({ kind: 'cloth', pin: 'none', stiff: 0.5 }) }), s('torus', { size: 1.5, y: -0.2, rx: 90, thick: 0.35, finish: 'metal', color: '#ffc14d', body: stays })],
    { floor: true, light: 'drama', color: '#3a1420', accent: '#0a0305', camera: { move: 'orbit', speed: 0.5, distance: 7, height: 2 } }),

  scene('Modelagem', 'model-cut', 'Peça vazada', () => wire([s('box', { name: 'Bloco', size: 2, thick: 0.25, color: '#ffb224', surface: makeSurface({ rough: 0.3, clear: 0.6 }), motion: 'turn', modifiers: [mod('subdivide', [1, 0]), mod('boolean', [2], 'Bola'), mod('boolean', [0], 'Furo')] }), s('sphere', { name: 'Bola', size: 1.95, hidden: true, color: '#ffffff' }), s('cylinder', { name: 'Furo', rx: 90, size: 1.2, thick: 0.6, hidden: true })]),
    { ...fine, color: '#5b6a94', accent: '#1a2036', camera: { move: 'orbit', speed: 0.6, distance: 6, height: 1.4 } }),
  scene('Modelagem', 'model-growth', 'Esfera viva', () => [s('sphere', { size: 1.9, smooth: 60, color: '#ff5c5c', accent: '#ffd23f', surface: makeSurface({ rough: 0.35, texture: 'noise', scale: 2.2, blur: 0.6 }), modifiers: [mod('subdivide', [1]), mod('noise', [0.35, 1.4, 4, 0.35])] })], { light: 'soft', color: '#2a1c3f', accent: '#07040d', camera: { move: 'orbit', speed: 0.4 } }),
  scene('Modelagem', 'model-hair', 'Bola de pelos', () => [s('sphere', { size: 1.4, color: '#35d0a5', surface: makeSurface({ rough: 0.8, velvet: 0.6 }), motion: 'float', modifiers: [mod('hair', [3200, 0.45, 0.012, 0.35, 0.3, 0.6])] })], { floor: true, light: 'soft', color: '#ffe3d1', accent: '#f0a08a' }),
  scene('Modelagem', 'model-twist', 'Torre torcida', () => [s('box', { size: 1, thick: 0.25, y: 0.2, sy: 3, color: '#4fc9de', accent: '#114a57', surface: makeSurface({ rough: 0.2, metal: 0.8 }), smooth: 20, modifiers: [mod('subdivide', [4, 0]), { ...mod('twist', [0]), keys: [keys([0, 0], [4, 360]), []] }, mod('taper', [-0.5]), mod('wireframe', [0.02])] })], { floor: true, camera: { move: 'orbit', distance: 7, height: 1.4, speed: 0.5 } }),
  scene('Modelagem', 'model-explode', 'Explosão em pedaços', () => [s('sphere', { size: 1.8, smooth: 0, color: '#ffb224', finish: 'metal', modifiers: [mod('explode', [1.6, 0.8, 1.5, 4])] })], { light: 'drama', color: '#3b1a08', accent: '#070301', camera: { move: 'impact' } }),
  scene('Modelagem', 'model-build', 'Montagem em aramado', () => [s('torus', { size: 2, rx: 60, thick: 0.4, color: '#4fc9de', finish: 'glow', modifiers: [mod('build', [3, 0.2, 1]), mod('dots', [0.012])] })], { light: 'neon', color: '#071a24', accent: '#010406' }),
  scene('Modelagem', 'model-train', 'Trem na linha', () => wire([s('path', { name: 'Trilho', closed: true, thick: 0.1, finish: 'metal', color: '#8a94a8', mesh: { points: [[-3, 0, 0], [-1.5, 0.9, -2], [1.5, 0, -2], [3, 0.6, 0], [1.2, -0.4, 1.8], [-1.6, 0.4, 1.6]], faces: [] } }), ...[0, 1, 2, 3].map(i => s('round', { size: 0.5, thick: 0.2, sx: 1.4, color: i ? '#ffb224' : '#ff3e6c', rules: [rule('path', 'Trilho', [0.9 - i * 0.05, 0.15])] })), s('empty', { name: 'Alvo', rules: [rule('path', 'Trilho', [0.84, 0.15])] })]),
    { floor: true, light: 'sun', color: '#7fb4e8', accent: '#dfeefc', camera: { move: 'still', distance: 8, height: 2.6 } }),
  scene('Modelagem', 'model-forest', 'Colina com pedras', () => wire([s('mesh', { name: 'Colina', mesh: grid(24, 24, 9, 9), rx: -90, y: -1, smooth: 180, color: '#4d7c3a', accent: '#2c5226', surface: makeSurface({ rough: 0.95, texture: 'noise', scale: 2 }), modifiers: [mod('noise', [0.9, 0.35, 3]), mod('hair', [6000, 0.2, 0.01, 0.4, 0.2, 1]), mod('scatter', [40, 0.35, 0.7, 3], 'Pedra')] }), s('gem', { name: 'Pedra', hidden: true })]),
    { backdrop: 'sky', sunHeight: 14, fog: 0.05, camera: { move: 'orbit', distance: 8, height: 1.6, speed: 0.3 } }),

  scene('Materiais', 'surface-gallery', 'Galeria de materiais', () => (['marble', 'wood', 'bricks', 'rust', 'leather', 'weave', 'cells', 'cracks', 'checker'] as const).map((texture, i) => s('sphere', { x: (i % 3 - 1) * 1.7, y: (1 - Math.floor(i / 3)) * 1.6 + 0.5, size: 1.1, color: ['#f2efe8', '#a8713f', '#b4553c', '#8b939e', '#5b3420', '#2f6db3', '#ff5c5c', '#c9ccd3', '#ffffff'][i], accent: ['#3b3f4a', '#5a3418', '#d9d2c5', '#a4501f', '#2a160c', '#16365c', '#3a0a1a', '#1c1f26', '#16181d'][i], surface: makeSurface({ rough: [0.12, 0.5, 0.9, 0.55, 0.5, 0.8, 0.3, 0.7, 0.15][i], metal: texture === 'rust' ? 0.5 : 0, clear: texture === 'marble' ? 0.8 : 0, texture, scale: [2, 2.4, 4, 2, 7, 9, 4, 3, 5][i], bump: [0, 0.2, 0.8, 0.6, 0.8, 0.6, 0.6, 1, 0][i], blur: 0.2 }), motion: 'spin', speed: 0.4 })),
    { light: 'studio', color: '#3b4256', accent: '#0c0e14', camera: { move: 'still', distance: 8 } }),
  scene('Materiais', 'surface-glass', 'Vidro e luz', () => [s('knot', { size: 1.5, color: '#bfe8ff', surface: makeSurface({ rough: 0.02, glass: 1, ior: 1.5 }), motion: 'spin', speed: 0.5 }), s('sphere', { x: 2.4, y: 0.8, z: -1.5, size: 0.9, color: '#ffd1f0', surface: makeSurface({ rough: 0.1, rainbow: 1, metal: 0.6 }) }), s('lamp', { x: -3, y: 2.5, z: 2, color: '#ff8a3d' })], { ...fine, samples: 8, color: '#5b6a94', accent: '#1a2036', camera: { move: 'sway' } }),
  scene('Materiais', 'surface-focus', 'Foco de cinema', () => wire([s('sphere', { layout: 'depth', count: 9, x: -1.1, z: 1.6, size: 0.9, finish: 'gloss', color: '#ffb224', accent: '#ff3e6c' }), s('empty', { name: 'Ponto de foco', x: -1, z: 1.5, keys: { z: keys([0.5, 1.5], [4, -9]) } })]),
    { ...fine, color: '#5b6a94', accent: '#1a2036', camera: { move: 'free', x: 1.4, y: 0.7, z: 5.4, tx: -0.6, tz: -3, blur: 0.5, keys: { focus: keys([0.5, 4.2], [4, 15]) } } }),
  scene('Materiais', 'surface-dawn', 'Nascer do sol', () => [s('terrain', { color: '#6b5a4a', finish: 'matte', motion: 'none', amount: 1.1 }), s('ocean', { color: '#1c4f6b', y: 0.4 })], { backdrop: 'sky', sunHeight: 7, sunTurn: 150, fog: 0.04, camera: { move: 'crane', distance: 8, height: 1.4, speed: 0.6 } }),
];

/** Troca `SLOT` pelas mídias dadas e o texto de exemplo pelo escolhido. */
export function fillScene(scene: Scene3D, media: string[], text?: string): Scene3D {
  const filled = structuredClone(scene);
  for (const x of filled.solids) {
    x.media = x.media.flatMap(m => m === SLOT ? media : [m]);
    if (x.kind === 'text' && text && x.text === 'FLIPCUT') x.text = text;
  }
  return filled;
}
export const sceneById = (id: string) => SCENES.find(x => x.id === id) ?? null;
