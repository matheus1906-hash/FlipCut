// Desenha as cenas 3D dos clipes. Tudo depende só da cena e do tempo, nunca do quadro anterior.
import * as T from 'three';
import { RoomEnvironment } from 'three/examples/jsm/environments/RoomEnvironment.js';
import { RectAreaLightUniformsLib } from 'three/examples/jsm/lights/RectAreaLightUniformsLib.js';
import { Sky } from 'three/examples/jsm/objects/Sky.js';
import { clone as cloneModel } from 'three/examples/jsm/utils/SkeletonUtils.js';
import * as M from '../core/mesh';
import type { Mesh, V3 } from '../core/mesh';
import { screenKey, type Layer } from '../core/plan';
import { HAS_SCREEN, cameraAt, isHyper, isShape, mediaOfScene, reshapes, solidAt, solidById, type Light, type Scene3D, type Solid } from '../core/scene';
import { familyOf } from './fonts';
import { drawn, meshFrom, modified, type Drawn } from './geometry';
import { hyperSolid } from './hyper';
import { Lens } from './lens';
import { readModel, type Model } from './models';
import { chance, ease, home, pose, turnOf, type Item } from './motion3d';
import { shapesOf, simplify, trace } from './outline';
import type { Actor, Bake } from './physics';
import type { Frame, FrameProvider, SceneSource } from './renderer';
import { Rig, curveOf, turnsTogether } from './rig';
import { DEVICES, INSTANCED, SPECIAL, backdrop, device, flipUv, geometryOf, materialOf, screenMaterial, shaded, spot } from './shapes';
import { SIMULATIONS } from './simulations';
import { surfaceMaterial } from './surface';

const KEPT_SCENES = 4;
/** Formas já modificadas que ficam guardadas, para arrastar um objeto não refazer a pilha dele. */
const KEPT_SHAPES = 80;
const PATH_STEPS = 128;
/** Tempo do obturador inteiro, em segundos: o quadro do cinema. */
const FRAME = 1 / 24;
const FONT = familyOf('sans');
const GLYPH = 120; // altura, em pixels, em que cada letra é desenhada antes de ganhar volume
export type ModelProvider = (id: string) => Blob | null;
type Trash = { dispose(): void }[];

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

interface Group { solid: Solid; index: number; root: T.Group; items: Item[]; instanced: T.InstancedMesh | null; animate?: (t: number) => void; /** Forma refeita a cada quadro. */ live: T.Mesh | null; actors: Actor[] }
interface Screen { texture: T.Texture; width: number; height: number; fit: ((ratio: number) => void)[] }
/** Largura máxima de um texto, em unidades da cena. */
const TEXT_WIDTH = 5.2;
interface Built {
  key: string; world: T.Scene; scene: Scene3D; rig: Rig; groups: Group[]; screens: Map<string, Screen>; used: number;
  lens: { key: T.DirectionalLight; from: T.Vector3; dome: T.DirectionalLight | null };
  around: { canvas: OffscreenCanvas; texture: T.Texture; light: T.WebGLRenderTarget | null; width: number } | null;
  physics: { key: string; bake: Bake } | null;
  dispose(): void;
}
/** Peça da cena que está sob o ponteiro. `face` é o número da face na malha, quando ela é editável. */
export interface Hit { index: number; face: number | null; point: T.Vector3 }

/** Só o que muda a montagem: posição, keyframes, regras e câmera mudam sem refazer nada. */
const MOVABLE = new Set(['x', 'y', 'z', 'rx', 'ry', 'rz', 'sx', 'sy', 'sz', 'keys', 'rules', 'parent', 'camera', 'name', 'samples', 'shutter', 'gravity', 'wind', 'brightness', 'speed']);
const meshIds = new WeakMap<object, number>();
let lastMesh = 0;
/** Malhas nunca mudam por dentro, só são trocadas: um número basta para reconhecê-las. */
const meshId = (m: object) => { let id = meshIds.get(m); if (!id) { id = ++lastMesh; meshIds.set(m, id); } return id; };
const keyOf = (value: unknown, skip: ReadonlySet<string>) => JSON.stringify(value, (k, v: unknown) => skip.has(k) ? undefined : k === 'mesh' && v ? meshId(v as object) : v);
const NEUTRAL = new T.Color('#202329'), PLAIN = { solid: new T.MeshStandardMaterial({ color: '#b9bec9', roughness: 0.7 }), wire: new T.MeshBasicMaterial({ color: '#8fd8e6', wireframe: true }) };
const NOTHING: ReadonlySet<string> = new Set();
/** Largura da foto de 360° na prévia. Em 4K ela dobra duas vezes, se a foto tiver esse tamanho. */
const ROUND_WIDTH = 2048;

export class Stage3D implements SceneSource {
  readonly gl: T.WebGLRenderer;
  private room: T.Texture;
  private camera = new T.PerspectiveCamera(35, 1, 0.05, 400);
  private built = new Map<string, Built>();
  private glyphs = new Map<string, T.BufferGeometry>();
  private shapes = new Map<string, Mesh>();
  private drawings = new Map<string, Drawn>();
  private lens: Lens;
  private physics: typeof import('./physics') | null = null;
  private turn = 0;

  private constructor(private models: Map<string, Model>, readonly canvas: OffscreenCanvas | HTMLCanvasElement) {
    this.gl = new T.WebGLRenderer({ canvas: canvas as HTMLCanvasElement, alpha: true, antialias: true, powerPreference: 'high-performance' });
    this.gl.toneMapping = T.NeutralToneMapping;
    this.gl.shadowMap.enabled = true;
    this.gl.shadowMap.type = T.PCFShadowMap;
    this.gl.setPixelRatio(1);
    const pmrem = new T.PMREMGenerator(this.gl);
    this.room = pmrem.fromScene(new RoomEnvironment(), 0.04).texture;
    pmrem.dispose();
    RectAreaLightUniformsLib.init();
    this.lens = new Lens(this.gl);
  }

  static async create(scenes: Scene3D[], modelOf: ModelProvider, canvas: OffscreenCanvas | HTMLCanvasElement = new OffscreenCanvas(16, 16)) {
    const stage = new Stage3D(new Map(), canvas);
    await stage.prepare(scenes, modelOf);
    return stage;
  }

  /** Abre os modelos importados e a física, se a cena usa e ainda não estão prontos. */
  async prepare(scenes: Scene3D[], modelOf: ModelProvider) {
    const ids = new Set(scenes.flatMap(s => s.solids.filter(x => x.kind === 'model').flatMap(x => x.media.slice(0, 1))));
    if (!this.physics && scenes.some(s => s.solids.some(x => x.body.kind !== 'none'))) {
      const physics = await import('./physics');
      await physics.loadPhysics();
      this.physics = physics;
    }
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
    for (const d of this.drawings.values()) d.geometry.dispose();
    this.lens.dispose();
    this.room.dispose();
    this.gl.dispose();
    this.gl.forceContextLoss();
  }

  draw(l: Layer, width: number, height: number, frameOf: FrameProvider): Frame | null {
    const scene = l.side.scene!;
    this.resize(width, height);
    const built = this.sceneFor(l.clip.id, scene);
    this.pictures(built, id => frameOf({ ...l, clip: { ...l.clip, id: screenKey(l.clip.id, id) }, media: { id, kind: 'image' } as Layer['media'] }));
    this.gl.toneMappingExposure = scene.brightness;
    const aspect = width / height, show = (t: number) => { this.move(built, t, l.side.duration); this.aim(built, t, l.side.duration, aspect); };
    if (scene.samples <= 1) {
      show(l.local);
      this.gl.render(built.world, this.camera);
    } else this.lens.render(built.world, this.camera, { samples: scene.samples, width, height, before: (k, light) => {
      show(l.local + (k - 0.5) * scene.shutter * FRAME);
      this.shine(built, light);
    }, blur: () => this.focusOf(built, l.local) });
    return { image: this.canvas as OffscreenCanvas, width, height };
  }

  resize(width: number, height: number) { if (this.canvas.width !== width || this.canvas.height !== height) this.gl.setSize(width, height, false); }

  /** Desenha com outra câmera e guias por cima: é a vista da bancada. */
  view(id: string, scene: Scene3D, t: number, duration: number, camera: T.Camera, frameOf: (mediaId: string) => Frame | null, guides?: T.Object3D, shading: 'ready' | 'solid' | 'wire' = 'ready') {
    const built = this.sceneFor(id, scene);
    this.pictures(built, frameOf);
    this.move(built, t, duration);
    this.gl.toneMappingExposure = scene.brightness;
    if (guides) built.world.add(guides);
    const plain = shading === 'ready' ? null : PLAIN[shading], coats = new Map<T.Mesh, T.Material | T.Material[]>(), { background, fog } = built.world;
    if (plain) {
      // Sem materiais nem fundo: mais rápido, e mostra só a forma.
      for (const g of built.groups) g.root.traverse(o => { if (o instanceof T.Mesh && !(o.material instanceof T.ShaderMaterial)) { coats.set(o, o.material); o.material = plain; } });
      built.world.background = NEUTRAL; built.world.fog = null;
    }
    this.gl.render(built.world, camera);
    if (guides) built.world.remove(guides);
    for (const [mesh, coat] of coats) mesh.material = coat;
    built.world.background = background; built.world.fog = fog;
  }
  /** Câmera da cena em `t`, para a vista da bancada e para mostrar o enquadramento. */
  eye(id: string, scene: Scene3D, t: number, duration: number, aspect: number) { this.aim(this.sceneFor(id, scene), t, duration, aspect); return this.camera; }

  /** O que está sob o raio, do mais perto. Usa a última posição desenhada. */
  pick(id: string, ray: T.Raycaster): Hit | null {
    const built = this.built.get(id);
    if (!built) return null;
    for (const hit of ray.intersectObjects(built.groups.map(g => g.root), true)) {
      let at: T.Object3D | null = hit.object;
      while (at && at.userData.solid === undefined) at = at.parent;
      if (!at) continue;
      const owner = hit.object.userData.owner as Uint32Array | undefined;
      return { index: at.userData.solid as number, face: owner && hit.faceIndex != null ? owner[hit.faceIndex] : null, point: hit.point };
    }
    return null;
  }
  /** Matriz de um objeto no mundo, na última posição desenhada. */
  matrixOf(id: string, index: number, t: number) { return this.built.get(id)?.rig.world(index, t) ?? new T.Matrix4(); }
  /** Peças desenhadas de um objeto, para contornar a seleção. */
  partsOf(id: string, index: number): T.Object3D | null { return this.built.get(id)?.groups.find(g => g.index === index)?.root ?? null; }
  /** Forma de um objeto com os modificadores aplicados, para virar malha editável. */
  meshOf(scene: Scene3D, index: number, t = 0): Mesh | null {
    const s = scene.solids[index];
    if (isShape(s.kind)) return this.shape(scene, s, t);
    const model = s.kind === 'model' ? this.models.get(s.media[0]) : null;
    return model ? M.weld(meshOfObject(model.object), 1e-4) : null;
  }
  /** Mundo pronto, para exportar em GLB. */
  worldOf(id: string) { return this.built.get(id)?.groups.map(g => g.root) ?? []; }

  private pictures(built: Built, frameOf: (mediaId: string) => Frame | null) {
    for (const [id, screen] of built.screens) {
      const frame = frameOf(id);
      if (!frame) continue;
      if (built.scene.photo === id && built.around) this.surround(built, frame);
      this.show(screen, frame);
    }
  }

  /** Foto de 360°: vira o fundo e também a luz da cena. */
  private surround(built: Built, frame: Frame) {
    const around = built.around!, still = !!frame.still;
    const width = Math.max(ROUND_WIDTH, Math.min(frame.width, this.gl.capabilities.maxTextureSize, ROUND_WIDTH * 2 ** Math.ceil(Math.log2(Math.max(1, this.canvas.width / 1000)))));
    if (around.canvas.width < width) { around.texture.dispose(); around.canvas.width = width; around.canvas.height = width / 2; around.width = 0; }
    if (still && around.width === frame.width) return;
    around.canvas.getContext('2d')!.drawImage(frame.image as CanvasImageSource, 0, 0, around.canvas.width, around.canvas.height);
    around.texture.needsUpdate = true;
    if (!around.light) { const pmrem = new T.PMREMGenerator(this.gl); around.light = pmrem.fromEquirectangular(around.texture); pmrem.dispose(); built.world.environment = around.light.texture; }
    around.width = frame.width;
  }

  private sceneFor(clipId: string, scene: Scene3D): Built {
    const key = keyOf(scene, MOVABLE) + scene.solids.map(s => s.kind === 'model' && this.models.has(s.media[0]) ? 1 : 0).join('') + (this.physics ? 'f' : '');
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
    if (built.scene !== scene) {
      built.scene = scene;
      built.rig = this.rigOf(built);
      for (const g of built.groups) g.solid = scene.solids[g.index];
    }
    this.simulate(built);
    built.used = ++this.turn;
    return built;
  }

  private show(screen: Screen, frame: Frame) {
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
    const built: Built = { key, world, scene, rig: new Rig(scene), groups: [], screens, used: 0, around: null, physics: null, lens: this.lighting(world, scene, trash), dispose: () => {
      for (const x of trash) x.dispose();
      for (const g of built.groups) g.live?.geometry.dispose();
      built.around?.light?.dispose(); built.physics?.bake.dispose(); this.gl.renderLists.dispose();
    } };
    if (scene.backdrop === 'photo' && screens.has(scene.photo)) {
      const canvas = new OffscreenCanvas(ROUND_WIDTH, ROUND_WIDTH / 2), texture = new T.CanvasTexture(canvas as unknown as HTMLCanvasElement);
      texture.mapping = T.EquirectangularReflectionMapping; texture.colorSpace = T.SRGBColorSpace;
      world.background = texture;
      trash.push(texture);
      built.around = { canvas, texture, light: null, width: 0 };
    }
    built.groups = scene.solids.flatMap((s, i) => s.hidden ? [] : [this.group(built, s, i, trash)]);
    built.rig = this.rigOf(built);
    return built;
  }

  private rigOf(built: Built) {
    const rig = new Rig(built.scene), alone = new Map(built.groups.filter(g => g.solid.body.kind === 'solid' && g.items.length === 1 && g.actors.length === 1).map(g => [g.index, g]));
    // Quem segue um corpo que cai precisa saber onde ele foi parar.
    rig.moved = (i, t) => {
      const g = alone.get(i), bake = built.physics?.bake;
      if (!g || !bake?.has(g.actors[0])) return null;
      return bake.matrix(g.actors[0], t).multiply(this.pieceAt(g, 0, 0).invert());
    };
    return rig;
  }

  /** Lugar de uma peça dentro do objeto. */
  private pieceAt(g: Group, piece: number, t: number) {
    const probe = new T.Object3D(), item = { ...g.items[piece], object: probe };
    pose(g.solid, item, t, Infinity);
    stretch(g.solid, probe, t);
    probe.updateMatrix();
    return probe.matrix.clone();
  }

  /** Monta a simulação quando algo que a afeta muda; cores e câmera não a refazem. */
  private simulate(built: Built) {
    const { scene } = built;
    if (!this.physics?.hasPhysics(scene)) { built.physics?.bake.dispose(); built.physics = null; return; }
    const key = keyOf([scene.solids, scene.gravity, scene.wind, scene.floor], SHINE);
    if (built.physics?.key === key) return;
    built.physics?.bake.dispose();
    built.physics = null;
    const guide = new Rig(scene), actors: Actor[] = [];
    for (const g of built.groups) {
      const { body } = g.solid;
      g.actors = [];
      if (body.kind === 'none') continue;
      if (body.kind === 'cloth' || body.kind === 'soft') {
        if (g.live) g.actors.push({ solid: g.solid, index: g.index, mesh: this.shape(scene, g.solid, 0), at: t => guide.world(g.index, t).clone().multiply(this.pieceAt(g, 0, t)) });
      } else if (!g.items.length) g.actors.push({ solid: g.solid, index: g.index, mesh: M.cube(0.01), at: t => guide.world(g.index, t) });
      else g.items.forEach((item, i) => g.actors.push({ solid: g.solid, index: g.index, mesh: this.solidMesh(scene, g, item), at: t => guide.world(g.index, t).clone().multiply(this.pieceAt(g, i, t)) }));
      actors.push(...g.actors);
    }
    built.physics = { key, bake: new this.physics.Bake(scene, actors) };
  }
  private solidMesh(scene: Scene3D, g: Group, item: Item): Mesh { return isShape(g.solid.kind) && g.solid.kind !== 'text' ? this.shape(scene, g.solid, 0) : meshOfObject(item.object); }

  // Formas

  /** Malha de um objeto com a pilha aplicada, no espaço dele. */
  private shape(scene: Scene3D, s: Solid, t: number, busy: readonly string[] = []): Mesh {
    const plain = !s.modifiers.some(x => x.on), changes = reshapes(scene, s), targets = s.modifiers.filter(x => x.on && x.target).map(x => solidById(scene, x.target)).filter(x => !!x);
    const key = keyOf([s.kind, s.text, s.thick, s.mesh, s.modifiers, targets.length ? [placeKey(s), targets, scene.solids.map(placeKey)] : 0], NOTHING);
    let out = changes ? undefined : this.shapes.get(key);
    if (out) return out;
    out = s.mesh && s.kind === 'mesh' ? s.mesh : this.source(s);
    if (!plain) {
      const rig = new Rig(scene), index = new Map(scene.solids.map((x, i) => [x.id, i])), place = (x: Solid) => { const v = solidAt(x, t); return rig.world(index.get(x.id)!, t).clone().scale(new T.Vector3().setScalar(x.layout === 'single' ? x.size : v.size)); };
      const back = place(s).invert();
      out = modified(out, s.modifiers, t, id => {
        const other = solidById(scene, id);
        if (!other || other === s || busy.includes(other.id)) return null;
        const m = back.clone().multiply(other.kind === 'path' ? rig.world(index.get(other.id)!, t) : place(other)), v = new T.Vector3(), put = (p: V3): V3 => { v.set(...p).applyMatrix4(m); return [v.x, v.y, v.z]; };
        if (other.kind === 'path') return { points: (curveOf(other)?.getSpacedPoints(PATH_STEPS) ?? []).map(p => put([p.x, p.y, p.z])), faces: [] };
        return isShape(other.kind) ? M.move(this.shape(scene, other, t, [...busy, s.id]), put) : null;
      });
    }
    if (!changes) keep(this.shapes, key, out, () => {});
    return out;
  }

  /** Malha de partida de cada forma pronta. */
  private source(s: Solid): Mesh {
    const key = `base:${s.kind}|${s.thick}|${s.text}`;
    let m = this.shapes.get(key);
    if (!m) {
      m = s.kind === 'text' ? this.words(s) : quadMesh(s) ?? fromGeometry(geometryOf(s));
      keep(this.shapes, key, m, () => {});
    }
    return m;
  }
  private words(s: Solid): Mesh {
    const { letters, size } = this.typeset(s);
    return M.join(...letters.map(l => M.move(meshFrom(this.glyph(l.letter, s.thick)), p => [p[0] * size + l.x, p[1] * size + l.y, p[2] * size])));
  }

  private drawing(scene: Scene3D, s: Solid, t: number): Drawn {
    const mesh = this.shape(scene, s, t);
    if (reshapes(scene, s)) return drawn(mesh, s.smooth);
    const key = `${meshId(mesh)}|${s.smooth}`;
    let d = this.drawings.get(key);
    if (!d) { d = drawn(mesh, s.smooth); keep(this.drawings, key, d, old => old.geometry.dispose()); }
    return d;
  }

  private lighting(world: T.Scene, scene: Scene3D, trash: Trash): Built['lens'] {
    const outdoors = scene.backdrop === 'sky', light = outdoors ? daylight(scene.sunHeight, scene.sunTurn) : LIGHTING[scene.light];
    world.environment = this.room;
    world.environmentIntensity = light.room;
    const key = new T.DirectionalLight(light.key, light.keyPower), rim = new T.DirectionalLight(light.rim, light.rimPower);
    key.position.set(...light.from).multiplyScalar(2);
    rim.position.set(-light.from[0] * 1.5, light.from[1] * 0.6, -6);
    if (outdoors) this.sky(world, scene, light.from, trash);
    key.castShadow = true;
    key.shadow.mapSize.set(1024, 1024);
    Object.assign(key.shadow.camera, { left: -9, right: 9, top: 9, bottom: -9, near: 0.5, far: 40 });
    key.shadow.bias = -0.0008; key.shadow.normalBias = 0.03;
    world.add(key, rim);
    trash.push(key, rim);
    let dome: T.DirectionalLight | null = null;
    if (scene.corners > 0 && scene.samples > 1) {
      // Parte da luz ambiente passa a vir de um lado diferente a cada amostra, com sombra: os cantos escurecem de verdade.
      dome = key.clone();
      dome.color.set('#ffffff');
      dome.intensity = light.room * 2.2 * scene.corners;
      world.environmentIntensity = light.room * Math.max(0.1, 1 - scene.corners * 0.6);
      world.add(dome);
      trash.push(dome);
    }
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
    return { key, from: key.position.clone(), dome };
  }

  /** Céu calculado: a cor do alto e do horizonte vem da altura do sol, e a cena inteira é iluminada por ele. */
  private sky(world: T.Scene, scene: Scene3D, from: [number, number, number], trash: Trash) {
    const sky = new Sky(), u = sky.material.uniforms, low = 1 - Math.min(1, Math.max(0, scene.sunHeight) / 40);
    sky.scale.setScalar(300);
    u.rayleigh.value = 1 + low * 2; u.mieCoefficient.value = 0.004 * (1 + low * 3); u.mieDirectionalG.value = 0.8; u.sunPosition.value.set(...from);
    const alone = new T.Scene(), pmrem = new T.PMREMGenerator(this.gl), before = this.gl.toneMappingExposure;
    alone.add(sky);
    const light = pmrem.fromScene(alone, 0, 0.1, 1000);
    pmrem.dispose();
    this.gl.toneMappingExposure = before;
    // O desenho original é claro demais para uma cena com luz própria.
    sky.material.fragmentShader = sky.material.fragmentShader.replace('#include <tonemapping_fragment>', 'gl_FragColor.rgb *= .42;\n#include <tonemapping_fragment>');
    world.add(sky);
    world.environment = light.texture; world.environmentIntensity = 0.3 + low * 0.5;
    trash.push(light, sky.material, sky.geometry);
  }

  /** Move as luzes um pouco a cada amostra: a sombra ganha a borda macia de uma luz com tamanho. */
  private shine({ lens: { key, from, dome } }: Built, [u, v]: [number, number]) {
    const r = from.length() * 0.06, a = u * 2 * Math.PI;
    key.position.set(from.x + Math.cos(a) * r * v, from.y + Math.sin(a) * r * v, from.z + Math.cos(a) * r * v * 0.5);
    if (!dome) return;
    const up = Math.sqrt(1 - v * 0.92), side = Math.sqrt(1 - up * up);
    dome.position.set(Math.cos(a) * side, up, Math.sin(a) * side).multiplyScalar(18);
  }

  private group(built: Built, s: Solid, index: number, trash: Trash): Group {
    const root = new T.Group(), { screens, scene } = built, bare: Group = { solid: s, index, root, items: [], instanced: null, live: null, actors: [] };
    root.matrixAutoUpdate = false;
    root.userData.solid = index;
    built.world.add(root);
    if (s.kind === 'empty') return bare;
    if (s.kind === 'lamp') { lamp(s, root, trash); return bare; }
    if (s.kind === 'path') { this.tube(s, root, trash); return bare; }
    const special = isHyper(s.kind) ? hyperSolid({ ...s, kind: s.kind }, (color, accent) => finishOf(s, color, accent), trash) : (SPECIAL[s.kind] ?? SIMULATIONS[s.kind])?.(s, trash);
    if (special) { special.object.scale.setScalar(s.size); root.add(special.object); return { ...bare, animate: special.animate }; }
    const soft = s.body.kind === 'cloth' || s.body.kind === 'soft', modeled = isShape(s.kind) && (soft || s.kind === 'mesh' || s.kind === 'plane' || s.modifiers.some(x => x.on));
    if (s.kind === 'text' && !modeled) return { ...bare, items: this.text(root, s, trash) };
    if (modeled && (soft || reshapes(scene, s))) {
      const mesh = new T.Mesh(new T.BufferGeometry(), this.coat(s, s.color, screens, trash)), item: Item = { object: mesh, home: new T.Vector3(), turn: new T.Euler(), size: s.size, index: 0, total: 1 };
      mesh.castShadow = mesh.receiveShadow = true; mesh.frustumCulled = false;
      root.add(mesh);
      return { ...bare, items: [item], live: mesh };
    }
    const own = modeled ? this.drawing(scene, s, 0) : null;

    const total = s.layout === 'single' ? 1 : s.count;
    const pictures = HAS_SCREEN.has(s.kind) ? s.media.map(id => screens.get(id)).filter(x => !!x) : [];
    const homes = Array.from({ length: total }, (_, i) => home(s, i, total));
    if (total > 1 && !pictures.length && (own || INSTANCED.has(s.kind))) {
      const geometry = own?.geometry ?? geometryOf(s), material = finishOf(s, s.surface?.texture !== 'none' && s.surface ? s.color : '#ffffff', s.accent);
      trash.push(material);
      if (!own) trash.push(geometry);
      const mesh = new T.InstancedMesh(geometry, material, total);
      mesh.castShadow = mesh.receiveShadow = true; mesh.frustumCulled = false;
      const [a, b] = [new T.Color(s.color), new T.Color(s.accent)];
      if (!s.surface || s.surface.texture === 'none') homes.forEach((_, i) => mesh.setColorAt(i, a.clone().lerp(b, chance(i, 9))));
      root.add(mesh);
      trash.push(mesh);
      return { ...bare, instanced: mesh, items: homes.map((h, index) => ({ object: new T.Object3D(), ...h, size: s.size, index, total })) };
    }
    const items = homes.map((h, index) => {
      const object = own ? this.piece(s, own, index, screens, trash) : this.solid(s, index, pictures.length ? pictures[index % pictures.length] : undefined, trash);
      root.add(object);
      return { object, ...h, size: s.size, index, total };
    });
    const model = s.kind === 'model' ? this.models.get(s.media[0]) : null, clip = model?.clips.find(c => c.name === s.action) ?? model?.clips[0];
    if (!clip) return { ...bare, items };
    const mixers = items.map(({ object }) => { const mixer = new T.AnimationMixer(object); mixer.clipAction(clip).play(); return mixer; });
    // Cópias começam em momentos diferentes, para uma multidão não marchar igual.
    return { ...bare, items, animate: t => mixers.forEach((m, i) => m.setTime(Math.max(0, t) + chance(i, 12) * (i ? clip.duration : 0))) };
  }

  /** Material de uma malha: o da pessoa, com a foto por cima quando houver. */
  private coat(s: Solid, color: string, screens: Built['screens'], trash: Trash, index = 0) {
    const ids = s.media.filter(id => screens.has(id)), picture = ids.length ? screens.get(ids[index % ids.length]) : undefined, material = finishOf(s, picture ? '#ffffff' : color, s.accent);
    if (picture && 'map' in material) material.map = picture.texture;
    if (s.body.kind === 'cloth' || s.kind === 'plane') material.side = T.DoubleSide;
    trash.push(material);
    return material;
  }
  private piece(s: Solid, { geometry, owner }: Drawn, index: number, screens: Built['screens'], trash: Trash) {
    const mesh = new T.Mesh(geometry, this.coat(s, index % 2 ? s.accent : s.color, screens, trash, index));
    mesh.castShadow = mesh.receiveShadow = true;
    mesh.userData.owner = owner;
    return mesh;
  }
  private tube(s: Solid, root: T.Group, trash: Trash) {
    const curve = curveOf(s);
    if (!curve || s.thick <= 0) return;
    root.add(shaded(new T.Mesh(new T.TubeGeometry(curve, Math.min(600, (s.mesh?.points.length ?? 2) * 24), s.thick * 0.25, 14, s.closed), finishOf(s, s.color, s.accent)), trash));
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
    const mesh = shaded(new T.Mesh(geometryOf(s), finishOf(s, color, s.accent)), trash);
    if (screen) {
      flipUv(mesh.geometry);
      (mesh as T.Mesh).material = s.kind === 'cylinder' || s.kind === 'coin' ? (s.kind === 'coin' ? [mesh.material, screen, screen] : [screen, mesh.material, mesh.material]) : screen;
      if (s.kind === 'screen' || s.kind === 'card') picture.fit.push(ratio => { const w = Math.min(1.9, Math.sqrt(ratio) * 1.35); mesh.scale.set(w / 1.6, w / ratio, 1); });
    }
    const holder = new T.Group(); // o movimento mexe no suporte; a proporção da imagem fica na peça
    holder.add(mesh);
    return holder;
  }

  /** Medidas de cada letra. Frases longas encolhem para caber na largura da cena. */
  private typeset(s: Solid) {
    const lines = s.text.slice(0, 200).split('\n'), measure = new OffscreenCanvas(8, 8).getContext('2d')!;
    measure.font = `${GLYPH}px ${FONT}`;
    const rows = lines.map(line => [...new Intl.Segmenter().segment(line)].map(x => x.segment)), widths = rows.map(l => measure.measureText(l.join('')).width / GLYPH);
    const fit = Math.min(1, TEXT_WIDTH / (Math.max(...widths, 0.1) * s.size));
    const letters = rows.flatMap((line, row) => line.flatMap((letter, i) => {
      if (!letter.trim()) return [];
      const before = measure.measureText(line.slice(0, i + 1).join('')).width / GLYPH - measure.measureText(letter).width / GLYPH / 2;
      return [{ letter, x: (before - widths[row] / 2) * fit, y: ((lines.length - 1) / 2 - row) * fit * 1.12 }];
    }));
    return { letters, size: fit };
  }

  /** Cada letra vira uma peça, para poder se mover sozinha. */
  private text(root: T.Group, s: Solid, trash: Trash): Item[] {
    const front = finishOf(s, s.color, s.accent), side = s.surface ? finishOf(s, s.accent, s.color) : materialOf(s.finish === 'glow' ? 'gloss' : s.finish, s.accent, s.color), { letters, size } = this.typeset(s);
    trash.push(front, side);
    return letters.map((l, index) => {
      const object = new T.Mesh(this.glyph(l.letter, s.thick), [front, side]);
      object.castShadow = object.receiveShadow = true;
      root.add(object);
      return { object, home: new T.Vector3(l.x * s.size, l.y * s.size, 0), turn: new T.Euler(), size: size * s.size, index, total: letters.length };
    });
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
    const bake = b.physics?.bake ?? null;
    for (const g of b.groups) {
      g.root.matrix.copy(b.rig.world(g.index, t));
      g.animate?.(t * g.solid.speed);
      if (g.live) this.reshape(b, g, t);
      const free = !turnsTogether(g.solid) && g.solid.layout !== 'cloud' && g.items.length > 0, turn = free ? turnOf(solidAt(g.solid, t)) : null;
      const placed = !!bake && g.actors.length > 0 && bake.has(g.actors[0]);
      if (placed) g.root.matrix.identity();
      for (const item of g.items) {
        const { object } = item;
        if (placed) {
          object.matrixAutoUpdate = false;
          if (g.live) object.matrix.identity(); else object.matrix.copy(bake.matrix(g.actors[item.index], t));
        } else {
          object.matrixAutoUpdate = !g.instanced;
          if (turn) item.turn.set(...turn);
          pose(g.solid, item, t, duration);
          stretch(g.solid, object, t);
          if (g.instanced) object.updateMatrix();
        }
        g.instanced?.setMatrixAt(item.index, object.matrix);
      }
      if (g.instanced) g.instanced.instanceMatrix.needsUpdate = true;
      g.root.matrixWorldNeedsUpdate = true;
    }
  }

  /** Refaz a forma que muda com o tempo. */
  private reshape(b: Built, g: Group, t: number) {
    const mesh = g.live!, [actor] = g.actors, points = actor && b.physics?.bake.has(actor) ? b.physics.bake.shape(actor, t) : null;
    const { geometry, owner } = points ? drawn({ points, faces: actor.mesh.faces }, g.solid.smooth && 180, actor.mesh) : this.drawing(b.scene, g.solid, t);
    // A forma parada vem do estoque, que é dividido com outros objetos: aqui se usa uma cópia.
    const own = points || reshapes(b.scene, g.solid) ? geometry : geometry.clone();
    mesh.geometry.dispose();
    mesh.geometry = own;
    mesh.userData.owner = owner;
  }

  private aim({ scene: { camera: c }, scene, rig }: Built, t: number, duration: number, aspect: number) {
    const k = duration ? t / duration : 0, s = t * c.speed, { camera } = this;
    let [x, y, z] = [0, c.height, c.distance];
    const target = new T.Vector3();
    const around = (angle: number, r = c.distance) => { x = Math.sin(angle) * r; z = Math.cos(angle) * r; };
    /** Tremor suave: soma de ondas que nunca se repetem do mesmo jeito. */
    const shake = (power: number, rate: number) => {
      const wave = (i: number) => Math.sin(s * rate * (1.7 + i * 0.31) + i * 2.4) * 0.6 + Math.sin(s * rate * (3.1 + i * 0.23) + i * 5.1) * 0.4;
      x += wave(1) * power * 1.6; y += wave(2) * power * 1.6; target.set(wave(3) * power, wave(4) * power, 0);
    };
    const own = c.move === 'free' ? cameraAt(c, t) : null, followed = c.target ? scene.solids.findIndex(s => s.id === c.target) : -1;
    switch (c.move) {
      case 'free': [x, y, z] = [own!.x, own!.y, own!.z]; target.set(own!.tx, own!.ty, own!.tz); break;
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
    if (followed >= 0) target.setFromMatrixPosition(rig.world(followed, t));
    camera.lookAt(target);
    if (own?.roll) camera.rotateZ(own.roll * Math.PI / 180);
    // Em telas em pé a câmera se afasta, para a cena continuar cabendo na largura.
    camera.fov = T.MathUtils.radToDeg(2 * Math.atan(Math.tan(T.MathUtils.degToRad(17.5)) / (own?.zoom || c.zoom) * Math.max(1, 1.45 / aspect)));
    camera.aspect = aspect;
    camera.updateProjectionMatrix();
    this.target.copy(target);
  }
  private target = new T.Vector3();

  /** Abertura da lente e distância do foco. Sem distância escolhida, o foco fica em quem a câmera olha. */
  private focusOf({ scene: { camera: c } }: Built, t: number) {
    const { blur, focus } = cameraAt(c, t);
    return { radius: blur * 0.35, distance: focus || Math.max(0.2, this.target.distanceTo(this.camera.position)) };
  }
}

/** Não muda a física: cor, material e o que é só da câmera. */
const SHINE: ReadonlySet<string> = new Set(['color', 'accent', 'finish', 'surface', 'media', 'name', 'smooth', 'lamp']);
/** Com várias cópias, a escala de cada eixo vale para cada peça, e não para a distância entre elas. */
function stretch(s: Solid, o: T.Object3D, t: number) { if (s.layout === 'single') return; const v = solidAt(s, t); o.scale.multiply(new T.Vector3(v.sx, v.sy, v.sz)); }
const placeKey = (s: Solid) => [s.id, s.x, s.y, s.z, s.rx, s.ry, s.rz, s.size, s.sx, s.sy, s.sz, s.parent, s.rules, s.keys];
function keep<V>(store: Map<string, V>, key: string, value: V, drop: (old: V) => void) {
  store.set(key, value);
  if (store.size > KEPT_SHAPES) { const [oldest] = store.keys(); drop(store.get(oldest)!); store.delete(oldest); }
}
type Painted = T.MeshPhysicalMaterial | T.MeshStandardMaterial | T.MeshBasicMaterial | T.MeshToonMaterial;
const finishOf = (s: Solid, color: string, accent: string) => (s.surface ? surfaceMaterial(s, s.surface, color, accent) : materialOf(s.finish, color, accent)) as Painted;

/** Formas básicas já em quadriláteros, com as mesmas medidas das prontas: subdividir e chanfrar ficam limpos. */
function quadMesh(s: Solid): Mesh | null {
  const tall = Math.max(0.05, s.thick * 4);
  switch (s.kind) {
    case 'box': return M.cube(1, tall, 1);
    case 'plane': return M.grid(1, 1, 2, 2);
    case 'sphere': return M.uvSphere(0.65, 32, 16);
    case 'cylinder': return M.cylinder(0.55, Math.max(0.1, s.thick * 4.4), 32);
    case 'cone': return M.cylinder(0.6, 1.2, 32, 0);
    case 'torus': return M.torus(0.55, 0.03 + s.thick * 0.6, 48, 16);
    default: return null;
  }
}
function fromGeometry(g: T.BufferGeometry): Mesh { const m = meshFrom(g); g.dispose(); return m; }
/** Triângulos de tudo que um objeto desenha, sem soldar: basta para bater nas outras peças. */
function meshOfObject(root: T.Object3D): Mesh {
  root.updateMatrixWorld(true);
  const back = root.matrixWorld.clone().invert(), list: Mesh[] = [];
  root.traverse(o => { if (o instanceof T.Mesh) list.push(meshFrom(o.geometry as T.BufferGeometry, back.clone().multiply(o.matrixWorld))); });
  return M.join(...list);
}

/** Sol de acordo com a altura: branco no alto, laranja perto do horizonte, quase nada abaixo dele. */
function daylight(height: number, turn: number): (typeof LIGHTING)[Light] {
  const a = height * Math.PI / 180, b = turn * Math.PI / 180, up = Math.min(1, Math.max(0, height) / 35), color = new T.Color('#ff7a35').lerp(new T.Color('#fff4e2'), up ** 0.6);
  return { key: `#${color.getHexString()}`, keyPower: Math.max(0.02, Math.min(1, (height + 4) / 14)) * 3.6, from: [Math.sin(b) * Math.cos(a) * 8, Math.max(0.05, Math.sin(a)) * 8, Math.cos(b) * Math.cos(a) * 8], rim: '#8fc4ff', rimPower: 0.4 * up + 0.05, room: 0.3 };
}

/** As luzes apontam para a frente do objeto, que é para onde "Olhar para" o vira. */
function lamp(s: Solid, root: T.Group, trash: Trash) {
  const { kind, power, angle, soft } = s.lamp, front = new T.Object3D();
  front.position.z = 1;
  let light: T.SpotLight | T.DirectionalLight | T.PointLight | T.RectAreaLight;
  if (kind === 'spot') { const x = new T.SpotLight(s.color, power * 60, 0, angle * Math.PI / 180, soft, 2); x.target = front; light = x; }
  else if (kind === 'sun') { const x = new T.DirectionalLight(s.color, power * 2.5); x.target = front; Object.assign(x.shadow.camera, { left: -9, right: 9, top: 9, bottom: -9, near: 0.1, far: 60 }); light = x; }
  else if (kind === 'panel') { const x = new T.RectAreaLight(s.color, power * 8, s.size * 1.6, s.size); x.rotation.y = Math.PI; light = x; }
  else light = new T.PointLight(s.color, power * 20, 0, 2);
  light.position.set(0, 0, 0);
  if (!(light instanceof T.RectAreaLight)) { light.castShadow = true; light.shadow.mapSize.set(1024, 1024); light.shadow.bias = -0.0008; light.shadow.normalBias = 0.03; light.shadow.radius = 1 + soft * 6; }
  root.add(light, front);
  trash.push(light);
}

