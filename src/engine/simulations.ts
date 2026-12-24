// Fogo, fumaça, explosões e energia. Cada partícula calcula onde está só a partir do tempo:
// a prévia, a exportação e outro computador mostram exatamente o mesmo quadro.
import * as T from 'three';
import type { Solid, SolidKind } from '../core/scene';

type Trash = { dispose(): void }[];
export interface Simulation { object: T.Object3D; animate(t: number): void }

const chance = (i: number, k: number) => { const s = Math.sin(i * 127.1 + k * 311.7) * 43758.5453; return s - Math.floor(s); };
const NOISE = `
float hash(vec3 p) { p = fract(p * 0.3183099 + 0.1); p *= 17.0; return fract(p.x * p.y * p.z * (p.x + p.y + p.z)); }
float noise(vec3 x) { vec3 i = floor(x), f = fract(x); f = f * f * (3.0 - 2.0 * f);
  return mix(mix(mix(hash(i), hash(i + vec3(1, 0, 0)), f.x), mix(hash(i + vec3(0, 1, 0)), hash(i + vec3(1, 1, 0)), f.x), f.y),
    mix(mix(hash(i + vec3(0, 0, 1)), hash(i + vec3(1, 0, 1)), f.x), mix(hash(i + vec3(0, 1, 1)), hash(i + vec3(1, 1, 1)), f.x), f.y), f.z); }
float cloud(vec3 p) { return noise(p) * 0.55 + noise(p * 2.1 + 3.7) * 0.28 + noise(p * 4.3 + 9.1) * 0.17; }`;

/** Cada receita diz onde a partícula está (`p`), o tamanho (`r`), a idade (`life`), o calor (`heat`) e a presença (`a`). */
const RECIPES = {
  fire: `life = fract(time * (0.55 + s.y * 0.5) + s.x); float wide = spread - life * 0.85, tall = 0.55 + noise(vec3(s.z * 5.0 * spread, time * 0.9, 2.0)) * 0.9;
    p = vec3((s.z - 0.5) * 1.1 * wide, life * 2.6 * tall * amount - 0.9, (s.w - 0.5) * 1.1 * min(wide, 1.2));
    p.x += (noise(vec3(p.y * 1.4 - time * 1.3, s.z * 4.0 * spread, 0.0)) - 0.5) * 1.1 * life; r = mix(0.4, 0.1, life) * (0.6 + s.y * 0.7); heat = 1.2 - life * 1.0; a = smoothstep(0.0, 0.12, life) * (1.0 - life);`,
  smoke: `life = fract(time * 0.16 + s.x); float w = 0.25 + life * 1.5;
    p = vec3((s.z - 0.5) * w * spread, life * 4.2 * amount - 1.0, (s.w - 0.5) * w * spread); p.x += sin(life * 4.0 + time * 0.3 + s.y) * 0.35 * life + life * life * 0.7;
    r = mix(0.35, 1.25, life) * (0.8 + s.y * 0.5); heat = 0.0; a = smoothstep(0.0, 0.1, life) * pow(1.0 - life, 1.3) * 0.62;`,
  explosion: `float lasts = 0.9 + s.y * 2.4; life = clamp((time - s.x * 0.12) / lasts, 0.0, 1.0); float seen = step(s.x * 0.12, time) * step(life, 0.999);
    vec3 way = normalize(vec3(s.z - 0.5, s.w * 0.75 - 0.2, fract(s.x * 7.3) - 0.5)); float far = 1.0 - exp(-4.5 * life * lasts);
    p = way * far * (0.5 + s.y * 1.5) * amount * spread; p.y += life * lasts * 0.32; r = mix(0.2, 1.05, sqrt(life)) * (0.65 + s.w * 0.6);
    heat = 1.5 * exp(-life * lasts * 1.9) - 0.15 * s.y; a = seen * pow(1.0 - life, 0.8) * 0.85;`,
  embers: `life = fract(time * (0.25 + s.y * 0.35) + s.x); p = vec3((s.z - 0.5) * (0.8 + life * 2.4) * spread, life * 4.2 * amount - 0.8, (s.w - 0.5) * (0.8 + life * 2.4) * spread);
    p.x += sin(time * 2.0 + s.x * 40.0) * 0.18; p.z += cos(time * 1.7 + s.z * 40.0) * 0.18; r = 0.028 * (0.5 + s.w); heat = 1.2 - life * 0.6; a = 1.0 - life;`,
  sparks: `float lasts = 0.5 + s.y * 1.3; life = clamp(time / lasts, 0.0, 1.0); float seen = step(0.0, time) * step(life, 0.999);
    vec3 way = normalize(vec3(s.z - 0.5, s.w - 0.25, fract(s.x * 7.3) - 0.5)); float age = life * lasts; p = way * (1.0 - exp(-2.2 * age)) * (2.0 + s.x * 2.6) * amount; p.y -= age * age * 1.3;
    r = 0.045 * (0.5 + s.w); heat = 1.35 - life; a = seen * (1.0 - life);`,
  portal: `life = fract(time * (0.5 + s.y * 0.6) + s.x); float around = s.z * 6.2832 + time * 3.4 + life * 0.9; float out_ = 1.25 + pow(life, 1.4) * (0.15 + s.w * 0.8) * amount;
    p = vec3(cos(around) * out_, sin(around) * out_ - life * life * 0.25, (s.y - 0.5) * 0.25); r = 0.042 * (0.5 + s.w) * (1.0 - life * 0.5); heat = 1.35 - life * 0.9; a = 1.0 - life;`,
} as const;
type Recipe = keyof typeof RECIPES;

/** Nuvem de partículas que sempre olham para a câmera. `spark`: ponto de luz em vez de fumaça. */
function particles(s: Solid, recipe: Recipe, count: number, spark: boolean, trash: Trash, over: { color?: string; accent?: string } = {}) {
  const plane = new T.PlaneGeometry(2, 2), geometry = new T.InstancedBufferGeometry(), seeds = new Float32Array(count * 4);
  for (let i = 0; i < seeds.length; i++) seeds[i] = chance(i, 1 + i % 4);
  geometry.index = plane.index; geometry.setAttribute('position', plane.getAttribute('position'));
  geometry.setAttribute('seed', new T.InstancedBufferAttribute(seeds, 4)); geometry.instanceCount = count;
  const uniforms = { time: { value: 0 }, amount: { value: s.amount }, spread: { value: s.spread }, thick: { value: 0.6 + s.thick * 1.6 }, color: { value: new T.Color(over.color ?? s.color) }, accent: { value: new T.Color(over.accent ?? s.accent) } };
  const material = new T.ShaderMaterial({
    uniforms, transparent: true, depthWrite: false, toneMapped: false,
    // A cor já vai multiplicada pela presença: a mesma partícula pode ser luz ou fumaça.
    blending: T.CustomBlending, blendEquation: T.AddEquation, blendSrc: T.OneFactor, blendDst: T.OneMinusSrcAlphaFactor,
    vertexShader: `attribute vec4 seed; uniform float time, amount, spread, thick; varying vec2 at; varying vec4 state; varying vec4 own; ${NOISE}
      void main() { vec4 s = seed; vec3 p = vec3(0.0); float r = 0.1, life = 0.0, heat = 0.0, a = 1.0; ${RECIPES[recipe]}
        vec4 view = modelViewMatrix * vec4(p, 1.0); float size = length(modelMatrix[0].xyz), turn = s.x * 6.2832 + life * (s.z - 0.5) * 2.0;
        view.xy += mat2(cos(turn), sin(turn), -sin(turn), cos(turn)) * position.xy * r * size ${spark ? '' : '* thick'};
        at = position.xy; state = vec4(life, heat, a, time); own = s; gl_Position = projectionMatrix * view; }`,
    fragmentShader: `uniform vec3 color, accent; varying vec2 at; varying vec4 state; varying vec4 own; ${NOISE}
      vec3 glow(float h) { vec3 deep = accent * smoothstep(0.0, 0.35, h), hot = mix(deep, color, smoothstep(0.25, 0.7, h)); return mix(hot, vec3(1.0, 0.96, 0.86), smoothstep(0.75, 1.2, h)) * (0.35 + h * 1.1); }
      void main() { float d = length(at), h = state.y, a = state.z; if (d > 1.0) discard;
        ${spark ? `float light = pow(1.0 - d, 2.2); vec3 c = glow(h) * light * a * 1.7; gl_FragColor = vec4(c, clamp(max(c.r, max(c.g, c.b)), 0.0, 1.0));`
    : `float n = cloud(vec3(at * 1.7 + own.zw * 9.0, state.x * 1.6 + own.x * 5.0)); float body = smoothstep(0.95, 0.25, d + (n - 0.5) * 1.15) * a;
        ${recipe === 'smoke' ? 'float hot = 0.0;' : 'float hot = clamp(h - (n - 0.3) * 1.7 - d * 0.35, 0.0, 1.4);'}
        float day = 0.35 + 0.65 * clamp(0.5 + at.y * 0.35 + (n - 0.5) * 1.3, 0.0, 1.0);
        vec3 dust = ${recipe === 'smoke' ? 'mix(accent, color, day * day) * (0.25 + 0.6 * day)' : 'vec3(0.045, 0.04, 0.038) * (0.5 + day)'}, fire = glow(hot);
        float burning = smoothstep(0.02, 0.45, hot), solid = ${recipe === 'fire' ? 'body * burning * 0.62' : 'body * mix(0.85, 0.9, burning)'};
        gl_FragColor = vec4(mix(dust, fire, burning) * solid, solid);`}
        #include <colorspace_fragment>
      }`,
  });
  const mesh = new T.Mesh(geometry, material);
  mesh.frustumCulled = false; mesh.renderOrder = spark ? 3 : 2;
  trash.push(plane, geometry, material);
  return { mesh, at: (t: number) => { uniforms.time.value = t; } };
}

/** Altura de algo jogado para cima que quica duas vezes no chão e para. */
function tossed(y: number, speed: number, floor: number, t: number, pull = 7) {
  for (let bounce = 0; bounce < 3; bounce++) {
    const lands = (speed + Math.sqrt(speed * speed + 2 * pull * Math.max(0, y - floor))) / pull;
    if (t < lands) return { y: y + speed * t - pull * t * t / 2, still: 0 };
    t -= lands; y = floor; speed = (pull * lands - speed) * 0.34;
  }
  return { y: floor, still: t };
}

/** Pedaços que voam, giram, quicam e param. */
function chunks(s: Solid, count: number, power: number, trash: Trash, color = s.color): Simulation {
  const weightless = s.motion === 'float';
  const geometry = new T.IcosahedronGeometry(0.12, 0), corners = geometry.getAttribute('position');
  for (let i = 0; i < corners.count; i++) { const k = 0.6 + chance(Math.round(corners.getX(i) * 90 + corners.getY(i) * 900 + corners.getZ(i) * 9000), 3) * 0.8; corners.setXYZ(i, corners.getX(i) * k, corners.getY(i) * k * 0.7, corners.getZ(i) * k); }
  geometry.computeVertexNormals();
  const material = new T.MeshStandardMaterial({ color: '#ffffff', roughness: 0.85, metalness: s.finish === 'metal' ? 0.8 : 0.05, flatShading: true }), mesh = new T.InstancedMesh(geometry, material, count), piece = new T.Object3D();
  const [a, b] = [new T.Color(color), new T.Color(color).multiplyScalar(0.35)];
  for (let i = 0; i < count; i++) mesh.setColorAt(i, a.clone().lerp(b, chance(i, 9)));
  mesh.castShadow = mesh.receiveShadow = true; mesh.frustumCulled = false;
  trash.push(geometry, material, mesh);
  const floor = (-1.2 - s.y) / s.size + 0.05;
  return { object: mesh, animate: t => {
    for (let i = 0; i < count; i++) {
      const angle = chance(i, 1) * Math.PI * 2, out = (0.6 + chance(i, 2) * 2.6) * power * s.spread, up = (1.5 + chance(i, 3) * 5) * power, time = Math.max(0, t);
      const { y, still } = weightless ? { y: (chance(i, 3) - 0.5) * 3 * power * (1 - Math.exp(-0.5 * time)), still: 0 } : tossed(0, up, Math.min(0, floor), time), moving = time - still, slide = (1 - Math.exp(-0.9 * moving)) / 0.9 * (weightless ? 0.5 : 1);
      piece.position.set(Math.cos(angle) * out * slide, y, Math.sin(angle) * out * slide);
      piece.rotation.set(chance(i, 4) * 6 + moving * (chance(i, 5) - 0.5) * 9, chance(i, 6) * 6 + moving * (chance(i, 7) - 0.5) * 9, 0);
      piece.scale.setScalar(t < 0 ? 1e-4 : (0.35 + chance(i, 8) ** 3 * 2.4) * (0.5 + s.thick * 2));
      piece.updateMatrix(); mesh.setMatrixAt(i, piece.matrix);
    }
    mesh.instanceMatrix.needsUpdate = true;
  } };
}

/** Superfície de luz: `body` calcula `light`, de 0 a 1 ou mais. */
function energy(geometry: T.BufferGeometry, s: Solid, body: string, trash: Trash, side: T.Side = T.DoubleSide) {
  const uniforms = { time: { value: 0 }, amount: { value: s.amount }, color: { value: new T.Color(s.color) }, accent: { value: new T.Color(s.accent) } };
  const material = new T.ShaderMaterial({
    uniforms, transparent: true, depthWrite: false, toneMapped: false, side,
    blending: T.CustomBlending, blendEquation: T.AddEquation, blendSrc: T.OneFactor, blendDst: T.OneMinusSrcAlphaFactor,
    vertexShader: 'varying vec3 at; varying vec2 on; varying vec3 facing, eye; void main() { at = position; on = uv; vec4 v = modelViewMatrix * vec4(position, 1.0); facing = normalize(normalMatrix * normal); eye = normalize(-v.xyz); gl_Position = projectionMatrix * v; }',
    fragmentShader: `uniform float time, amount; uniform vec3 color, accent; varying vec3 at; varying vec2 on; varying vec3 facing, eye; ${NOISE}
      void main() { float light = 0.0, rim = 1.0 - abs(dot(normalize(facing), normalize(eye))); ${body}
        vec3 shine = mix(accent, color, clamp(light, 0.0, 1.0)) * light; shine = mix(shine, vec3(1.0), smoothstep(1.0, 2.0, light) * 0.85); gl_FragColor = vec4(shine, clamp(max(shine.r, max(shine.g, shine.b)), 0.0, 1.0));
        #include <colorspace_fragment>
      }`,
  });
  const mesh = new T.Mesh(geometry, material);
  mesh.renderOrder = 4; mesh.frustumCulled = false;
  trash.push(geometry, material);
  return { mesh, at: (t: number) => { uniforms.time.value = t; } };
}

const lamp = (group: T.Group, color: string, reach: number) => { const light = new T.PointLight(color, 0, reach, 1.6); group.add(light); return light; };
const many = (s: Solid, base: number) => Math.round(base * Math.min(3, Math.max(0.3, s.count > 1 ? s.count / 40 : 1)));

export const SIMULATIONS: Partial<Record<SolidKind, (s: Solid, trash: Trash) => Simulation>> = {
  fire(s, trash) {
    const group = new T.Group(), flames = particles(s, 'fire', many(s, 150), false, trash), embers = particles(s, 'embers', many(s, 60), true, trash), light = lamp(group, s.color, 14);
    light.position.y = 0.3; group.add(flames.mesh, embers.mesh); trash.push(light);
    return { object: group, animate: t => { flames.at(t); embers.at(t); light.intensity = 9 + Math.sin(t * 17) * 1.4 + Math.sin(t * 29 + 1) * 1.1; } };
  },
  smoke(s, trash) { const p = particles(s, 'smoke', many(s, 110), false, trash); return { object: p.mesh, animate: p.at }; },
  explosion(s, trash) {
    const group = new T.Group(), ball = particles(s, 'explosion', many(s, 190), false, trash), sparks = particles(s, 'sparks', many(s, 220), true, trash), bits = chunks(s, many(s, 46), 0.9 * Math.max(0.4, s.amount), trash, '#4a4038'), light = lamp(group, s.color, 26);
    const wave = energy(new T.RingGeometry(0.72, 1, 96).rotateX(-Math.PI / 2), s, 'float edge = (length(at.xz) - 0.72) / 0.28; light = smoothstep(0.0, 0.85, edge) * smoothstep(1.0, 0.9, edge) * 0.8 * max(0.0, 1.0 - time * 1.5);', trash);
    group.add(ball.mesh, sparks.mesh, bits.object, wave.mesh); trash.push(light);
    return { object: group, animate: t => {
      ball.at(t); sparks.at(t); bits.animate(t); wave.at(t);
      wave.mesh.scale.setScalar(0.01 + (1 - Math.exp(-3.2 * t)) * 4.6 * s.amount);
      light.intensity = 130 * Math.exp(-t * 3.2) * s.amount;
    } };
  },
  debris: (s, trash) => chunks(s, many(s, 120), Math.max(0.2, s.amount), trash),
  rain(s, trash) {
    const n = many(s, 1500), lines = new T.InstancedBufferGeometry(), seeds = new Float32Array(n * 3), quad = new T.PlaneGeometry(1, 1);
    for (let i = 0; i < seeds.length; i++) seeds[i] = chance(i, 1 + i % 3);
    lines.index = quad.index; lines.setAttribute('position', quad.getAttribute('position')); lines.setAttribute('seed', new T.InstancedBufferAttribute(seeds, 3)); lines.instanceCount = n;
    const uniforms = { time: { value: 0 }, amount: { value: s.amount }, thick: { value: 0.006 + s.thick * 0.03 }, color: { value: new T.Color(s.color) }, spread: { value: s.spread } };
    const material = new T.ShaderMaterial({ uniforms, transparent: true, depthWrite: false, toneMapped: false, side: T.DoubleSide,
      vertexShader: 'attribute vec3 seed; uniform float time, amount, thick, spread; varying float along; varying float dim; void main() { float fall = fract(seed.y + time * (1.1 + seed.z * 0.5) * 1.1); vec3 p = vec3((seed.x - 0.5) * 16.0 * spread, 5.0 - fall * 9.0, (seed.z - 0.7) * 14.0); vec3 lean = normalize(vec3(-0.18 * amount, -1.0, 0.0)); p += lean * position.y * (0.35 + seed.z * 0.4) + vec3(fall * -1.6 * amount, 0.0, 0.0); vec4 v = modelViewMatrix * vec4(p, 1.0); v.x += position.x * thick; along = position.y + 0.5; dim = 0.25 + seed.z * 0.5; gl_Position = projectionMatrix * v; }',
      fragmentShader: 'uniform vec3 color; varying float along, dim; void main() { gl_FragColor = vec4(color, dim * smoothstep(0.0, 0.3, along) * smoothstep(1.0, 0.7, along)); \n#include <colorspace_fragment>\n }' });
    const mesh = new T.Mesh(lines, material);
    mesh.frustumCulled = false; mesh.renderOrder = 3; trash.push(quad, lines, material);
    return { object: mesh, animate: t => { uniforms.time.value = t; } };
  },
  lightning(s, trash) {
    const group = new T.Group(), STEPS = 26, BRANCHES = 5, geometry = new T.BufferGeometry(), strip = (STEPS + 1) * 2, points = new Float32Array(strip * BRANCHES * 3), across = new Float32Array(strip * BRANCHES * 2), index: number[] = [];
    for (let b = 0; b < BRANCHES; b++) for (let i = 0; i <= STEPS; i++) { const v = b * strip + i * 2; across.set([0, b, 1, b], v * 2); if (i < STEPS) index.push(v, v + 1, v + 2, v + 1, v + 3, v + 2); }
    geometry.setAttribute('position', new T.BufferAttribute(points, 3)); geometry.setAttribute('normal', new T.BufferAttribute(new Float32Array(points.length).fill(1), 3)); geometry.setAttribute('uv', new T.BufferAttribute(across, 2)); geometry.setIndex(index);
    const bolt = energy(geometry, s, 'float d = abs(on.x - 0.5) * 2.0, power = max(0.0, time); light = (smoothstep(0.22, 0.05, d) * 2.0 + pow(1.0 - d, 3.0) * 0.55) * power * (on.y < 0.5 ? 1.0 : 0.6);', trash), light = lamp(group, s.color, 30);
    group.add(bolt.mesh); trash.push(light);
    return { object: group, animate: t => {
      // Cada raio dura um terço do ciclo, com um segundo clarão no meio.
      const beat = t * 1.3, strike = Math.floor(beat), age = beat - strike, power = age < 0.34 ? Math.max(0, 1 - age * 3) * (age > 0.1 && age < 0.15 ? 0.15 : 1) : 0;
      bolt.at(power * s.amount); light.intensity = power * 90 * s.amount; light.position.set(0, 1, 1); bolt.mesh.visible = power > 0;
      if (!power) return;
      const spine = Array.from({ length: STEPS + 1 }, (_, i) => { const k = i / STEPS; let x = 0; for (const [f, a] of [[2, 0.5], [5, 0.22], [13, 0.09]]) x += (chance(Math.floor(k * f) + strike * 31, f) * (1 - k * f % 1) + chance(Math.floor(k * f) + 1 + strike * 31, f) * (k * f % 1) - 0.5) * a * 2.4; return [x * s.spread, 2.9 - k * 4.1] as const; });
      for (let b = 0; b < BRANCHES; b++) {
        const from = b ? Math.floor(4 + chance(strike * 7 + b, 4) * 14) : 0, lean = (chance(strike * 7 + b, 5) - 0.5) * 2.6, length = b ? 0.25 + chance(strike * 7 + b, 6) * 0.3 : 1;
        for (let i = 0; i <= STEPS; i++) {
          const k = i / STEPS, [sx, sy] = b ? spine[from] : spine[i], x = b ? sx + lean * k * length * 1.6 + (chance(i + b * 50 + strike * 9, 8) - 0.5) * 0.16 * Math.min(1, k * 5) : sx, y = b ? sy - k * length * 1.9 : sy, half = (b ? 0.08 * (1 - k) : 0.2) * (0.5 + s.thick * 2);
          points.set([x - half, y, 0, x + half, y, 0], (b * strip + i * 2) * 3);
        }
      }
      geometry.getAttribute('position').needsUpdate = true;
    } };
  },
  shield(s, trash) {
    const e = energy(new T.SphereGeometry(1.35, 64, 48), s, `vec3 q = normalize(at); vec2 g = vec2(atan(q.z, q.x) * 7.0, asin(clamp(q.y, -1.0, 1.0)) * 7.6); g.x *= mix(0.55, 1.0, sqrt(max(0.0, 1.0 - q.y * q.y)));
      vec2 r = vec2(1.0, 1.7320508), h = r * 0.5, a = mod(g, r) - h, b = mod(g - h, r) - h, c = abs(dot(a, a) < dot(b, b) ? a : b); float edge = max(dot(c, normalize(r)), c.x); float cell = smoothstep(0.42, 0.5, edge);
      float beat = 0.0; for (int i = 0; i < 3; i++) { float k = float(i), when = time * 0.7 + k * 0.37, turn = floor(when) + k * 9.0; vec3 hit = normalize(vec3(sin(turn * 12.9), sin(turn * 7.7) * 0.6, cos(turn * 5.3) * 0.5 + 0.6)); float d = acos(clamp(dot(q, hit), -1.0, 1.0)); beat += smoothstep(0.16, 0.0, abs(d - fract(when) * 1.7)) * (1.0 - fract(when)); }
      light = pow(rim, 2.6) * 1.1 + cell * (0.16 + beat * 0.9 + pow(rim, 2.0) * 0.4) + beat * 0.22; light *= amount * (0.9 + 0.1 * sin(time * 9.0));`, trash, T.DoubleSide);
    return { object: e.mesh, animate: e.at };
  },
  portal(s, trash) {
    const group = new T.Group(), sparks = particles(s, 'portal', many(s, 900), true, trash), light = lamp(group, s.color, 16);
    const ring = energy(new T.RingGeometry(1.02, 1.5, 128, 1), s, 'float d = length(at.xy), a = atan(at.y, at.x); float n = cloud(vec3(cos(a) * 3.0, sin(a) * 3.0, time * 1.6)); light = smoothstep(0.2, 0.0, abs(d - 1.25 - (n - 0.5) * 0.2)) * (0.9 + n * 1.5);', trash);
    const inside = energy(new T.CircleGeometry(1.24, 96), s, 'float d = length(at.xy) / 1.24, a = atan(at.y, at.x); light = cloud(vec3(at.xy * 1.6 + vec2(cos(a + d * 4.0 - time), sin(a + d * 4.0 - time)), time * 0.4)) * 0.35 * smoothstep(0.0, 1.0, d);', trash);
    group.add(inside.mesh, ring.mesh, sparks.mesh); trash.push(light); light.position.z = 0.8;
    return { object: group, animate: t => { const open = 1 - (1 - Math.min(1, Math.max(0, t / 0.9))) ** 3; group.children.forEach(x => x.scale.setScalar(Math.max(1e-3, open))); sparks.at(t); ring.at(t); inside.at(t); light.intensity = open * (10 + Math.sin(t * 21) * 1.5); } };
  },
  beam(s, trash) {
    const group = new T.Group(), radius = 0.1 + s.thick * 0.5, long = 12, light = lamp(group, s.color, 18);
    const core = energy(new T.CylinderGeometry(radius, radius, long, 32, 1, true).rotateZ(Math.PI / 2), s, 'float n = cloud(vec3(at.x * 1.6 - time * 9.0, at.y * 5.0, at.z * 5.0)); light = pow(1.0 - rim, 1.5) * (1.1 + n * 1.5) * amount;', trash, T.FrontSide);
    const halo = energy(new T.CylinderGeometry(radius * 2.6, radius * 2.6, long, 32, 1, true).rotateZ(Math.PI / 2), s, 'float n = cloud(vec3(at.x * 2.2 - time * 13.0, at.y * 3.0 + time, at.z * 3.0)); light = pow(1.0 - rim, 3.0) * smoothstep(0.35, 0.8, n) * 0.8 * amount;', trash, T.FrontSide);
    group.add(core.mesh, halo.mesh); trash.push(light);
    return { object: group, animate: t => { core.at(t); halo.at(t); const k = 1 + Math.sin(t * 40) * 0.05; core.mesh.scale.set(1, k, k); light.intensity = 14 + Math.sin(t * 33) * 2; } };
  },
};
