import { familyOf } from './fonts';
import * as T from 'three';
import { RoomEnvironment } from 'three/examples/jsm/environments/RoomEnvironment.js';
import { clone as cloneModel } from 'three/examples/jsm/utils/SkeletonUtils.js';
import { RoundedBoxGeometry } from 'three/examples/jsm/geometries/RoundedBoxGeometry.js';
import { screenKey, type Layer } from '../core/plan';
import { HAS_SCREEN, isHyper, mediaOfScene, type Finish, type Light, type Scene3D, type Solid } from '../core/scene';
import type { Frame, FrameProvider, SceneSource } from './renderer';
import { readModel, type Model } from './models';
import { hyperSolid } from './hyper';
import { SIMULATIONS } from './simulations';
import { shapesOf, simplify, trace } from './outline';

const TAU = Math.PI * 2;
const KEPT_SCENES = 4;
const FONT = familyOf('sans');
const GLYPH = 120; // altura, em pixels, em que cada letra é desenhada antes de ganhar volume
export type ModelProvider = (id: string) => Blob | null;

/** Sorteio com semente: a mesma cena sai igual em todos os quadros e em todos os computadores. */
const chance = (i: number, k: number) => { const s = Math.sin(i * 127.1 + k * 311.7) * 43758.5453; return s - Math.floor(s); };
const ease = (k: number) => 1 - (1 - Math.min(1, Math.max(0, k))) ** 3;
const overshoot = (k: number) => { const x = Math.min(1, Math.max(0, k)) - 1; return 1 + 2.7 * x ** 3 + 1.7 * x ** 2; };

const LIGHTING: Record<Light, { key: string; keyPower: number; from: [number, number, number]; rim: string; rimPower: number; room: number }> = {
  studio: { key: '#ffffff', keyPower: 2.4, from: [3, 5, 5], rim: '#bcd4ff', rimPower: 1.6, room: 0.55 },
  sun: { key: '#fff1d6', keyPower: 3.6, from: [5, 6, 3], rim: '#8fc4ff', rimPower: 0.8, room: 0.6 },
  sunset: { key: '#ff9a55', keyPower: 3.4, from: [6, 1.6, 2], rim: '#7a5cff', rimPower: 2, room: 0.35 },
  neon: { key: '#ff3ea5', keyPower: 3.2, from: [-5, 2, 4], rim: '#21d4fd', rimPower: 4.2, room: 0.25 },
  drama: { key: '#ffffff', keyPower: 4.6, from: [-4, 6, 1], rim: '#ffb224', rimPower: 1.4, room: 0.35 },
  soft: { key: '#ffffff', keyPower: 1.3, from: [1, 6, 4], rim: '#ffffff', rimPower: 0.5, room: 0.6 },
  night: { key: '#6f8dff', keyPower: 1.8, from: [-3, 5, 2], rim: '#c3d0ff', rimPower: 1.4, room: 0.3 },
  stage: { key: '#fff4e0', keyPower: 4, from: [0, 7, 3], rim: '#a23bff', rimPower: 3.6, room: 0.2 },
};

interface Item { object: T.Object3D; home: T.Vector3; turn: T.Euler; size: number; index: number; total: number }
interface Group { solid: Solid; items: Item[]; instanced: T.InstancedMesh | null; animate?: (t: number) => void }
/** Largura máxima de um texto, em unidades da cena. */
const TEXT_WIDTH = 5.2;
interface Built { key: string; scene: T.Scene; groups: Group[]; screens: Map<string, { texture: T.Texture; width: number; height: number; fit: ((ratio: number) => void)[] }>; used: number; dispose(): void }

/** Desenha as cenas 3D dos clipes. Tudo depende só da cena e do tempo, nunca do quadro anterior. */
export class Stage3D implements SceneSource {
  private canvas = new OffscreenCanvas(16, 16);
  private gl: T.WebGLRenderer;
  private room: T.Texture;
  private camera = new T.PerspectiveCamera(35, 1, 0.05, 400);
  private built = new Map<string, Built>();
  private glyphs = new Map<string, T.BufferGeometry>();
  private turn = 0;

  private constructor(private models: Map<string, Model>) {
    this.gl = new T.WebGLRenderer({ canvas: this.canvas as unknown as HTMLCanvasElement, alpha: true, antialias: true, powerPreference: 'high-performance' });
    this.gl.toneMapping = T.NeutralToneMapping;
    this.gl.shadowMap.enabled = true;
    this.gl.shadowMap.type = T.PCFShadowMap;
    this.gl.setPixelRatio(1);
    const pmrem = new T.PMREMGenerator(this.gl);
    this.room = pmrem.fromScene(new RoomEnvironment(), 0.04).texture;
    pmrem.dispose();
  }

  static async create(scenes: Scene3D[], modelOf: ModelProvider) {
    const stage = new Stage3D(new Map());
    await stage.prepare(scenes, modelOf);
    return stage;
  }

  /** Abre os modelos importados que ainda não estão prontos. */
  async prepare(scenes: Scene3D[], modelOf: ModelProvider) {
    const ids = new Set(scenes.flatMap(s => s.solids.filter(x => x.kind === 'model').flatMap(x => x.media.slice(0, 1))));
    for (const id of ids) {
      const file = this.models.has(id) ? null : modelOf(id);
      if (file) this.models.set(id, await readModel(file));
    }
  }

  /** Animações gravadas dentro de um modelo importado. */
  actionsOf(id: string) { return this.models.get(id)?.clips.map(c => c.name) ?? []; }

  dispose() {
    for (const b of this.built.values()) b.dispose();
    for (const g of this.glyphs.values()) g.dispose();
    this.room.dispose();
    this.gl.dispose();
    this.gl.forceContextLoss();
  }

  draw(l: Layer, width: number, height: number, frameOf: FrameProvider): Frame | null {
    const scene = l.side.scene!;
    if (this.canvas.width !== width || this.canvas.height !== height) this.gl.setSize(width, height, false);
    const built = this.sceneFor(l.clip.id, scene);
    for (const [id, screen] of built.screens) {
      const frame = frameOf({ ...l, clip: { ...l.clip, id: screenKey(l.clip.id, id) }, media: { id, kind: 'image' } as Layer['media'] });
      if (frame) this.show(screen, frame);
    }
    this.move(built, l.local, l.side.duration);
    this.aim(scene, l.local, l.side.duration, width / height);
    this.gl.toneMappingExposure = scene.brightness;
    this.gl.render(built.scene, this.camera);
    return { image: this.canvas, width, height };
  }

  private sceneFor(clipId: string, scene: Scene3D): Built {
    const key = JSON.stringify(scene) + scene.solids.map(s => s.kind === 'model' && this.models.has(s.media[0]) ? 1 : 0);
    let built = this.built.get(clipId);
    if (built?.key !== key) {
      built?.dispose();
      built = this.build(scene, key);
      this.built.delete(clipId);
      this.built.set(clipId, built);
      if (this.built.size > KEPT_SCENES) {
        const [oldest] = [...this.built.entries()].sort((a, b) => a[1].used - b[1].used)[0];
        this.built.get(oldest)!.dispose();
        this.built.delete(oldest);
      }
    }
    built.used = ++this.turn;
    return built;
  }

  private show(screen: { texture: T.Texture; width: number; height: number; fit: ((ratio: number) => void)[] }, frame: Frame) {
    const { texture } = screen;
    if (screen.width !== frame.width || screen.height !== frame.height) {
      texture.dispose(); // o tamanho reservado na placa de vídeo não pode mudar
      screen.width = frame.width; screen.height = frame.height;
      for (const fit of screen.fit) fit(frame.width / frame.height);
    }
    // O three lê width/height, que num <video> são o tamanho na página, e não o da imagem.
    if (typeof HTMLVideoElement !== 'undefined' && frame.image instanceof HTMLVideoElement) { frame.image.width = frame.image.videoWidth; frame.image.height = frame.image.videoHeight; }
    texture.image = frame.image;
    texture.needsUpdate = true;
  }

  // Montagem

  private build(scene: Scene3D, key: string): Built {
    const world = new T.Scene();
    const trash: { dispose(): void }[] = [];
    const screens: Built['screens'] = new Map();
    for (const id of mediaOfScene(scene)) if (!this.models.has(id)) {
      const texture = new T.Texture();
      texture.colorSpace = T.SRGBColorSpace;
      // As imagens chegam com o topo primeiro, de qualquer origem; quem inverte é o mapeamento.
      texture.flipY = false;
      texture.generateMipmaps = false;
      texture.minFilter = T.LinearFilter;
      screens.set(id, { texture, width: 0, height: 0, fit: [] });
      trash.push(texture);
    }
    this.lighting(world, scene, trash);
    const groups = scene.solids.map(s => this.group(world, s, screens, trash));
    return { key, scene: world, groups, screens, used: 0, dispose: () => { for (const x of trash) x.dispose(); this.gl.renderLists.dispose(); } };
  }

  private lighting(world: T.Scene, scene: Scene3D, trash: { dispose(): void }[]) {
    const light = LIGHTING[scene.light];
    world.environment = this.room;
    world.environmentIntensity = light.room;
    const key = new T.DirectionalLight(light.key, light.keyPower), rim = new T.DirectionalLight(light.rim, light.rimPower);
    key.position.set(...light.from).multiplyScalar(2);
    rim.position.set(-light.from[0] * 1.5, light.from[1] * 0.6, -6);
    key.castShadow = true;
    key.shadow.mapSize.set(1024, 1024);
    Object.assign(key.shadow.camera, { left: -9, right: 9, top: 9, bottom: -9, near: 0.5, far: 40 });
    key.shadow.bias = -0.0008; key.shadow.normalBias = 0.03;
    world.add(key, rim);
    trash.push(key, rim);
    if (scene.fog) world.fog = new T.FogExp2(scene.backdrop === 'none' ? '#000000' : scene.accent, scene.fog * 0.16);
    if (scene.backdrop === 'color') world.background = new T.Color(scene.color);
    if (scene.backdrop === 'gradient' || scene.backdrop === 'stars') {
      const texture = backdrop(scene.color, scene.accent, scene.backdrop === 'stars');
      world.background = texture;
      trash.push(texture);
    }
    if (scene.floor) {
      // A borda some aos poucos: o chão se junta ao fundo sem uma linha no horizonte.
      const geometry = new T.CircleGeometry(16, 64), fade = spot(), material = scene.backdrop === 'none' ? new T.ShadowMaterial({ opacity: 0.4 })
        : new T.MeshStandardMaterial({ color: scene.accent, roughness: 0.45, metalness: 0.2, map: fade, transparent: true });
      const floor = new T.Mesh(geometry, material);
      floor.rotation.x = -Math.PI / 2; floor.position.y = -1.2; floor.receiveShadow = true;
      world.add(floor);
      trash.push(geometry, material, fade);
    }
  }

  private group(world: T.Scene, s: Solid, screens: Built['screens'], trash: { dispose(): void }[]): Group {
    const root = new T.Group();
    root.position.set(s.x, s.y, s.z);
    if (TURNS_TOGETHER.has(s.layout)) root.rotation.set(...turnOf(s));
    world.add(root);
    const special = isHyper(s.kind) ? hyperSolid({ ...s, kind: s.kind }, (color, accent) => materialOf(s.finish, color, accent), trash) : (SPECIAL[s.kind] ?? SIMULATIONS[s.kind])?.(s, trash);
    if (special) { if (isHyper(s.kind)) special.object.rotation.set(...turnOf(s)); special.object.scale.setScalar(s.size); root.add(special.object); return { solid: s, items: [], instanced: null, animate: special.animate }; }
    if (s.kind === 'text') return this.text(root, s, trash);

    const total = s.layout === 'single' ? 1 : s.count;
    const pictures = HAS_SCREEN.has(s.kind) ? s.media.map(id => screens.get(id)).filter(x => !!x) : [];
    const homes = Array.from({ length: total }, (_, i) => home(s, i, total));
    if (total > 1 && !pictures.length && INSTANCED.has(s.kind)) {
      const geometry = geometryOf(s), material = materialOf(s.finish, '#ffffff', s.accent);
      trash.push(geometry, material);
      const mesh = new T.InstancedMesh(geometry, material, total);
      mesh.castShadow = mesh.receiveShadow = true; mesh.frustumCulled = false;
      const [a, b] = [new T.Color(s.color), new T.Color(s.accent)];
      homes.forEach((_, i) => mesh.setColorAt(i, a.clone().lerp(b, chance(i, 9))));
      root.add(mesh);
      trash.push(mesh);
      return { solid: s, instanced: mesh, items: homes.map((h, index) => ({ object: new T.Object3D(), ...h, size: s.size, index, total })) };
    }
    const items = homes.map((h, index) => {
      const object = this.solid(s, index, pictures.length ? pictures[index % pictures.length] : undefined, trash);
      root.add(object);
      return { object, ...h, size: s.size, index, total };
    });
    const model = s.kind === 'model' ? this.models.get(s.media[0]) : null, clip = model?.clips.find(c => c.name === s.action) ?? model?.clips[0];
    if (!clip) return { solid: s, items, instanced: null };
    const mixers = items.map(({ object }) => { const mixer = new T.AnimationMixer(object); mixer.clipAction(clip).play(); return mixer; });
    // Cópias começam em momentos diferentes, para uma multidão não marchar igual.
    return { solid: s, items, instanced: null, animate: t => mixers.forEach((m, i) => m.setTime(Math.max(0, t) + chance(i, 12) * (i ? clip.duration : 0))) };
  }

  private solid(s: Solid, index: number, picture: { texture: T.Texture; fit: ((ratio: number) => void)[] } | undefined, trash: { dispose(): void }[]): T.Object3D {
    if (s.kind === 'model') {
      const model = this.models.get(s.media[0]);
      return model ? cloneModel(model.object) : shaded(new T.Mesh(new T.BoxGeometry(1, 1, 1), new T.MeshBasicMaterial({ wireframe: true, color: s.color })), trash);
    }
    const color = index % 2 ? s.accent : s.color;
    const screen = picture && screenMaterial(picture.texture);
    if (screen) trash.push(screen);
    if (DEVICES.has(s.kind)) return device(s, color, screen, picture?.fit, trash);
    const mesh = shaded(new T.Mesh(geometryOf(s), materialOf(s.finish, color, s.accent)), trash);
    if (screen) {
      flipUv(mesh.geometry);
      (mesh as T.Mesh).material = s.kind === 'cylinder' || s.kind === 'coin' ? (s.kind === 'coin' ? [mesh.material, screen, screen] : [screen, mesh.material, mesh.material]) : screen;
      if (s.kind === 'screen' || s.kind === 'card') picture.fit.push(ratio => { const w = Math.min(1.9, Math.sqrt(ratio) * 1.35); mesh.scale.set(w / 1.6, w / ratio, 1); });
    }
    const holder = new T.Group(); // o movimento mexe no suporte; a proporção da imagem fica na peça
    holder.add(mesh);
    return holder;
  }

  /** Cada letra vira uma peça, para poder se mover sozinha. */
  private text(root: T.Group, s: Solid, trash: { dispose(): void }[]): Group {
    const lines = s.text.slice(0, 200).split('\n');
    const material = materialOf(s.finish, s.color, s.accent), sideMaterial = materialOf(s.finish === 'glow' ? 'gloss' : s.finish, s.accent, s.color);
    trash.push(material, sideMaterial);
    const items: Item[] = [];
    const measure = new OffscreenCanvas(8, 8).getContext('2d')!;
    measure.font = `${GLYPH}px ${FONT}`;
    const letters = lines.map(line => [...new Intl.Segmenter().segment(line)].map(x => x.segment));
    const widths = letters.map(l => measure.measureText(l.join('')).width / GLYPH);
    // Frases longas encolhem para caber na largura da cena.
    const size = s.size * Math.min(1, TEXT_WIDTH / (Math.max(...widths, 0.1) * s.size));
    const total = letters.flat().filter(c => c.trim()).length;
    letters.forEach((line, row) => {
      const width = widths[row];
      line.forEach((letter, i) => {
        if (!letter.trim()) return;
        const before = measure.measureText(line.slice(0, i + 1).join('')).width / GLYPH - measure.measureText(letter).width / GLYPH / 2;
        const object = new T.Mesh(this.glyph(letter, s.thick), [material, sideMaterial]);
        object.castShadow = object.receiveShadow = true;
        root.add(object);
        items.push({ object, home: new T.Vector3((before - width / 2) * size, ((lines.length - 1) / 2 - row) * size * 1.12, 0), turn: new T.Euler(), size, index: items.length, total });
      });
    });
    return { solid: s, items, instanced: null };
  }

  private glyph(letter: string, thick: number) {
    const key = `${letter}|${thick.toFixed(2)}`;
    let geometry = this.glyphs.get(key);
    if (!geometry) {
      const side = GLYPH * 2, canvas = new OffscreenCanvas(side, side), g = canvas.getContext('2d', { willReadFrequently: true })!;
      g.font = `${GLYPH}px ${FONT}`; g.textAlign = 'center'; g.textBaseline = 'middle';
      g.fillText(letter, side / 2, side / 2);
      const { data } = g.getImageData(0, 0, side, side);
      const shapes = shapesOf(trace((x, y) => data[(y * side + x) * 4 + 3] / 255, side, side).map(l => simplify(l, 0.28))).map(({ outer, holes }) => {
        const to = ([x, y]: [number, number]) => new T.Vector2((x + 0.5 - side / 2) / GLYPH, (side / 2 - y - 0.5) / GLYPH);
        const shape = new T.Shape(outer.map(to));
        shape.holes.push(...holes.map(h => new T.Path(h.map(to))));
        return shape;
      });
      geometry = new T.ExtrudeGeometry(shapes, { depth: thick, bevelEnabled: true, bevelThickness: 0.025, bevelSize: 0.014, bevelSegments: 2, curveSegments: 1 });
      geometry.translate(0, 0, -thick / 2);
      this.glyphs.set(key, geometry);
    }
    return geometry;
  }

  // Movimento

  private move(b: Built, t: number, duration: number) {
    for (const g of b.groups) {
      g.animate?.(t * g.solid.speed);
      for (const item of g.items) pose(g.solid, item, t, duration);
      if (g.instanced) {
        for (const { object, index } of g.items) { object.updateMatrix(); g.instanced.setMatrixAt(index, object.matrix); }
        g.instanced.instanceMatrix.needsUpdate = true;
      }
    }
  }

  private aim({ camera: c }: Scene3D, t: number, duration: number, aspect: number) {
    const k = duration ? t / duration : 0, s = t * c.speed, { camera } = this;
    let [x, y, z] = [0, c.height, c.distance];
    const target = new T.Vector3();
    const around = (angle: number, r = c.distance) => { x = Math.sin(angle) * r; z = Math.cos(angle) * r; };
    /** Tremor suave: soma de ondas que nunca se repetem do mesmo jeito. */
    const shake = (power: number, rate: number) => {
      const wave = (i: number) => Math.sin(s * rate * (1.7 + i * 0.31) + i * 2.4) * 0.6 + Math.sin(s * rate * (3.1 + i * 0.23) + i * 5.1) * 0.4;
      x += wave(1) * power * 1.6; y += wave(2) * power * 1.6; target.set(wave(3) * power, wave(4) * power, 0);
    };
    switch (c.move) {
      case 'orbit': around(s * 0.5); break;
      case 'sway': around(Math.sin(s * 0.7) * 0.32); y += Math.sin(s * 0.45) * 0.25; break;
      case 'push': z = c.distance * (1.6 - 0.8 * ease(k * c.speed)); break;
      case 'pull': z = c.distance * (0.7 + 0.9 * ease(k * c.speed)); break;
      case 'crane': y += (ease(k * c.speed) - 0.5) * c.distance * 0.9; break;
      case 'dive': y += (1 - ease(k * c.speed)) * c.distance * 1.1; break;
      case 'fly': z = c.distance - s * 2.2; target.z = z - 5; target.y = c.height * 0.6; break;
      case 'side': x = (k * c.speed - 0.5) * c.distance * 1.1; target.x = x * 0.55; break;
      case 'reveal': around((1 - ease(k * 1.6 * c.speed)) * 2.4, c.distance * (1.35 - 0.35 * ease(k * 1.6 * c.speed))); break;
      case 'handheld': shake(0.05, 0.9); break;
      case 'impact': z = c.distance * (1 + 0.06 * Math.exp(-s * 3)); shake(0.34 * Math.exp(-s * 1.9) + 0.012, 11); break;
      case 'bullet': around(-0.9 + ease(k * c.speed) * 2.4, c.distance * (1 - 0.18 * Math.sin(Math.min(1, k * c.speed) * Math.PI))); break;
      case 'whip': around((1 - ease(k * 4 * c.speed)) * -2.6 + s * 0.05); break;
      default: break;
    }
    camera.position.set(x, y, z);
    camera.lookAt(target);
    // Em telas em pé a câmera se afasta, para a cena continuar cabendo na largura.
    camera.fov = T.MathUtils.radToDeg(2 * Math.atan(Math.tan(T.MathUtils.degToRad(17.5)) / c.zoom * Math.max(1, 1.45 / aspect)));
    camera.aspect = aspect;
    camera.updateProjectionMatrix();
  }
}

const INSTANCED = new Set<Solid['kind']>(['box', 'round', 'sphere', 'cylinder', 'cone', 'torus', 'knot', 'gem', 'capsule', 'star', 'heart', 'arrow', 'coin', 'spring', 'building']);
const DEVICES = new Set<Solid['kind']>(['phone', 'laptop', 'tv', 'frame', 'podium']);

/** Nestes arranjos a rotação gira o conjunto; nos outros, cada peça. */
const TURNS_TOGETHER = new Set<Solid['layout']>(['single', 'grid', 'ring', 'globe', 'helix']);
const turnOf = (s: Solid): [number, number, number] => [s.rx * Math.PI / 180, s.ry * Math.PI / 180, s.rz * Math.PI / 180];

function shaded<M extends T.Mesh>(mesh: M, trash: { dispose(): void }[]) {
  mesh.castShadow = mesh.receiveShadow = true;
  trash.push(mesh.geometry, ...[mesh.material].flat());
  return mesh;
}

/** Lugar de cada peça quando há várias. */
function home(s: Solid, i: number, n: number): { home: T.Vector3; turn: T.Euler } {
  const gap = 1.35 * s.spread * Math.max(0.2, s.size), at = new T.Vector3(), turn = new T.Euler(...(TURNS_TOGETHER.has(s.layout) ? [0, 0, 0] as const : turnOf(s))), angle = i / n * TAU;
  switch (s.layout) {
    case 'row': at.x = (i - (n - 1) / 2) * gap; break;
    case 'stack': at.y = (i - (n - 1) / 2) * gap * 0.8; break;
    case 'depth': at.z = -i * gap * 1.6; break;
    case 'grid': {
      const columns = Math.ceil(Math.sqrt(n * 1.6)), rows = Math.ceil(n / columns);
      at.set((i % columns - (columns - 1) / 2) * gap, ((rows - 1) / 2 - Math.floor(i / columns)) * gap * 0.78, 0);
      if (s.kind === 'building') at.set(at.x, 0, at.y);
      break;
    }
    case 'ring': { const r = Math.max(gap, gap * n / TAU); at.set(Math.sin(angle) * r, 0, Math.cos(angle) * r); turn.y = angle; break; }
    case 'globe': {
      const y = 1 - (i + 0.5) / n * 2, r = Math.sqrt(1 - y * y), a = i * 2.39996, size = 1.6 * s.spread * Math.sqrt(n) * 0.35;
      at.set(Math.cos(a) * r, y, Math.sin(a) * r).multiplyScalar(size);
      turn.set(-Math.asin(y), Math.atan2(at.x, at.z), 0, 'YXZ');
      break;
    }
    case 'helix': { const a = i * 0.55, r = 1.7 * s.spread; at.set(Math.sin(a) * r, (i / Math.max(1, n - 1) - 0.5) * 4.2, Math.cos(a) * r); turn.y = a; break; }
    case 'cloud': {
      at.set((chance(i, 1) - 0.5) * 11, (chance(i, 2) - 0.5) * 7, (chance(i, 3) - 0.7) * 9).multiplyScalar(s.spread);
      turn.set(chance(i, 4) * TAU, chance(i, 5) * TAU, 0);
      break;
    }
    default: break;
  }
  return { home: at, turn };
}

function pose(s: Solid, { object: o, home: h, turn, size, index: i, total }: Item, t: number, duration: number) {
  const m = s.motion, time = t * s.speed, a = s.amount, late = total > 1 ? i / total : 0, phase = s.layout === 'single' ? 0 : i * 0.9;
  const enter = (time - late * Math.min(1.2, total * 0.12)) / 0.8;
  // Peças que entram também saem, a menos que a cena seja curta demais para as duas coisas.
  let [x, y, z, scale] = [h.x, h.y, h.z, size], [rx, ry, rz] = [turn.x, turn.y, turn.z];
  switch (m) {
    case 'spin': ry += time * 1.1 * a + phase * 0.2; break;
    case 'turn': ry += Math.sin(time * 1.2 + phase * 0.3) * 0.55 * a; break;
    case 'float': y += Math.sin(time * 1.4 + phase) * 0.16 * a; rx += Math.sin(time * 0.9 + phase) * 0.1 * a; ry += Math.cos(time * 0.7 + phase) * 0.22 * a; break;
    case 'pulse': scale *= 1 + Math.sin(time * 5 + phase) * 0.09 * a; break;
    case 'bounce': y += Math.abs(Math.sin(time * 2.6 + phase * 0.5)) * 0.75 * a; break;
    case 'orbit': { const angle = time * 0.6 * a, c = Math.cos(angle), n = Math.sin(angle); [x, z] = [x * c + z * n, z * c - x * n]; ry += angle; break; }
    case 'tumble': rx += time * (0.6 + chance(i, 6)) * a; ry += time * (0.5 + chance(i, 7)) * a; break;
    case 'wave': y += Math.sin(time * 2.6 - i * 0.55) * 0.28 * a; rz += Math.cos(time * 2.6 - i * 0.55) * 0.08 * a; break;
    case 'rise': case 'fall': {
      const span = 9 * s.spread, way = m === 'rise' ? 1 : -1;
      y = ((h.y + way * time * (0.5 + chance(i, 8) * 0.8) * a + span / 2) % span + span) % span - span / 2;
      rx += time * (0.5 + chance(i, 6)); rz += time * (0.3 + chance(i, 7));
      break;
    }
    case 'drop': y += (1 - overshoot(enter)) * 5 * a; if (enter <= 0) scale = 0; break;
    case 'grow': scale *= Math.max(0, overshoot(enter)); break;
    case 'flip': ry += (1 - ease(enter)) * Math.PI * a; rx += (1 - ease(enter)) * 1.2 * a; scale *= ease(enter * 2); break;
    case 'gather': { const away = (1 - ease(enter * 0.7)) * a; x += (chance(i, 1) - 0.5) * 12 * away; y += (chance(i, 2) - 0.5) * 9 * away; z += (chance(i, 3) - 0.2) * 9 * away; rx += away * 5 * chance(i, 4); ry += away * 6 * chance(i, 5); break; }
    case 'slide': x += (1 - ease(enter)) * 9 * a; break;
    default: break;
  }
  if ((m === 'drop' || m === 'grow' || m === 'flip' || m === 'gather' || m === 'slide') && duration > 2.5) scale *= 1 - ease((t - duration + 0.45) / 0.45) ;
  o.position.set(x, y, z);
  o.rotation.set(rx, ry, rz, turn.order);
  o.scale.setScalar(Math.max(1e-4, scale));
  if (s.kind === 'building') o.scale.y *= (0.5 + chance(i, 3) ** 2 * 3.5) * s.thick * 4;
}

function materialOf(finish: Finish, color: string, accent: string): T.Material {
  switch (finish) {
    case 'matte': return new T.MeshStandardMaterial({ color, roughness: 0.92, metalness: 0 });
    case 'metal': return new T.MeshStandardMaterial({ color, roughness: 0.28, metalness: 1 });
    case 'chrome': return new T.MeshStandardMaterial({ color: new T.Color(color).lerp(new T.Color('#ffffff'), 0.6), roughness: 0.05, metalness: 1, envMapIntensity: 1.6 });
    case 'glass': return new T.MeshPhysicalMaterial({ color, roughness: 0.05, metalness: 0, transparent: true, opacity: 0.42, clearcoat: 1, envMapIntensity: 1.8, side: T.DoubleSide, depthWrite: false });
    case 'glow': return new T.MeshStandardMaterial({ color: '#000000', emissive: color, emissiveIntensity: 1, roughness: 0.5 });
    case 'toon': return new T.MeshToonMaterial({ color });
    case 'wire': return new T.MeshBasicMaterial({ color, wireframe: true });
    default: return new T.MeshPhysicalMaterial({ color, roughness: 0.38, metalness: 0, clearcoat: 0.5, clearcoatRoughness: 0.2, sheenColor: new T.Color(accent) });
  }
}
const screenMaterial = (map: T.Texture) => new T.MeshBasicMaterial({ map, toneMapped: false, side: T.DoubleSide });

/** As imagens têm o topo primeiro, ao contrário das coordenadas do three.js. */
function flipUv(geometry: T.BufferGeometry) {
  const uv = geometry.getAttribute('uv');
  for (let i = 0; i < uv.count; i++) uv.setY(i, 1 - uv.getY(i));
}

function flat(points: (shape: T.Shape) => void, thick: number) {
  const shape = new T.Shape();
  points(shape);
  const g = new T.ExtrudeGeometry(shape, { depth: thick, bevelEnabled: true, bevelThickness: 0.05, bevelSize: 0.04, bevelSegments: 4, curveSegments: 28 });
  g.center();
  return g;
}
const star = (s: T.Shape) => { for (let i = 0; i < 10; i++) { const r = i % 2 ? 0.32 : 0.75, a = i / 10 * TAU + Math.PI / 2; s[i ? 'lineTo' : 'moveTo'](Math.cos(a) * r, Math.sin(a) * r); } s.closePath(); };
const heart = (s: T.Shape) => { s.moveTo(0, -0.7); s.bezierCurveTo(-0.95, -0.05, -0.8, 0.65, -0.36, 0.65); s.bezierCurveTo(-0.12, 0.65, 0, 0.45, 0, 0.32); s.bezierCurveTo(0, 0.45, 0.12, 0.65, 0.36, 0.65); s.bezierCurveTo(0.8, 0.65, 0.95, -0.05, 0, -0.7); };
const arrow = (s: T.Shape) => { s.moveTo(-0.75, 0.18); s.lineTo(0.1, 0.18); s.lineTo(0.1, 0.5); s.lineTo(0.78, 0); s.lineTo(0.1, -0.5); s.lineTo(0.1, -0.18); s.lineTo(-0.75, -0.18); s.closePath(); };

class Coil extends T.Curve<T.Vector3> {
  override getPoint(t: number, out = new T.Vector3()) { const a = t * TAU * 5; return out.set(Math.cos(a) * 0.5, (t - 0.5) * 1.6, Math.sin(a) * 0.5); }
}

function geometryOf(s: Solid): T.BufferGeometry {
  switch (s.kind) {
    case 'round': return new RoundedBoxGeometry(1, 1, Math.max(0.1, s.thick * 4), 5, 0.12);
    case 'sphere': return new T.SphereGeometry(0.65, 48, 32);
    case 'cylinder': return new T.CylinderGeometry(0.55, 0.55, Math.max(0.1, s.thick * 4.4), 56);
    case 'cone': return new T.ConeGeometry(0.6, 1.2, 48);
    case 'torus': return new T.TorusGeometry(0.55, 0.03 + s.thick * 0.6, 28, 72);
    case 'knot': return new T.TorusKnotGeometry(0.5, 0.08 + s.thick * 0.35, 160, 20);
    case 'gem': return new T.OctahedronGeometry(0.75, 0);
    case 'capsule': return new T.CapsuleGeometry(0.35, 0.7, 10, 28);
    case 'star': return flat(star, s.thick);
    case 'heart': return flat(heart, s.thick);
    case 'arrow': return flat(arrow, s.thick);
    case 'coin': return new T.CylinderGeometry(0.65, 0.65, 0.05 + s.thick * 0.3, 64).rotateX(Math.PI / 2).rotateZ(-Math.PI / 2);
    case 'spring': return new T.TubeGeometry(new Coil(), 180, 0.05 + s.thick * 0.2, 12);
    case 'building': return new T.BoxGeometry(0.8, 1, 0.8).translate(0, 0.5, 0);
    case 'screen': return new T.PlaneGeometry(1.6, 1);
    case 'card': return new T.PlaneGeometry(1.6, 1);
    default: return new T.BoxGeometry(1, s.kind === 'box' ? Math.max(0.05, s.thick * 4) : 1, 1);
  }
}

/** Aparelhos: moldura com a imagem encaixada na tela. */
function device(s: Solid, color: string, screen: T.Material | undefined, fits: ((ratio: number) => void)[] | undefined, trash: { dispose(): void }[]) {
  const group = new T.Group(), body = materialOf(s.finish, color, s.accent), glass = screen ?? new T.MeshBasicMaterial({ color: '#0b0d12' });
  trash.push(body, glass);
  const add = (geometry: T.BufferGeometry, material: T.Material, x = 0, y = 0, z = 0) => {
    const mesh = new T.Mesh(geometry, material);
    mesh.position.set(x, y, z); mesh.castShadow = mesh.receiveShadow = true;
    group.add(mesh); trash.push(geometry);
    return mesh;
  };
  /** Corta as sobras da imagem para ela cobrir a tela sem deformar. */
  const panel = (w: number, h: number, x: number, y: number, z: number, radius = 0.02) => {
    const shape = new T.Shape(), r = Math.min(radius, w / 2, h / 2);
    shape.moveTo(-w / 2 + r, -h / 2); shape.lineTo(w / 2 - r, -h / 2); shape.quadraticCurveTo(w / 2, -h / 2, w / 2, -h / 2 + r); shape.lineTo(w / 2, h / 2 - r);
    shape.quadraticCurveTo(w / 2, h / 2, w / 2 - r, h / 2); shape.lineTo(-w / 2 + r, h / 2); shape.quadraticCurveTo(-w / 2, h / 2, -w / 2, h / 2 - r); shape.lineTo(-w / 2, -h / 2 + r); shape.quadraticCurveTo(-w / 2, -h / 2, -w / 2 + r, -h / 2);
    const mesh = add(new T.ShapeGeometry(shape, 12), glass, x, y, z);
    mesh.castShadow = false;
    const place = (ratio: number) => {
      const position = mesh.geometry.getAttribute('position'), uv = mesh.geometry.getAttribute('uv'), k = ratio / (w / h);
      for (let i = 0; i < position.count; i++) uv.setXY(i, 0.5 + position.getX(i) / w * Math.min(1, 1 / k), 0.5 - position.getY(i) / h * Math.min(1, k));
      uv.needsUpdate = true;
    };
    place(w / h);
    fits?.push(place);
    return mesh;
  };
  const round = (w: number, h: number, d: number, r: number) => new RoundedBoxGeometry(w, h, d, 5, r);
  if (s.kind === 'phone') { add(round(0.98, 2, 0.11, 0.05), body); panel(0.9, 1.92, 0, 0, 0.058, 0.1); }
  if (s.kind === 'tv') { add(round(2.5, 1.44, 0.08, 0.03), body); panel(2.42, 1.36, 0, 0, 0.042); add(round(0.9, 0.05, 0.4, 0.02), body, 0, -0.95); add(round(0.1, 0.3, 0.06, 0.02), body, 0, -0.82); }
  if (s.kind === 'frame') { add(round(2.1, 1.35, 0.1, 0.03), body); panel(1.86, 1.1, 0, 0, 0.053); }
  if (s.kind === 'podium') { add(new T.CylinderGeometry(1.5, 1.6, 0.25, 72), body, 0, -1.05); add(new T.CylinderGeometry(1.1, 1.2, 0.25, 72), body, 0, -0.8); if (screen) panel(1.6, 0.9, 0, 0.1, 0); }
  if (s.kind === 'laptop') {
    add(round(2.3, 0.08, 1.5, 0.03), body, 0, -0.72, 0.6);
    const lid = new T.Group();
    lid.position.set(0, -0.7, -0.14); lid.rotation.x = -0.24;
    const before = group.children.length;
    add(round(2.3, 1.46, 0.06, 0.03), body, 0, 0.74); panel(2.18, 1.32, 0, 0.75, 0.034);
    lid.add(...group.children.slice(before));
    group.add(lid);
  }
  return group;
}

type Special = (s: Solid, trash: { dispose(): void }[]) => { object: T.Object3D; animate?: (t: number) => void };
const height = (x: number, z: number) => {
  let sum = 0;
  for (const [f, a, p] of [[0.35, 1, 0], [0.8, 0.45, 2.1], [1.9, 0.18, 4.7], [4.1, 0.07, 1.3]]) sum += a * Math.sin(x * f + p) * Math.cos(z * f * 1.13 - p);
  return sum;
};
/** Formas grandes ou que mudam por dentro: não seguem o esquema de peças repetidas. */
const SPECIAL: Partial<Record<Solid['kind'], Special>> = {
  terrain(s, trash) {
    const g = new T.PlaneGeometry(40, 40, 110, 110).rotateX(-Math.PI / 2), at = g.getAttribute('position');
    const base = Float32Array.from({ length: at.count }, (_, i) => at.getZ(i));
    const mesh = shaded(new T.Mesh(g, materialOf(s.finish, s.color, s.accent)), trash);
    if (mesh.material instanceof T.MeshStandardMaterial) mesh.material.flatShading = true;
    mesh.castShadow = false;
    return { object: mesh, animate: t => {
      const move = s.motion === 'none' ? 0 : t * 1.5;
      for (let i = 0; i < at.count; i++) { const x = at.getX(i), valley = Math.min(1, Math.abs(x) / 5); at.setY(i, (height(x, base[i] - move) + 0.9) * 1.5 * s.amount * valley ** 1.5 - 1.6); }
      at.needsUpdate = true; g.computeVertexNormals();
    } };
  },
  ocean(s, trash) {
    const g = new T.PlaneGeometry(50, 50, 120, 120).rotateX(-Math.PI / 2), at = g.getAttribute('position');
    const mesh = shaded(new T.Mesh(g, new T.MeshPhysicalMaterial({ color: s.color, roughness: 0.12, metalness: 0.25, clearcoat: 1 })), trash);
    mesh.castShadow = false;
    return { object: mesh, animate: t => {
      for (let i = 0; i < at.count; i++) { const x = at.getX(i), z = at.getZ(i); at.setY(i, (Math.sin(x * 0.7 + t * 1.2) * 0.14 + Math.sin(z * 0.9 - t * 1.5 + x * 0.3) * 0.12 + Math.sin((x + z) * 1.9 + t * 2.1) * 0.04) * s.amount - 1.2); }
      at.needsUpdate = true; g.computeVertexNormals();
    } };
  },
  grid(s, trash) {
    const grid = new T.GridHelper(80, 80, s.color, s.accent);
    grid.position.y = -1.2;
    trash.push(grid.geometry, ...[grid.material].flat());
    const holder = new T.Group();
    holder.add(grid);
    return { object: holder, animate: t => { grid.position.z = s.motion === 'none' ? 0 : t * 2 % 1; } };
  },
  tunnel(s, trash) {
    const group = new T.Group(), rings = 34, gap = 1.1;
    const geometry = new T.TorusGeometry(2.3, 0.03 + s.thick * 0.12, 8, s.count > 2 ? s.count : 48), materials = [materialOf(s.finish, s.color, s.accent), materialOf(s.finish, s.accent, s.color)];
    trash.push(geometry, ...materials);
    for (let i = 0; i < rings; i++) group.add(new T.Mesh(geometry, materials[i % 2]));
    return { object: group, animate: t => group.children.forEach((ring, i) => {
      const z = (i * gap - t * 3 * s.amount % (gap * 2)) * -1;
      ring.position.set(Math.sin(z * 0.22 + t * 0.5) * 0.5, Math.cos(z * 0.19 + t * 0.4) * 0.4, z + 5);
      ring.rotation.z = z * 0.12 + t * 0.35;
    }) };
  },
  ribbon(s, trash) {
    const width = 0.35 + s.thick, steps = 160, g = new T.PlaneGeometry(1, 1, steps, 1), at = g.getAttribute('position');
    const material = materialOf(s.finish, s.color, s.accent);
    material.side = T.DoubleSide;
    const mesh = shaded(new T.Mesh(g, material), trash);
    mesh.frustumCulled = false;
    return { object: mesh, animate: t => {
      for (let i = 0; i < at.count; i++) {
        const k = i % (steps + 1) / steps, edge = i > steps ? 1 : -1, a = k * 7 + t * 0.8, twist = k * 5 + t;
        at.setXYZ(i, (k - 0.5) * 11 + Math.cos(twist) * edge * width * 0.2, Math.sin(a) * 0.9 * s.amount + Math.sin(twist) * edge * width, Math.cos(a * 0.8) * 1.1 * s.amount);
      }
      at.needsUpdate = true; g.computeVertexNormals();
    } };
  },
  dust(s, trash) {
    const n = Math.max(60, Math.min(6000, s.count * 40)), g = new T.BufferGeometry(), at = new Float32Array(n * 3), tint = new Float32Array(n * 3);
    const [a, b] = [new T.Color(s.color), new T.Color(s.accent)];
    for (let i = 0; i < n; i++) a.clone().lerp(b, chance(i, 9)).toArray(tint, i * 3);
    g.setAttribute('position', new T.BufferAttribute(at, 3)); g.setAttribute('color', new T.BufferAttribute(tint, 3));
    const dot = spot(), material = new T.PointsMaterial({ size: 0.03 + s.thick * 0.18, vertexColors: true, map: dot, transparent: true, depthWrite: false, blending: T.AdditiveBlending });
    const points = new T.Points(g, material);
    points.frustumCulled = false;
    trash.push(g, material, dot);
    return { object: points, animate: t => {
      const [w, h, d] = [14 * s.spread, 8 * s.spread, 14 * s.spread], wrap = (v: number, span: number) => ((v % span) + span) % span - span / 2;
      const way = s.motion === 'fall' ? -1 : s.motion === 'rise' ? 1 : 0.15;
      for (let i = 0; i < n; i++) {
        at[i * 3] = (chance(i, 1) - 0.5) * w + Math.sin(t * 0.5 + i) * 0.35;
        at[i * 3 + 1] = wrap(chance(i, 2) * h + way * t * (0.4 + chance(i, 4) * 0.7) * s.amount, h);
        at[i * 3 + 2] = wrap(chance(i, 3) * d + (s.motion === 'slide' ? t * 5 * s.amount : 0), d);
      }
      g.getAttribute('position').needsUpdate = true;
    } };
  },
};

function spot() {
  const canvas = new OffscreenCanvas(32, 32), g = canvas.getContext('2d')!, light = g.createRadialGradient(16, 16, 0, 16, 16, 16);
  light.addColorStop(0, '#fff'); light.addColorStop(0.35, '#ffffffb0'); light.addColorStop(1, '#fff0');
  g.fillStyle = light; g.fillRect(0, 0, 32, 32);
  return new T.CanvasTexture(canvas as unknown as HTMLCanvasElement);
}

function backdrop(top: string, bottom: string, stars: boolean) {
  const canvas = new OffscreenCanvas(stars ? 1920 : 512, stars ? 1080 : 512), g = canvas.getContext('2d')!, { width: w, height: h } = canvas;
  const light = g.createRadialGradient(w / 2, h * 0.42, 0, w / 2, h * 0.42, w * 0.75);
  light.addColorStop(0, top); light.addColorStop(1, bottom);
  g.fillStyle = light; g.fillRect(0, 0, w, h);
  if (stars) for (let i = 0; i < 900; i++) { g.globalAlpha = 0.2 + chance(i, 3) * 0.8; g.fillStyle = '#fff'; g.beginPath(); g.arc(chance(i, 1) * w, chance(i, 2) * h, 0.5 + chance(i, 4) ** 4 * 2, 0, 7); g.fill(); }
  const texture = new T.CanvasTexture(canvas as unknown as HTMLCanvasElement);
  texture.colorSpace = T.SRGBColorSpace;
  return texture;
}
