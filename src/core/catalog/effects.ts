// Catálogo de efeitos. Cada um é um trecho de GLSL que recebe `uv` (0 a 1, topo à esquerda) e devolve a cor em `c`.
// Disponível no trecho: src(uv), rnd(v2), noise(v2), luma(rgb), rot(ângulo), aspect, size, time, p0..p3.

import { fx, p, type EffectType } from './define';
import { COLOR_EFFECTS } from './effects-color';
import { CREATIVE_EFFECTS } from './effects-creative';
import { PARTICLE_EFFECTS } from './effects-particles';
import { GRAPHIC_EFFECTS } from './effects-graphics';
import { STUDIO_EFFECTS } from './effects-studio';

export type { EffectCategory, EffectParam, EffectType } from './define';

const EDGE = `vec2 e = 1.5 / size;
  float gx = luma(src(uv + vec2(e.x, 0)).rgb) - luma(src(uv - vec2(e.x, 0)).rgb);
  float gy = luma(src(uv + vec2(0, e.y)).rgb) - luma(src(uv - vec2(0, e.y)).rgb);
  float edge = length(vec2(gx, gy));`;

export const EFFECTS: EffectType[] = [
  fx('Desfoque', 'blur-directional', 'Desfoque direcional', [p('Tamanho', .3), p('Ângulo', 0, -180, 180)],
    `vec2 d = vec2(cos(radians(p1)), sin(radians(p1)) * aspect) * p0 * .15; c = vec4(0);
     for (int i = 0; i < 24; i++) c += src(uv + d * (float(i) / 23. - .5)); c /= 24.;`),
  fx('Desfoque', 'blur-zoom', 'Desfoque de zoom', [p('Força', .35), p('Centro X', .5), p('Centro Y', .5)],
    `vec2 d = (vec2(p1, p2) - uv) * p0 * .5; c = vec4(0); float j = rnd(uv) / 24.;
     for (int i = 0; i < 24; i++) c += src(uv + d * (float(i) / 24. + j)); c /= 24.;`),
  fx('Desfoque', 'blur-spin', 'Desfoque giratório', [p('Força', .3), p('Centro X', .5), p('Centro Y', .5)],
    `vec2 o = vec2(p1, p2), d = (uv - o) * vec2(aspect, 1); c = vec4(0);
     for (int i = 0; i < 24; i++) c += src(o + rot((float(i) / 23. - .5) * p0) * d / vec2(aspect, 1)); c /= 24.;`),
  fx('Desfoque', 'tilt-shift', 'Miniatura', [p('Desfoque', .5), p('Foco', .5), p('Faixa', .2)],
    `float a = smoothstep(p2 * .5, p2 * .5 + .3, abs(uv.y - p1)) * p0 * .02; c = vec4(0); float n = 0.;
     for (int x = -3; x <= 3; x++) for (int y = -3; y <= 3; y++) { vec2 d = vec2(x, y); float w = exp(-dot(d, d) / 7.); c += src(uv + d * a / 3. * vec2(1, aspect)) * w; n += w; } c /= n;`),
  fx('Desfoque', 'bokeh', 'Bokeh', [p('Raio', .4), p('Brilho', .5)],
    `c = vec4(0); float n = 0.; for (int i = 0; i < 48; i++) { float f = float(i), r = sqrt(f / 48.) * p0 * .04; float a = f * 2.39996;
     vec4 s = src(uv + vec2(cos(a), sin(a) * aspect) * r); float w = 1. + pow(luma(s.rgb), 4.) * p1 * 12.; c += s * w; n += w; } c /= n;`),
  fx('Desfoque', 'frosted', 'Vidro fosco', [p('Força', .4), p('Grão', .5)],
    `vec2 g = floor(uv * size / (1. + p1 * 6.)); c = src(uv + (vec2(rnd(g), rnd(g + 7.)) - .5) * p0 * .06);`),

  fx('Luz', 'glow', 'Brilho difuso', [p('Intensidade', .5), p('Limiar', .5), p('Raio', .4)],
    `c = src(uv); vec3 g = vec3(0); for (int i = 0; i < 40; i++) { float f = float(i), a = f * 2.39996, r = sqrt(f / 40.) * p2 * .12;
     vec3 s = src(uv + vec2(cos(a), sin(a) * aspect) * r).rgb; g += s * smoothstep(p1 - .15, p1 + .15, luma(s)); } c.rgb += g / 40. * p0 * 2.2;`),
  fx('Luz', 'rays', 'Raios de luz', [p('Intensidade', .5), p('Centro X', .5), p('Centro Y', .1), p('Limiar', .5)],
    `c = src(uv); vec2 d = (vec2(p1, p2) - uv) / 40.; vec2 q = uv; float w = 1.; vec3 g = vec3(0);
     for (int i = 0; i < 40; i++) { q += d; vec3 s = src(q).rgb; g += s * smoothstep(p3, 1., luma(s)) * w; w *= .96; } c.rgb += g / 14. * p0;`),
  fx('Luz', 'flare', 'Reflexo de lente', [p('Intensidade', .6), p('Posição X', .75), p('Posição Y', .25), p('Tamanho', .4)],
    `c = src(uv); vec2 q = (uv - vec2(p1, p2)) * vec2(aspect, 1); float d = length(q); vec3 f = vec3(1, .85, .6) * exp(-d * (14. - p3 * 10.));
     f += vec3(.3, .55, 1) * exp(-abs(q.y) * 90.) * exp(-abs(q.x) * 2.5) * .8;
     for (int i = 1; i < 6; i++) { vec2 o = mix(vec2(p1, p2), 1. - vec2(p1, p2), float(i) * .24); float e = length((uv - o) * vec2(aspect, 1)); f += (.5 + .5 * cos(vec3(0, 2, 4) + float(i))) * smoothstep(.03 + .015 * float(i), .02, e) * .14; }
     c.rgb += f * p0 * c.a;`),
  fx('Luz', 'leak', 'Vazamento de luz', [p('Intensidade', .6), p('Cor', .08), p('Velocidade', .3)],
    `c = src(uv); float t = time * p2; float n = noise(uv * vec2(1.6, .8) + vec2(t, t * .4)); float m = smoothstep(.35, .95, n) * smoothstep(.9, .1, min(uv.x, 1. - uv.x) * 1.4);
     vec3 l = .5 + .5 * cos(6.283 * (p1 + vec3(0, .33, .67) + n * .15)); c.rgb = c.a - (c.a - c.rgb) * (1. - l * m * p0);`),
  fx('Luz', 'strobe', 'Estrobo', [p('Intensidade', .8), p('Por segundo', 6, 1, 20)],
    `c = src(uv); c.rgb = mix(c.rgb, vec3(c.a), step(.5, fract(time * p1)) * p0);`),
  fx('Luz', 'neon', 'Contorno neon', [p('Intensidade', .8), p('Cor', .55), p('Fundo', .15)],
    `${EDGE} vec3 n = .5 + .5 * cos(6.283 * (p1 + vec3(0, .33, .67) + uv.x * .2)); vec4 s = src(uv); c = vec4(s.rgb * p2 + n * smoothstep(.04, .4, edge) * p0 * 2. * s.a, s.a);`),
  fx('Luz', 'spotlight', 'Holofote', [p('Escurecer', .7), p('Posição X', .5), p('Posição Y', .5), p('Tamanho', .35)],
    `c = src(uv); float d = length((uv - vec2(p1, p2)) * vec2(aspect, 1)); c.rgb *= mix(1. - p0, 1.12, smoothstep(p3 + .25, p3 * .6, d));`),

  fx('Estilo', 'pixelate', 'Pixels', [p('Tamanho', .25)],
    `vec2 g = vec2(aspect, 1) * mix(240., 8., sqrt(p0)); c = src((floor(uv * g) + .5) / g);`),
  fx('Estilo', 'hexagons', 'Hexágonos', [p('Tamanho', .3)],
    `float n = mix(110., 9., sqrt(p0)); vec2 q = uv * vec2(aspect, 1) * n, r = vec2(1, 1.732), h = r * .5; vec2 a = mod(q, r) - h, b = mod(q - h, r) - h; vec2 g = dot(a, a) < dot(b, b) ? a : b; c = src((q - g) / n / vec2(aspect, 1));`),
  fx('Estilo', 'halftone', 'Meio-tom', [p('Tamanho', .3), p('Ângulo', 30, 0, 90), p('Cor', .7)],
    `float n = mix(160., 26., p0); vec2 q = rot(radians(p1)) * (uv * vec2(aspect, 1)) * n; vec4 s = src(uv); float d = length(fract(q) - .5); float r = sqrt(1. - luma(s.rgb)) * .72;
     float k = smoothstep(r - .08, r + .08, d); c = vec4(mix(mix(vec3(.05), s.rgb * .55, p2), mix(vec3(1), s.rgb * 1.25 + .1, p2), k) * s.a, s.a);`),
  fx('Estilo', 'posterize', 'Pôster', [p('Níveis', 5, 2, 16)], `c = src(uv); c.rgb = floor(c.rgb * p0 + .5) / p0;`),
  fx('Estilo', 'comic', 'Quadrinhos', [p('Traço', .6), p('Níveis', 6, 2, 16)],
    `${EDGE} c = src(uv); c.rgb = floor(c.rgb * p1 + .5) / p1; c.rgb *= 1. - smoothstep(.1, .35, edge) * p0;`),
  fx('Estilo', 'sketch', 'Lápis', [p('Traço', .7), p('Cor', 0)],
    `${EDGE} vec4 s = src(uv); float paper = .94 + .06 * noise(uv * size * .35); float k = paper - smoothstep(.02, .3, edge) * p0 - (1. - luma(s.rgb)) * .18; c = vec4(mix(vec3(k), s.rgb * k * 1.15, p1) * s.a, s.a);`),
  fx('Estilo', 'hatch', 'Hachura', [p('Densidade', .5)],
    `vec4 s = src(uv); float l = luma(s.rgb), n = mix(4., 12., 1. - p0), k = 1.; vec2 q = uv * size; if (l < .8 && mod(q.x + q.y, n) < 1.2) k = .15; if (l < .55 && mod(q.x - q.y, n) < 1.2) k = .1; if (l < .3 && mod(q.x + q.y + n * .5, n) < 1.2) k = 0.; c = vec4(vec3(k) * s.a, s.a);`),
  fx('Estilo', 'oil', 'Pintura a óleo', [p('Pincel', .5)],
    `float r = 1. + p0 * 2.5, best = 1e9; vec4 o = src(uv); for (int k = 0; k < 4; k++) { vec2 dir = vec2(k < 2 ? 1. : -1., k % 2 == 0 ? 1. : -1.); vec4 m = vec4(0); float s2 = 0.;
     for (int x = 0; x < 4; x++) for (int y = 0; y < 4; y++) { vec4 q = src(uv + dir * vec2(x, y) * r / size); m += q; s2 += dot(q.rgb, q.rgb); } m /= 16.; float v = s2 / 16. - dot(m.rgb, m.rgb); if (v < best) { best = v; o = m; } } c = o;`),
  fx('Estilo', 'emboss', 'Relevo', [p('Força', .6), p('Cor', .3)],
    `vec2 e = 1.5 / size; float d = luma(src(uv - e).rgb) - luma(src(uv + e).rgb); vec4 s = src(uv); c = vec4(mix(vec3(.5), s.rgb, p1) + d * p0 * 2.5 * s.a, s.a);`),
  fx('Estilo', 'duotone', 'Duas cores', [p('Sombras', .68), p('Luzes', .1), p('Mistura', 1)],
    `c = src(uv); vec3 a = (.5 + .5 * cos(6.283 * (p0 + vec3(0, .67, .33)))) * .3, b = .55 + .45 * cos(6.283 * (p1 + vec3(0, .67, .33))); c.rgb = mix(c.rgb, mix(a, b, smoothstep(.05, .95, luma(c.rgb))) * c.a, p2);`),
  fx('Estilo', 'thermal', 'Câmera térmica', [p('Mistura', 1)],
    `c = src(uv); float l = luma(c.rgb) * 1.05; vec3 h = clamp(vec3(l * 3. - .8, l * 3. - 1.7, l < .4 ? l * 2. : l * 4. - 3. + (.6 - l) * 2.), 0., 1.); c.rgb = mix(c.rgb, h * c.a, p0);`),
  fx('Estilo', 'night', 'Visão noturna', [p('Ganho', .6), p('Ruído', .4)],
    `c = src(uv); float l = luma(c.rgb) * (1. + p0 * 2.) + (rnd(uv + fract(time)) - .5) * p1 * .4; l *= .9 + .1 * sin(uv.y * size.y * 1.6); float v = smoothstep(.75, .4, length((uv - .5) * vec2(aspect * .7, 1))); c.rgb = vec3(.12, 1, .25) * l * v * c.a;`),
  fx('Estilo', 'invert', 'Negativo', [p('Mistura', 1)], `c = src(uv); c.rgb = mix(c.rgb, c.a - c.rgb, p0);`),
  fx('Estilo', 'solarize', 'Solarizar', [p('Limiar', .5), p('Mistura', 1)], `c = src(uv); c.rgb = mix(c.rgb, mix(c.rgb, c.a - c.rgb, step(p0, c.rgb)), p1);`),
  fx('Estilo', 'threshold', 'Preto e branco puro', [p('Limiar', .5), p('Suavidade', .05)], `c = src(uv); c.rgb = vec3(smoothstep(p0 - p1 - .001, p0 + p1, luma(c.rgb))) * c.a;`),
  fx('Estilo', 'dither', 'Pontilhado', [p('Escala', 2, 1, 8), p('Cor', .5)],
    `vec2 q = floor(uv * size / p0); vec4 s = src((q + .5) * p0 / size); float b = fract(dot(mod(q, 4.), vec2(.5, .8125)) + mod(q.x * q.y, 4.) * .1875); vec3 k = step(b, s.rgb); c = vec4(mix(vec3(step(b, luma(s.rgb))), k, p1) * s.a, s.a);`),
  fx('Estilo', 'isolate', 'Uma cor só', [p('Cor', 0), p('Alcance', .12)],
    `c = src(uv); vec3 h = c.rgb; float mx = max(h.r, max(h.g, h.b)), d = mx - min(h.r, min(h.g, h.b)); float hue = d < .001 ? 0. : (mx == h.r ? mod((h.g - h.b) / d, 6.) : mx == h.g ? (h.b - h.r) / d + 2. : (h.r - h.g) / d + 4.) / 6.; float q = abs(fract(hue - p0 + .5) - .5); c.rgb = mix(vec3(luma(c.rgb)), c.rgb, smoothstep(p1 + .06, p1, q) * smoothstep(.05, .15, d));`),

  fx('Retrô', 'vhs', 'Fita VHS', [p('Desgaste', .5), p('Cor', .5), p('Ruído', .4)],
    `float y = uv.y, t = time; float j = (noise(vec2(y * 40., t * 9.)) - .5) * p0 * .012 + smoothstep(.96, 1., sin(y * 3. - t * 1.7)) * p0 * .03; vec2 q = uv + vec2(j, 0); float o = p1 * .012;
     c = src(q); c.r = src(q + vec2(o, 0)).r; c.b = src(q - vec2(o, 0)).b; c.rgb += (rnd(vec2(y * size.y, t)) - .5) * p2 * .18 * c.a; c.rgb *= .93 + .07 * sin(y * size.y * 1.5);`),
  fx('Retrô', 'crt', 'Monitor de tubo', [p('Curva', .4), p('Linhas', .5), p('Máscara', .4)],
    `vec2 q = uv * 2. - 1.; q *= 1. + dot(q, q) * p0 * .12; q = q * .5 + .5; c = src(q); c.rgb *= 1. - p1 * .5 * (.5 + .5 * sin(q.y * size.y * 1.6)); vec3 m = .5 + .5 * cos(6.283 * (q.x * size.x / 3. + vec3(0, .33, .67))); c.rgb *= mix(vec3(1), m * 1.6, p2 * .6); if (q.x < 0. || q.x > 1. || q.y < 0. || q.y > 1.) c = vec4(0, 0, 0, 1);`),
  fx('Retrô', 'scanlines', 'Linhas de varredura', [p('Força', .5), p('Linhas', 240, 60, 720)], `c = src(uv); c.rgb *= 1. - p0 * (.5 + .5 * cos(uv.y * p1 * 6.283));`),
  fx('Retrô', 'grain', 'Grão de filme', [p('Força', .35), p('Tamanho', 1.5, 1, 5)],
    `c = src(uv); vec2 q = floor(uv * size / p1); float n = rnd(q + floor(time * 24.) * 17.) + rnd(q * 1.7 + floor(time * 24.) * 5.) - 1.; float l = luma(c.rgb); c.rgb += n * p0 * .3 * (1. - abs(l - .45)) * c.a;`),
  fx('Retrô', 'old-film', 'Filme antigo', [p('Sépia', .8), p('Riscos', .5), p('Tremor', .4)],
    `float f = floor(time * 16.); vec2 q = uv + (vec2(rnd(vec2(f, 1)), rnd(vec2(f, 2))) - .5) * p2 * .012; c = src(q); float l = luma(c.rgb); c.rgb = mix(c.rgb, vec3(l * 1.1, l * .92, l * .68), p0);
     float x = rnd(vec2(f, 3)); c.rgb += smoothstep(.0016, 0., abs(uv.x - x)) * p1 * .5; c.rgb -= step(.9992 - p1 * .0006, rnd(floor(uv * size / 3.) + f)) * p1; c.rgb *= (.9 + .1 * rnd(vec2(f, 9))) * smoothstep(1.05, .4, length(uv - .5) * 1.3);`),
  fx('Retrô', 'rgb-split', 'Cores separadas', [p('Distância', .3), p('Ângulo', 0, -180, 180)],
    `vec2 d = vec2(cos(radians(p1)), sin(radians(p1)) * aspect) * p0 * .03; c = src(uv); vec4 r = src(uv + d), b = src(uv - d); c = vec4(r.r, c.g, b.b, max(c.a, max(r.a, b.a)));`),
  fx('Retrô', 'glitch', 'Falha digital', [p('Força', .5), p('Velocidade', 8, 1, 24), p('Blocos', .5)],
    `float f = floor(time * p1), n = mix(6., 40., p2); float r = rnd(vec2(floor(uv.y * n), f)); float o = step(1. - p0 * .45, r) * (rnd(vec2(f, floor(uv.y * n) + 3.)) - .5) * .25 * p0; c = src(uv + vec2(o, 0)); c.r = src(uv + vec2(o + p0 * .012, 0)).r; c.b = src(uv + vec2(o - p0 * .012, 0)).b;`),
  fx('Retrô', 'interlace', 'Entrelaçado', [p('Deslocamento', .3)], `float l = step(1., mod(uv.y * size.y, 4.) - 1.); c = src(uv + vec2((l - .5) * p0 * .02, 0)); c.rgb *= .9 + .1 * l;`),
  fx('Retrô', 'gameboy', 'Videogame portátil', [p('Pixels', 144, 60, 320)],
    `vec2 g = vec2(floor(p0 * aspect), p0), q = floor(uv * g); vec4 s = src((q + .5) / g); float l = luma(s.rgb) + (mod(q.x + q.y, 2.) - .5) * .1; vec3 k = l < .25 ? vec3(.06, .22, .06) : l < .5 ? vec3(.19, .38, .19) : l < .75 ? vec3(.55, .67, .06) : vec3(.61, .74, .06); c = vec4(k * s.a, s.a);`),

  fx('Distorção', 'wave', 'Onda', [p('Altura', .3), p('Frequência', 5, 1, 30), p('Velocidade', 1, 0, 6)], `c = src(uv + vec2(sin(uv.y * p1 * 6.283 + time * p2 * 3.), cos(uv.x * p1 * 6.283 + time * p2 * 3.)) * p0 * .03);`),
  fx('Distorção', 'ripple', 'Gota na água', [p('Altura', .4), p('Frequência', 14, 2, 40), p('Velocidade', 1, 0, 5)],
    `vec2 d = (uv - .5) * vec2(aspect, 1); float r = length(d); c = src(uv + normalize(d + 1e-5) * sin(r * p1 * 6.283 - time * p2 * 8.) * p0 * .025 / (1. + r * 3.));`),
  fx('Distorção', 'swirl', 'Redemoinho', [p('Ângulo', 120, -720, 720), p('Raio', .5)],
    `vec2 d = (uv - .5) * vec2(aspect, 1); float k = smoothstep(p1 + .001, 0., length(d)); c = src(.5 + rot(radians(p0) * k * k) * d / vec2(aspect, 1));`),
  fx('Distorção', 'bulge', 'Lupa', [p('Força', .5, -1, 1), p('Raio', .4), p('Centro X', .5), p('Centro Y', .5)],
    `vec2 o = vec2(p2, p3), d = (uv - o) * vec2(aspect, 1); float r = length(d) / max(p1, .001); if (r < 1.) d *= mix(1., p0 > 0. ? r * r : 2. - r, abs(p0) * (1. - r)); c = src(o + d / vec2(aspect, 1));`),
  fx('Distorção', 'fisheye', 'Olho de peixe', [p('Força', .5, -1, 1)], `vec2 q = uv * 2. - 1.; float r = dot(q, q); q *= 1. + (r - 1.) * p0 * .35; c = src(q * .5 + .5);`),
  fx('Distorção', 'mirror', 'Espelho', [p('Eixo', .5), p('Ângulo', 0, 0, 360)],
    `vec2 d = rot(radians(p1)) * ((uv - .5) * vec2(aspect, 1)); float m = (p0 - .5) * aspect; d.x = m - abs(d.x - m); c = src(.5 + rot(-radians(p1)) * d / vec2(aspect, 1));`),
  fx('Distorção', 'kaleidoscope', 'Caleidoscópio', [p('Lados', 6, 2, 16), p('Giro', .1, -1, 1), p('Zoom', .8, .2, 2)],
    `vec2 d = (uv - .5) * vec2(aspect, 1); float n = 3.14159 / floor(p0), a = atan(d.y, d.x) + time * p1; a = abs(mod(a, 2. * n) - n); vec2 q = vec2(cos(a), sin(a)) * length(d) * p2; c = src(1. - abs(1. - mod(q / vec2(aspect, 1) + .5, 2.)));`),
  fx('Distorção', 'tile', 'Mosaico', [p('Repetições', 2, 1, 10), p('Espelhar', 1)], `vec2 q = uv * p0, f = fract(q), m = mod(floor(q), 2.); c = src(mix(f, mix(f, 1. - f, m), step(.5, p1)));`),
  fx('Distorção', 'heat', 'Ar quente', [p('Força', .4), p('Velocidade', 1, 0, 4)], `float n = noise(vec2(uv.x * 14., uv.y * 9. + time * p1 * 3.)), m = noise(vec2(uv.x * 9. + 5., uv.y * 14. + time * p1 * 4.)); c = src(uv + (vec2(n, m) - .5) * p0 * .035);`),
  fx('Distorção', 'polar', 'Planeta', [p('Giro', 0, 0, 1), p('Zoom', 1, .3, 3)], `vec2 d = (uv - .5) * vec2(aspect, 1) * 2. / p1; c = src(vec2(fract(atan(d.x, d.y) / 6.283 + .5 + p0), clamp(1. - length(d), 0., 1.)));`),
  fx('Distorção', 'glass', 'Blocos de vidro', [p('Blocos', 14, 3, 60), p('Refração', .5)], `vec2 g = vec2(aspect, 1) * p0, f = fract(uv * g) - .5; c = src(uv + f * abs(f) * p1 * 2.5 / g); c.rgb *= 1. - smoothstep(.44, .5, max(abs(f.x), abs(f.y))) * .25;`),
  fx('Distorção', 'displace', 'Fumaça líquida', [p('Força', .4), p('Escala', 4, 1, 16), p('Velocidade', .4, 0, 3)],
    `vec2 q = uv * p1; float t = time * p2; vec2 n = vec2(noise(q + t), noise(q + 9. - t)); n = vec2(noise(q + n * 3.), noise(q - n * 3. + 5.)); c = src(uv + (n - .5) * p0 * .2);`),

  fx('Movimento', 'shake', 'Câmera na mão', [p('Força', .35), p('Velocidade', 3, .5, 12)],
    `float t = time * p1; vec2 o = vec2(noise(vec2(t, 1)), noise(vec2(t, 9))) - .5; float a = (noise(vec2(t, 5)) - .5) * p0 * .08, z = 1. - p0 * .09; c = src(.5 + rot(a) * ((uv - .5) * vec2(aspect, 1)) / vec2(aspect, 1) * z + o * p0 * .08);`),
  fx('Movimento', 'impact', 'Tremor forte', [p('Força', .5), p('Por segundo', 14, 4, 30)],
    `float f = floor(time * p1); vec2 o = (vec2(rnd(vec2(f, 1)), rnd(vec2(f, 2))) - .5) * p0 * .07; c = src(.5 + (uv - .5) * (1. - p0 * .08) + o); c.r = src(.5 + (uv - .5) * (1. - p0 * .08) + o * 1.3).r;`),
  fx('Movimento', 'pulse', 'Pulsar', [p('Força', .3), p('Batidas/min', 120, 30, 240)], `float b = exp(-fract(time * p1 / 60.) * 5.); c = src(.5 + (uv - .5) * (1. - b * p0 * .35));`),
  fx('Movimento', 'sway', 'Balanço', [p('Ângulo', 6, 0, 45), p('Velocidade', .5, .1, 4)], `float a = sin(time * p1 * 6.283) * radians(p0); c = src(.5 + rot(a) * ((uv - .5) * vec2(aspect, 1)) / vec2(aspect, 1) * (1. - abs(sin(radians(p0))) * .5));`),
  fx('Movimento', 'drift', 'Zoom lento', [p('Por segundo', .04, -.1, .1)], `c = src(.5 + (uv - .5) * exp(-time * p0));`),
  fx('Movimento', 'scroll', 'Rolagem', [p('Horizontal', .2, -2, 2), p('Vertical', 0, -2, 2)], `c = src(fract(uv + vec2(p0, p1) * time));`),
  fx('Movimento', 'spin', 'Girar sem parar', [p('Voltas/s', .1, -3, 3)], `c = src(.5 + rot(time * p0 * 6.283) * ((uv - .5) * vec2(aspect, 1)) / vec2(aspect, 1));`),

  fx('Detalhe', 'sharpen', 'Nitidez', [p('Força', .5), p('Raio', 1, .5, 4)],
    `vec2 e = p1 / size; c = src(uv); vec4 b = (src(uv + vec2(e.x, 0)) + src(uv - vec2(e.x, 0)) + src(uv + vec2(0, e.y)) + src(uv - vec2(0, e.y))) * .25; c.rgb = clamp(c.rgb + (c.rgb - b.rgb) * p0 * 2.5, 0., c.a);`),
  fx('Detalhe', 'denoise', 'Redução de ruído', [p('Força', .5), p('Detalhe', .4)],
    `vec4 o = src(uv); c = vec4(0); float n = 0., s = .02 + (1. - p1) * .15; for (int x = -3; x <= 3; x++) for (int y = -3; y <= 3; y++) { vec4 q = src(uv + vec2(x, y) * 1.3 / size); vec3 d = q.rgb - o.rgb; float w = exp(-float(x * x + y * y) / 9. - dot(d, d) / (s * s)); c += q * w; n += w; } c = mix(o, c / n, p0);`),
  fx('Detalhe', 'clarity', 'Clareza', [p('Força', .5, -1, 1)],
    `c = src(uv); vec3 b = vec3(0); for (int i = 0; i < 24; i++) { float f = float(i), a = f * 2.39996; b += src(uv + vec2(cos(a), sin(a) * aspect) * sqrt(f / 24.) * .025).rgb; } b /= 24.; float l = luma(c.rgb); c.rgb += (l - luma(b)) * p0 * 1.6 * (1. - abs(l * 2. - 1.) * .6);`),
  fx('Detalhe', 'skin', 'Suavizar pele', [p('Força', .6)],
    `vec4 o = src(uv); vec4 m = vec4(0); float n = 0.; for (int x = -3; x <= 3; x++) for (int y = -3; y <= 3; y++) { vec4 q = src(uv + vec2(x, y) * 2.2 / size); vec3 d = q.rgb - o.rgb; float w = exp(-dot(d, d) * 90.); m += q * w; n += w; } float k = smoothstep(.02, .12, o.r - o.g) * smoothstep(-.02, .04, o.g - o.b) * smoothstep(.15, .35, o.r); c = mix(o, m / n, k * p0);`),
  fx('Detalhe', 'aberration', 'Aberração da lente', [p('Força', .3)], `vec2 d = (uv - .5) * dot(uv - .5, uv - .5) * p0 * .12; c = src(uv); c.r = src(uv + d).r; c.b = src(uv - d).b;`),
  fx('Detalhe', 'defringe', 'Tirar franja roxa', [p('Força', .7)], `c = src(uv); float k = smoothstep(.03, .2, min(c.r, c.b) - c.g); c.rgb = mix(c.rgb, vec3(luma(c.rgb)), k * p0);`),

  fx('Quadro', 'letterbox', 'Faixas de cinema', [p('Proporção', 2.39, 1, 3)], `c = src(uv); float h = max(0., (1. - aspect / p0) * .5); if (uv.y < h || uv.y > 1. - h) c = vec4(0, 0, 0, 1);`),
  fx('Quadro', 'border', 'Borda', [p('Largura', .15), p('Cor', 0), p('Saturação', 0)],
    `c = src(uv); vec2 q = min(uv, 1. - uv) * vec2(aspect, 1); vec3 b = mix(vec3(1), .5 + .5 * cos(6.283 * (p1 + vec3(0, .67, .33))), p2); c = mix(c, vec4(b, 1), step(min(q.x, q.y), p0 * .2));`),
  fx('Quadro', 'rounded', 'Cantos arredondados', [p('Raio', .15), p('Margem', 0)],
    `vec2 h = vec2(aspect, 1) * .5 - p1 * .25; float r = p0 * .5; vec2 q = abs((uv - .5) * vec2(aspect, 1)) - h + r; float d = length(max(q, 0.)) + min(max(q.x, q.y), 0.) - r; c = src(uv) * smoothstep(1.5, -1.5, d * size.y);`),
  fx('Quadro', 'vignette-soft', 'Vinheta', [p('Força', .5), p('Tamanho', .5), p('Redondeza', 1)], `c = src(uv); float d = length((uv - .5) * vec2(mix(1., aspect, p2), 1)); c.rgb *= 1. - p0 * smoothstep(p1 * .8, p1 * .8 + .5, d);`),
  fx('Quadro', 'split-screen', 'Tela repetida', [p('Colunas', 2, 1, 5), p('Linhas', 1, 1, 5)], `vec2 g = floor(vec2(p0, p1) + .5), f = fract(uv * g) - .5; float r = g.x / g.y; c = src(.5 + (r > 1. ? f * vec2(1. / r, 1) : f * vec2(1, r)));`),
  fx('Quadro', 'viewfinder', 'Visor de câmera', [p('Opacidade', .8)],
    `c = src(uv); vec2 q = abs(uv - .5) * vec2(aspect, 1), e = vec2(aspect, 1) * .5 - .06; vec2 px = vec2(2.5 / size.y); float k = 0.; if (all(lessThan(q, e + px)) && all(greaterThan(q, e - .1))) k = max(step(e.x - px.x, q.x), step(e.y - px.y, q.y)); vec2 r = (uv - vec2(.1 / aspect + .02, .12)) * vec2(aspect, 1); c.rgb = mix(c.rgb, vec3(1), k * p0); c.rgb = mix(c.rgb, vec3(1, .1, .1), smoothstep(.016, .013, length(r)) * step(.5, fract(time)) * p0);`),
  ...PARTICLE_EFFECTS, ...COLOR_EFFECTS, ...CREATIVE_EFFECTS, ...STUDIO_EFFECTS, ...GRAPHIC_EFFECTS,
];

const BY_ID = new Map(EFFECTS.map(e => [e.id, e]));
/** Efeitos de fábrica e plugins. */
export const allEffects = () => [...BY_ID.values()];
export const addEffects = (types: EffectType[]) => { for (const e of types) if (!EFFECTS.some(x => x.id === e.id)) BY_ID.set(e.id, e); };
export const removeEffect = (id: string) => { if (!EFFECTS.some(x => x.id === id)) BY_ID.delete(id); };
export const effectById = (id: string) => BY_ID.get(id) ?? null;
export const defaultValues = (e: EffectType) => e.params.map(x => x.initial);
