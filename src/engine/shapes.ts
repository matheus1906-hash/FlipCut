// Peças prontas da cena: formas, aparelhos, cenários e acabamentos.
import * as T from 'three';
import { RoundedBoxGeometry } from 'three/examples/jsm/geometries/RoundedBoxGeometry.js';
import type { Finish, Solid } from '../core/scene';
import { TAU, chance } from './motion3d';

export const INSTANCED = new Set<Solid['kind']>(['box', 'round', 'sphere', 'cylinder', 'cone', 'torus', 'knot', 'gem', 'capsule', 'star', 'heart', 'arrow', 'coin', 'spring', 'building']);
export const DEVICES = new Set<Solid['kind']>(['phone', 'laptop', 'tv', 'frame', 'podium']);


export function shaded<M extends T.Mesh>(mesh: M, trash: { dispose(): void }[]) {
  mesh.castShadow = mesh.receiveShadow = true;
  trash.push(mesh.geometry, ...[mesh.material].flat());
  return mesh;
}

export function materialOf(finish: Finish, color: string, accent: string): T.Material {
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
export const screenMaterial = (map: T.Texture) => new T.MeshBasicMaterial({ map, toneMapped: false, side: T.DoubleSide });

/** As imagens têm o topo primeiro, ao contrário das coordenadas do three.js. */
export function flipUv(geometry: T.BufferGeometry) {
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

export function geometryOf(s: Solid): T.BufferGeometry {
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
export function device(s: Solid, color: string, screen: T.Material | undefined, fits: ((ratio: number) => void)[] | undefined, trash: { dispose(): void }[]) {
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
export const SPECIAL: Partial<Record<Solid['kind'], Special>> = {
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

export function spot() {
  const canvas = new OffscreenCanvas(32, 32), g = canvas.getContext('2d')!, light = g.createRadialGradient(16, 16, 0, 16, 16, 16);
  light.addColorStop(0, '#fff'); light.addColorStop(0.35, '#ffffffb0'); light.addColorStop(1, '#fff0');
  g.fillStyle = light; g.fillRect(0, 0, 32, 32);
  return new T.CanvasTexture(canvas as unknown as HTMLCanvasElement);
}

export function backdrop(top: string, bottom: string, stars: boolean) {
  const canvas = new OffscreenCanvas(stars ? 1920 : 512, stars ? 1080 : 512), g = canvas.getContext('2d')!, { width: w, height: h } = canvas;
  const light = g.createRadialGradient(w / 2, h * 0.42, 0, w / 2, h * 0.42, w * 0.75);
  light.addColorStop(0, top); light.addColorStop(1, bottom);
  g.fillStyle = light; g.fillRect(0, 0, w, h);
  if (stars) for (let i = 0; i < 900; i++) { g.globalAlpha = 0.2 + chance(i, 3) * 0.8; g.fillStyle = '#fff'; g.beginPath(); g.arc(chance(i, 1) * w, chance(i, 2) * h, 0.5 + chance(i, 4) ** 4 * 2, 0, 7); g.fill(); }
  const texture = new T.CanvasTexture(canvas as unknown as HTMLCanvasElement);
  texture.colorSpace = T.SRGBColorSpace;
  return texture;
}
