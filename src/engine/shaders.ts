// Convenção: em toda imagem de trabalho, v = 0 é o topo. Só a passagem final, para a tela, inverte.
import type { EffectType } from '../core/catalog/effects';
import type { TransitionType } from '../core/catalog/transitions';
import { profileCode, type CameraProfile } from '../core/catalog/cameras';
import { BLENDS } from '../core/types';

const HEAD = `#version 300 es
precision highp float; precision highp sampler3D;
in vec2 uv; out vec4 result;
const vec3 LUMA = vec3(.2126, .7152, .0722);
float luma(vec3 c) { return dot(c, LUMA); }
mat2 rot(float a) { float s = sin(a), c = cos(a); return mat2(c, s, -s, c); }
`;

const RANDOM = `
float rnd(vec2 p) { vec3 q = fract(vec3(p.xyx) * .1031); q += dot(q, q.yzx + 33.33); return fract((q.x + q.y) * q.z); }
float noise(vec2 p) {
  vec2 i = floor(p), f = fract(p); f = f * f * (3. - 2. * f);
  return mix(mix(rnd(i), rnd(i + vec2(1, 0)), f.x), mix(rnd(i + vec2(0, 1)), rnd(i + vec2(1, 1)), f.x), f.y);
}
`;

// O padrão deixa `smoothstep` indefinido quando o início é maior que o fim, e o catálogo usa isso para rampas que descem.
const RAMP = `
float ramp(float a, float b, float x) { float k = clamp((x - a) / (b - a), 0., 1.); return k * k * (3. - 2. * k); }
vec2 ramp(float a, float b, vec2 x) { return vec2(ramp(a, b, x.x), ramp(a, b, x.y)); }
vec3 ramp(float a, float b, vec3 x) { return vec3(ramp(a, b, x.x), ramp(a, b, x.y), ramp(a, b, x.z)); }
vec2 ramp(vec2 a, vec2 b, vec2 x) { return vec2(ramp(a.x, b.x, x.x), ramp(a.y, b.y, x.y)); }
vec3 ramp(vec3 a, vec3 b, vec3 x) { return vec3(ramp(a.x, b.x, x.x), ramp(a.y, b.y, x.y), ramp(a.z, b.z, x.z)); }
#define smoothstep ramp
`;

/** Forma com borda macia, usada para limitar um nó de cor ou recortar um clipe. */
const WINDOW = `
uniform int wShape; uniform vec2 wCenter, wSize; uniform float wRotation, wFeather, aspect; uniform bool wInvert;
float window(vec2 p) {
  if (wShape == 0) return 1.;
  vec2 d = rot(-wRotation) * ((p - wCenter) * vec2(aspect, 1)) / (wSize * .5 * vec2(aspect, 1));
  float r = wShape == 1 ? length(d) : wShape == 2 ? max(abs(d.x), abs(d.y)) : 1. + d.y * .5;
  float m = smoothstep(1. + wFeather * .5 + .004, 1. - wFeather * .5 - .004, r);
  return wInvert ? 1. - m : m;
}
`;

/** Preenche a imagem de trabalho inteira. */
export const FULL_VERTEX = `#version 300 es
in vec2 pos; out vec2 uv;
void main() { uv = pos; gl_Position = vec4(pos * 2. - 1., 0, 1); }`;

/** Posiciona o clipe no quadro. */
export const PLACE_VERTEX = `#version 300 es
in vec2 pos; out vec2 uv, place;
uniform vec2 frame, size, offset; uniform vec3 tilt; uniform float rotation; uniform bool mirror;
void main() {
  place = pos;
  uv = vec2(mirror ? 1. - pos.x : pos.x, pos.y);
  vec2 p = (pos - .5) * size;
  float s = sin(rotation), c = cos(rotation);
  p = vec2(p.x * c - p.y * s, p.x * s + p.y * c);
  // Inclinação com perspectiva: dividir por w afasta o que está longe e mantém a imagem reta sobre o plano.
  vec3 q = vec3(p.x * cos(tilt.y), p.y, -p.x * sin(tilt.y));
  q = vec3(q.x, q.y * cos(tilt.x) - q.z * sin(tilt.x), q.y * sin(tilt.x) + q.z * cos(tilt.x));
  float w = 1. - q.z / (1.8 * max(frame.x, frame.y)) - tilt.z;
  gl_Position = vec4(q.xy / frame * 2. + offset * 2. * w, 0, w);
}`;

const HSL = `
float lumOf(vec3 c) { return dot(c, vec3(.3, .59, .11)); }
float satOf(vec3 c) { return max(c.r, max(c.g, c.b)) - min(c.r, min(c.g, c.b)); }
vec3 setLum(vec3 c, float l) {
  c += l - lumOf(c);
  float n = min(c.r, min(c.g, c.b)), x = max(c.r, max(c.g, c.b));
  if (n < 0.) c = l + (c - l) * l / max(l - n, 1e-5);
  if (x > 1.) c = l + (c - l) * (1. - l) / max(x - l, 1e-5);
  return c;
}
vec3 setSat(vec3 c, float s) { float n = min(c.r, min(c.g, c.b)), d = satOf(c); return d > 0. ? (c - n) * s / d : vec3(0); }
`;

const HARD = 'mix(2. * b * s, 1. - 2. * (1. - b) * (1. - s), step(.5, s))';
const BLEND_CODE: Record<(typeof BLENDS)[number], string> = {
  normal: 's', multiply: 'b * s', screen: 'b + s - b * s', add: 'min(b + s, 1.)',
  overlay: 'mix(2. * b * s, 1. - 2. * (1. - b) * (1. - s), step(.5, b))', hardlight: HARD,
  softlight: 'mix(b - (1. - 2. * s) * b * (1. - b), b + (2. * s - 1.) * (sqrt(b) - b), step(.5, s))',
  darken: 'min(b, s)', lighten: 'max(b, s)', dodge: 'min(b / max(1. - s, 1e-4), 1.)', burn: '1. - min((1. - b) / max(s, 1e-4), 1.)',
  linearburn: 'max(b + s - 1., 0.)', vividlight: 'mix(1. - min((1. - b) / max(2. * s, 1e-4), 1.), min(b / max(2. - 2. * s, 1e-4), 1.), step(.5, s))',
  difference: 'abs(b - s)', exclusion: 'b + s - 2. * b * s', subtract: 'max(b - s, 0.)', divide: 'min(b / max(s, 1e-4), 1.)',
  hue: 'setLum(setSat(s, satOf(b)), lumOf(b))', saturation: 'setLum(setSat(b, satOf(s)), lumOf(b))',
  color: 'setLum(s, lumOf(b))', luminosity: 'setLum(b, lumOf(s))',
  linearlight: 'clamp(b + 2. * s - 1., 0., 1.)', pinlight: 'mix(min(b, 2. * s), max(b, 2. * s - 1.), step(.5, s))', hardmix: 'step(1., b + s)',
  darkercolor: 'lumOf(s) < lumOf(b) ? s : b', lightercolor: 'lumOf(s) > lumOf(b) ? s : b', dissolve: 's',
};

/** Coloca o clipe sobre o que já foi desenhado. Com `mode` negativo, a própria placa faz a mistura. */
export const PLACE_FRAGMENT = `${HEAD}${WINDOW}${HSL}
in vec2 place;
uniform sampler2D image, behind; uniform vec2 frame; uniform float opacity; uniform int mode;
vec3 blend(vec3 b, vec3 s) {
  switch (mode) {
${BLENDS.map((name, i) => `    case ${i}: return ${BLEND_CODE[name]};`).join('\n')}
  }
  return s;
}
void main() {
  // Suaviza a borda de clipes girados.
  vec2 edge = min(place, 1. - place) / max(fwidth(place), vec2(1e-6));
  vec4 s = texture(image, uv) * opacity * window(place) * clamp(min(edge.x, edge.y) + .5, 0., 1.);
  if (mode < 0) { result = s; return; }
  // Dissolver: cada ponto aparece inteiro ou some, conforme a transparência.
  if (mode == ${BLENDS.indexOf('dissolve')}) s = step(fract(sin(dot(floor(gl_FragCoord.xy), vec2(12.9898, 78.233))) * 43758.5453) + 1e-4, s.a) * s / max(s.a, 1e-5);
  vec4 b = texture(behind, gl_FragCoord.xy / frame);
  vec3 mixed = blend(clamp(b.rgb / max(b.a, 1e-5), 0., 1.), clamp(s.rgb / max(s.a, 1e-5), 0., 1.));
  result = vec4(s.rgb * (1. - b.a) + b.rgb * (1. - s.a) + mixed * s.a * b.a, s.a + b.a - s.a * b.a);
}`;

/** Converte o sinal logarítmico de uma câmera para as cores da tela. */
export const profileFragment = (p: CameraProfile) => `${HEAD}
uniform sampler2D image;
void main() {
  vec4 t = texture(image, uv);
  vec3 x = clamp(t.rgb / max(t.a, 1e-5), 0., 1.);
  ${profileCode(p)}
  light = max(light, 0.);
  // Curva de tela com ombro suave: o cinza médio fica no lugar e os brilhos muito fortes não estouram de uma vez.
  float peak = max(light.r, max(light.g, light.b)), soft = peak > .6 ? .6 + .4 * (1. - exp(-(peak - .6) / .9)) : peak;
  light *= peak > 0. ? soft / peak : 1.;
  result = vec4(clamp(pow(light, vec3(1. / 2.2)), 0., 1.) * t.a, t.a);
}`;

/** Recorta pela cor do fundo. */
export const KEY_FRAGMENT = `${HEAD}
uniform sampler2D image; uniform vec3 keyColor; uniform float similarity, softness, spill, shrink, smoothness, aspect; uniform int mode;
vec2 chroma(vec3 c) { return vec2(dot(c, vec3(-.1146, -.3854, .5)), dot(c, vec3(.5, -.4542, -.0458))); }
float matte(vec2 p) {
  vec4 t = texture(image, p);
  vec3 c = t.rgb / max(t.a, 1e-5);
  // Por cor, pelas partes claras ou pelas escuras.
  float away = mode == 0 ? distance(chroma(c), chroma(keyColor)) : mode == 1 ? 1. - luma(c) : luma(c);
  return t.a * smoothstep(similarity * .5, similarity * .5 + softness * .5 + .001, away);
}
void main() {
  vec4 t = texture(image, uv);
  vec3 c = t.rgb / max(t.a, 1e-5);
  float a = matte(uv);
  if (shrink + smoothness > 0.) {
    // Encolhe o recorte para dentro e suaviza o contorno.
    float least = a, sum = a, r = (shrink + smoothness) * .006;
    for (int i = 0; i < 16; i++) {
      float f = float(i) * 2.39996, m = matte(uv + vec2(cos(f), sin(f) * aspect) * r * sqrt((float(i) + 1.) / 16.));
      least = min(least, m); sum += m;
    }
    a = mix(mix(a, least, min(1., shrink * 4.)), min(a, sum / 17.), smoothness * .8);
  }
  // Tira o reflexo da cor do fundo que sobra na pessoa.
  if (mode == 0) {
    vec3 clean = c;
    if (keyColor.g > max(keyColor.r, keyColor.b)) clean.g = min(c.g, max(c.r, c.b));
    else if (keyColor.b > keyColor.r) clean.b = min(c.b, max(c.r, c.g));
    else clean.r = min(c.r, max(c.g, c.b));
    c = mix(c, clean + (luma(c) - luma(clean)) * .5, spill);
  }
  result = vec4(c * a, a);
}`;

/** Um nó de cor: primárias, rodas, curvas, LUT e vinheta, limitados pela janela e pelo qualificador. */
export const NODE_FRAGMENT = `${HEAD}${WINDOW}
uniform sampler2D image, curves; uniform sampler3D lut;
uniform float amount, vignette, lutMix, lutSize;
uniform float pivot, vibrance, hueShift, detail;
uniform float exposure, contrast, saturation, temperature, tint, shadows, highlights;
uniform vec3 lift, gamma, gain, offset, dark, middle, bright;
uniform bool curvesOn, qualifierOn, showSelection;
uniform float hue, hueWidth, satMin, satMax, lumMin, lumMax, softness;

vec3 hsl(vec3 c) {
  float x = max(c.r, max(c.g, c.b)), d = x - min(c.r, min(c.g, c.b));
  float h = d < 1e-5 ? 0. : x == c.r ? mod((c.g - c.b) / d, 6.) : x == c.g ? (c.b - c.r) / d + 2. : (c.r - c.g) / d + 4.;
  return vec3(h / 6., d / max(x, 1e-5), luma(c));
}
// Linhas da tabela: 0 tons, 1 por matiz, 2 por saturação e brilho.
vec4 curveAt(float x, float row) { return texture(curves, vec2((clamp(x, 0., 1.) * 255. + .5) / 256., (row + .5) / 3.)); }
// Gira a cor em torno do eixo dos cinzas, sem mudar o brilho.
vec3 turn(vec3 c, float a) {
  const vec3 axis = vec3(.57735);
  float l = luma(c), k = cos(a);
  c = c * k - cross(axis, c) * sin(a) + axis * dot(axis, c) * (1. - k);
  return c + l - luma(c);
}
// Diferença entre o ponto e a média ao redor: é o que dá presença às texturas.
float relief() {
  float sum = 0.;
  for (int i = 0; i < 12; i++) {
    float a = float(i) * 2.39996, r = .022 * sqrt((float(i) + .5) / 12.);
    vec4 t = texture(image, uv + vec2(cos(a) / aspect, sin(a)) * r);
    sum += luma(t.rgb / max(t.a, 1e-5));
  }
  vec4 t = texture(image, uv);
  return luma(t.rgb / max(t.a, 1e-5)) - sum / 12.;
}

vec3 applyCurves(vec3 c) {
  c = vec3(curveAt(c.r, 0.).a, curveAt(c.g, 0.).a, curveAt(c.b, 0.).a);
  c = clamp(vec3(curveAt(c.r, 0.).r, curveAt(c.g, 0.).g, curveAt(c.b, 0.).b), 0., 1.);
  vec3 q = hsl(c), k = curveAt(q.x, 1.).rgb - .5, s = vec3(curveAt(q.y, 2.).r, curveAt(q.z, 2.).g, curveAt(q.y, 2.).b) - .5;
  float l = q.z, strength = smoothstep(0., .1, q.y);
  c = turn(c, k.x * 2.0944 * strength);
  c = mix(vec3(l), c, max(0., (1. + k.y * 2.) * (1. + s.x * 2.) * (1. + s.y * 2.)));
  return clamp(c * exp2((k.z + s.z) * 2. * strength), 0., 1.);
}

vec3 grade(vec3 c) {
  // Exposição e balanço de branco em luz linear, como numa câmera.
  vec3 light = exp2(vec3(exposure * 2. + temperature * .4 + tint * .15,
                         exposure * 2. - tint * .3,
                         exposure * 2. - temperature * .4 + tint * .15));
  c = pow(pow(c, vec3(2.2)) * light, vec3(1. / 2.2));
  c = c * gain + lift * (1. - c) + offset;
  c = pow(max(c, 0.), gamma);
  float l = clamp(luma(c), 0., 1.);
  c += shadows * 1.05 * (1. - l) * (1. - l) * l + highlights * .35 * l * l;
  float low = 1. - smoothstep(.12, .45, l), high = smoothstep(.55, .88, l);
  c += dark * low + bright * high + middle * (1. - low) * (1. - high);
  if (detail != 0.) c += relief() * detail * 1.4;
  c = (c - pivot) * (contrast >= 0. ? 1. + contrast : 1. + contrast * .8) + pivot;
  if (hueShift != 0.) c = turn(c, hueShift * 3.14159);
  // A cor viva reforça mais o que está apagado, e poupa pele e tons já fortes.
  float vivid = 1. + saturation + vibrance * (1. - hsl(clamp(c, 0., 1.)).y);
  c = clamp(mix(vec3(luma(c)), c, max(0., vivid)), 0., 1.);
  if (curvesOn) c = applyCurves(c);
  if (lutMix > 0.) c = mix(c, texture(lut, c * (lutSize - 1.) / lutSize + .5 / lutSize).rgb, lutMix);
  return c * (1. - vignette * smoothstep(.35, .95, length((uv - .5) * 1.3)));
}

float range(float v, float low, float high) {
  return smoothstep(low - softness - .001, low, v) * smoothstep(high + softness + .001, high, v);
}
float selection(vec3 c) {
  float m = window(uv);
  if (!qualifierOn) return m;
  vec3 q = hsl(c);
  float away = abs(fract(q.x - hue + .5) - .5);
  return m * smoothstep(hueWidth * .5 + softness * .3 + .001, hueWidth * .5, away) * range(q.y, satMin, satMax) * range(q.z, lumMin, lumMax);
}

void main() {
  vec4 t = texture(image, uv);
  vec3 c = clamp(t.rgb / max(t.a, 1e-5), 0., 1.);
  float m = selection(c);
  if (showSelection) c = mix(vec3(luma(c) * .25), c, m); else c = mix(c, clamp(grade(c), 0., 1.), m * amount);
  result = vec4(c * t.a, t.a);
}`;

/** Efeitos medem detalhes numa tela de referência de 1080 linhas: o preview leve e a exportação em 4K saem iguais. */
export const effectFragment = (e: EffectType) => e.module ? pluginEffect(e) : `${HEAD}${RANDOM}${RAMP}${e.head ?? ''}
uniform sampler2D image; uniform float aspect, time${e.params.map((_, i) => `, p${i}`).join('')};
vec4 src(vec2 p) { return texture(image, p); }
void main() {
  vec2 size = vec2(aspect, 1) * 1080.; vec4 c;
  ${e.code}
  c.a = clamp(c.a, 0., 1.); result = vec4(clamp(c.rgb, 0., c.a), c.a);
}`;

export const transitionFragment = (t: TransitionType) => t.module ? pluginTransition(t) : `${HEAD}${RANDOM}${RAMP}
uniform sampler2D from, to; uniform float aspect, k;
vec4 A(vec2 p) { return texture(from, p); }
vec4 B(vec2 p) { return texture(to, p); }
void main() {
  vec4 c;
  ${t.code}
  c.a = clamp(c.a, 0., 1.); result = vec4(clamp(c.rgb, 0., c.a), c.a);
}`;

// Plugins usam a convenção deles: origem embaixo à esquerda e cor sem multiplicar pela transparência.
const PLUGIN_HEAD = `#version 300 es
precision highp float; precision highp int;
in vec2 uv; out vec4 flipOut;
#define flipUv uv
`;
const pluginEffect = (e: EffectType) => `${PLUGIN_HEAD}
uniform sampler2D flipImage; uniform float flipAspect, flipTime${e.params.map((_, i) => `, flipP${i}`).join('')};
vec4 isfColor;
#define isf_FragNormCoord vec2(uv.x, 1. - uv.y)
#define vv_FragNormCoord isf_FragNormCoord
#define RENDERSIZE vec2(flipAspect * 1080., 1080.)
#define gl_FragCoord vec4(isf_FragNormCoord * RENDERSIZE, 0., 1.)
#define gl_FragColor isfColor
#define TIME flipTime
#define TIMEDELTA .0166667
#define FRAMEINDEX int(flipTime * 60.)
#define DATE vec4(2026., 1., 1., flipTime)
#define PASSINDEX 0
vec4 isfAt(vec2 q) { vec4 t = texture(flipImage, vec2(q.x, 1. - q.y)); return vec4(t.rgb / max(t.a, 1e-5), t.a); }
#define IMG_NORM_PIXEL(i, q) isfAt(q)
#define IMG_PIXEL(i, q) isfAt((q) / RENDERSIZE)
#define IMG_THIS_PIXEL(i) isfAt(isf_FragNormCoord)
#define IMG_THIS_NORM_PIXEL(i) isfAt(isf_FragNormCoord)
#define IMG_SIZE(i) RENDERSIZE
${e.module}
#undef gl_FragColor
void main() {
  isfColor = vec4(0);
  isfMain();
  vec4 c = clamp(isfColor, 0., 1.);
  flipOut = mix(texture(flipImage, uv), vec4(c.rgb * c.a, c.a), ${e.code});
}`;
const pluginTransition = (t: TransitionType) => `${PLUGIN_HEAD}
uniform sampler2D flipFrom, flipTo; uniform float ratio, progress;
vec4 getFromColor(vec2 q) { return texture(flipFrom, vec2(q.x, 1. - q.y)); }
vec4 getToColor(vec2 q) { return texture(flipTo, vec2(q.x, 1. - q.y)); }
${t.module}
void main() {
  vec4 c = transition(vec2(uv.x, 1. - uv.y));
  float a = clamp(c.a, 0., 1.);
  flipOut = vec4(clamp(c.rgb, 0., a), a);
}`;

/** Média gaussiana sobre um nível já reduzido da imagem: desfoque amplo com poucas leituras. */
export const BLUR_FRAGMENT = `${HEAD}
uniform sampler2D image; uniform vec2 spread; uniform float lod;
void main() {
  vec4 sum = vec4(0); float total = 0.;
  for (int x = -3; x <= 3; x++) for (int y = -3; y <= 3; y++) {
    vec2 d = vec2(x, y);
    float w = exp(-dot(d, d) / 6.);
    sum += textureLod(image, uv + d * spread, lod) * w;
    total += w;
  }
  result = sum / total;
}`;

/** Leva o resultado à tela. O ruído de menos de um nível evita faixas em céus e degradês. */
export const PRESENT_FRAGMENT = `${HEAD}${RANDOM}
uniform sampler2D image;
void main() {
  vec3 c = texture(image, vec2(uv.x, 1. - uv.y)).rgb;
  result = vec4(c + (rnd(gl_FragCoord.xy) - .5) / 256., 1);
}`;
