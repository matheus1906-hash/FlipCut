// Material físico com texturas calculadas na placa: não têm emenda, não dependem de imagem e grudam na peça.
import * as T from 'three';
import type { Solid, Surface, TextureKind } from '../core/scene';

const TOOLS = /* glsl */`
float dice3(vec3 p) { p = fract(p * vec3(.1031, .11369, .13787)); p += dot(p, p.yzx + 19.19); return fract((p.x + p.y) * p.z); }
vec3 dice33(vec3 p) { return vec3(dice3(p), dice3(p + 17.3), dice3(p + 41.7)); }
float mist(vec3 p) {
  vec3 i = floor(p), f = fract(p); f = f * f * f * (f * (f * 6. - 15.) + 10.);
  return mix(mix(mix(dice3(i), dice3(i + vec3(1,0,0)), f.x), mix(dice3(i + vec3(0,1,0)), dice3(i + vec3(1,1,0)), f.x), f.y),
    mix(mix(dice3(i + vec3(0,0,1)), dice3(i + vec3(1,0,1)), f.x), mix(dice3(i + vec3(0,1,1)), dice3(i + vec3(1,1,1)), f.x), f.y), f.z);
}
float mists(vec3 p) { float s = 0., a = .5; for (int i = 0; i < 5; i++) { s += a * mist(p); p = p * 2.03 + 3.1; a *= .5; } return s; }
/** Distâncias ao ponto mais próximo e ao segundo. */
vec2 cells(vec3 p) {
  vec3 i = floor(p), f = fract(p); vec2 d = vec2(9.);
  for (int x = -1; x < 2; x++) for (int y = -1; y < 2; y++) for (int z = -1; z < 2; z++) {
    vec3 g = vec3(x, y, z), r = g + dice33(i + g) - f; float k = dot(r, r);
    if (k < d.x) d = vec2(k, d.x); else if (k < d.y) d.y = k;
  }
  return sqrt(d);
}
/** Degrau com borda macia, sem serrilhado de longe. */
float edge(float at, float v) { float w = fwidth(v) + vague * .5 + 1e-4; return smoothstep(at - w, at + w, v); }
`;
/** Cada textura devolve de 0 (primeira cor) a 1 (segunda cor). */
const PATTERNS: Record<Exclude<TextureKind, 'none'>, string> = {
  checker: 'vec3 q = sin((p + .013) * 3.14159265); return edge(0., q.x * q.y * q.z);',
  stripes: 'return edge(0., sin(p.y * 6.2831853));',
  dots: 'vec3 q = fract(p) - .5; return 1. - edge(.32, length(q));',
  gradient: 'return smoothstep(-.5, .5, p.y / max(size, .01));',
  bricks: 'float row = floor(p.y * 2.), x = p.x + p.z + mod(row, 2.) * .5; vec2 q = abs(vec2(fract(x), fract(p.y * 2.)) - .5); return max(edge(.47, q.x), edge(.44, q.y));',
  noise: 'float v = mists(p); return smoothstep(.5 - vague * .5 - .02, .5 + vague * .5 + .02, v);',
  marble: 'float v = abs(sin(p.x * 1.6 + mists(p * 1.3) * 7.)); return 1. - smoothstep(0., .25 + vague, v);',
  wood: 'float r = length(p.xz * vec2(1., 1.15)) * 5. + mists(p * vec3(1.2, .25, 1.2)) * 3.; float g = fract(r); return smoothstep(0., .8, g) * (1. - smoothstep(.85, 1., g)) * .8 + mist(p * vec3(26., 1.4, 26.)) * .25;',
  cells: 'return smoothstep(0., .4 + vague, cells(p).x);',
  cracks: 'vec2 d = cells(p + mists(p) * .3); return 1. - smoothstep(0., .03 + vague * .2, d.y - d.x);',
  waves: 'return .5 + .5 * sin(length(p.xz) * 6.2831853 + mists(p) * 2.);',
  magic: 'float a = sin((p.x + p.y + p.z) * 2.), b = cos((-p.x + p.y - p.z) * 2.3 + a * 2.), c = sin((-p.x - p.y + p.z) * 1.7 + b * 2.5); return .5 + .5 * sin(a + b + c * 2.);',
  leather: 'vec2 d = cells(p * 2.); return (1. - smoothstep(0., .18, d.y - d.x)) * .8 + mist(p * 14.) * .2;',
  rust: 'float v = mists(p * 1.4) + (mist(p * 9.) - .5) * .35; return smoothstep(.5 - vague * .3, .56 + vague * .3, v);',
  scales: 'float row = floor(p.y * 2.); vec2 q = vec2(fract((p.x + p.z) + mod(row, 2.) * .5) - .5, fract(p.y * 2.)); return smoothstep(.2, .75, length(q * vec2(1.2, 1.)));',
  weave: 'vec2 q = vec2(p.x + p.z, p.y) * 2.; float o = mod(floor(q.x) + floor(q.y), 2.); vec2 f = fract(q) - .5; return .15 + .85 * (o > .5 ? abs(f.x) * 2. : abs(f.y) * 2.);',
};

export function surfaceMaterial(s: Solid, x: Surface, color: string, accent: string): T.MeshPhysicalMaterial {
  const clear = x.alpha < 1, m = new T.MeshPhysicalMaterial({
    color, roughness: Math.max(0.02, x.rough), metalness: x.metal, emissive: x.glow ? color : '#000000', emissiveIntensity: x.glow, clearcoat: x.clear, clearcoatRoughness: 0.08,
    transmission: x.glass, ior: x.ior, thickness: x.glass ? 0.6 : 0, attenuationColor: new T.Color(color), attenuationDistance: 2.5,
    sheen: x.velvet, sheenRoughness: 0.4, sheenColor: new T.Color(accent), iridescence: x.rainbow, iridescenceIOR: 1.6, transparent: clear, opacity: x.alpha, depthWrite: !clear, side: clear || x.glass || s.kind === 'plane' ? T.DoubleSide : T.FrontSide,
  });
  if (x.texture === 'none' && !x.bump) return m;
  const uniforms = { second: { value: new T.Color(accent) }, patternScale: { value: x.scale }, vague: { value: x.blur }, bumpy: { value: x.bump } }, body = x.texture === 'none' ? 'return mists(p);' : PATTERNS[x.texture];
  m.customProgramCacheKey = () => `superficie:${x.texture}`;
  m.onBeforeCompile = shader => {
    Object.assign(shader.uniforms, uniforms);
    shader.vertexShader = shader.vertexShader.replace('#include <common>', '#include <common>\nvarying vec3 vSpot;').replace('#include <begin_vertex>', '#include <begin_vertex>\nvSpot = position;');
    shader.fragmentShader = shader.fragmentShader
      .replace('#include <common>', `#include <common>\nvarying vec3 vSpot;\nuniform vec3 second;\nuniform float patternScale, vague, bumpy;\n${TOOLS}\nfloat pattern(vec3 p) { float size = patternScale; ${body} }`)
      .replace('#include <color_fragment>', `#include <color_fragment>\nfloat mark = clamp(pattern(vSpot * patternScale), 0., 1.);\n${x.texture === 'none' ? '' : 'diffuseColor.rgb = mix(diffuseColor.rgb, second, mark);'}`)
      .replace('#include <normal_fragment_maps>', `#include <normal_fragment_maps>
        if (bumpy != 0.) {
          // Inclina a luz conforme o desenho sobe ou desce, medindo na própria tela.
          vec3 sx = dFdx(vViewPosition), sy = dFdy(vViewPosition), r1 = cross(sy, normal), r2 = cross(normal, sx);
          float det = dot(sx, r1); vec3 along = dFdx(vSpot) * patternScale, across = dFdy(vSpot) * patternScale;
          vec2 slope = (vec2(pattern(vSpot * patternScale + along), pattern(vSpot * patternScale + across)) - mark) * bumpy * -.06;
          normal = normalize(abs(det) * normal - sign(det) * (slope.x * r1 + slope.y * r2));
        }`)
      .replace('#include <emissivemap_fragment>', `#include <emissivemap_fragment>\n${x.texture === 'none' ? '' : 'totalEmissiveRadiance *= 1. - mark;'}`);
  };
  return m;
}
