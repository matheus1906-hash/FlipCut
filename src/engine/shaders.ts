export const VERTEX = `#version 300 es
in vec2 pos; out vec2 uv;
uniform vec2 frame, size, offset; uniform float rotation; uniform bool mirror;
void main() {
  uv = vec2(mirror ? 1. - pos.x : pos.x, pos.y);
  vec2 p = (pos - .5) * size;
  float s = sin(rotation), c = cos(rotation);
  p = vec2(p.x * c - p.y * s, p.x * s + p.y * c) + offset * frame;
  gl_Position = vec4(p.x / frame.x * 2., -p.y / frame.y * 2., 0, 1);
}`;

export const FRAGMENT = `#version 300 es
precision highp float; precision highp sampler3D;
in vec2 uv; out vec4 result;
uniform sampler2D image; uniform sampler3D lut;
uniform vec2 frame;
uniform float opacity, reveal, vignette, lutMix, lutSize;
uniform float exposure, contrast, saturation, temperature, tint, shadows, highlights;
uniform vec3 lift, gamma, gain, keyColor;
uniform float keySimilarity, keySoftness; uniform bool keyOn;

const vec3 LUMA = vec3(.2126, .7152, .0722);

vec2 chroma(vec3 c) { return vec2(dot(c, vec3(-.1146, -.3854, .5)), dot(c, vec3(.5, -.4542, -.0458))); }

vec3 grade(vec3 c) {
  // Exposição e balanço de branco em luz linear, como numa câmera.
  vec3 light = exp2(vec3(exposure * 2. + temperature * .4 + tint * .15,
                         exposure * 2. - tint * .3,
                         exposure * 2. - temperature * .4 + tint * .15));
  c = pow(pow(c, vec3(2.2)) * light, vec3(1. / 2.2));
  c = c * gain + lift * (1. - c);
  c = pow(max(c, 0.), gamma);
  float l = clamp(dot(c, LUMA), 0., 1.);
  c += shadows * 1.05 * (1. - l) * (1. - l) * l + highlights * .35 * l * l;
  c = (c - .5) * (contrast >= 0. ? 1. + contrast : 1. + contrast * .8) + .5;
  c = clamp(mix(vec3(dot(c, LUMA)), c, 1. + saturation), 0., 1.);
  if (lutMix > 0.) c = mix(c, texture(lut, c * (lutSize - 1.) / lutSize + .5 / lutSize).rgb, lutMix);
  return c;
}

void main() {
  if (gl_FragCoord.x > reveal * frame.x) discard;
  vec4 t = texture(image, uv);
  vec3 c = t.a > 0. ? t.rgb / t.a : vec3(0);
  float a = t.a * opacity;
  if (keyOn) {
    float d = distance(chroma(c), chroma(keyColor));
    a *= smoothstep(keySimilarity * .5, keySimilarity * .5 + keySoftness * .5 + .001, d);
    // Tira o reflexo verde ou azul que sobra nas bordas.
    if (keyColor.g > keyColor.b) c.g = min(c.g, max(c.r, c.b)); else c.b = min(c.b, max(c.r, c.g));
  }
  c = grade(c);
  c *= 1. - vignette * smoothstep(.35, .95, length((uv - .5) * 1.3));
  result = vec4(clamp(c, 0., 1.) * a, a);
}`;

export const BLUR_VERTEX = `#version 300 es
in vec2 pos; out vec2 uv;
void main() { uv = pos; gl_Position = vec4(pos * 2. - 1., 0, 1); }`;

/** Média gaussiana sobre um nível já reduzido da imagem: desfoque amplo com poucas leituras. */
export const BLUR_FRAGMENT = `#version 300 es
precision highp float;
in vec2 uv; out vec4 result;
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
