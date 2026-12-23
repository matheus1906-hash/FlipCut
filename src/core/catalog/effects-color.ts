// Tratamentos de cor de um toque. Para correção precisa, use os nós.
import { fx, p, type EffectType } from './define';

const HUE_TURN = `float a = ANGLE; const vec3 ax = vec3(.57735); float co = cos(a), l0 = luma(c.rgb); c.rgb = c.rgb * co + cross(ax, c.rgb) * sin(a) + ax * dot(ax, c.rgb) * (1. - co); c.rgb += l0 - luma(c.rgb);`;
const tint = (hue: string) => `(.5 + .5 * cos(6.283 * (${hue} + vec3(0, .67, .33))))`;

export const COLOR_EFFECTS: EffectType[] = [
  fx('Cor', 'mono', 'Preto e branco', [p('Vermelho', .4), p('Verde', .45), p('Azul', .15), p('Contraste', .1)],
    `c = src(uv); float l = dot(c.rgb, vec3(p0, p1, p2)) / max(p0 + p1 + p2, .01); c.rgb = vec3((l - .5 * c.a) * (1. + p3 * 2.) + .5 * c.a);`),
  fx('Cor', 'vibrance', 'Vibração', [p('Força', .5, -1, 1)], `c = src(uv); float x = max(c.r, max(c.g, c.b)), s = x - min(c.r, min(c.g, c.b)); c.rgb = mix(vec3(luma(c.rgb)), c.rgb, 1. + p0 * (1. - s) * 1.5);`),
  fx('Cor', 'hue-shift', 'Girar cores', [p('Ângulo', 90, -180, 180)], `c = src(uv); ${HUE_TURN.replace('ANGLE', 'radians(p0)')}`),
  fx('Cor', 'hue-cycle', 'Cores em movimento', [p('Velocidade', .3), p('Variação', .3)], `c = src(uv); ${HUE_TURN.replace('ANGLE', '6.283 * (time * p0 + uv.x * p1)')}`),
  fx('Cor', 'split-tone', 'Tons divididos', [p('Sombras', .6), p('Luzes', .1), p('Força', .4), p('Equilíbrio', .5)],
    `c = src(uv); float m = smoothstep(p3 - .3, p3 + .3, luma(c.rgb)); c.rgb = mix(c.rgb, c.rgb * mix(${tint('p0')}, ${tint('p1')}, m) * 1.7, p2);`),
  fx('Cor', 'tritone', 'Três cores', [p('Sombras', .7), p('Médios', .95), p('Luzes', .13), p('Mistura', 1)],
    `c = src(uv); float l = luma(c.rgb); vec3 a = ${tint('p0')} * .25, b = ${tint('p1')} * .8, d = .5 + .5 * ${tint('p2')}; c.rgb = mix(c.rgb, (l < .5 ? mix(a, b, l * 2.) : mix(b, d, l * 2. - 1.)) * c.a, p3);`),
  fx('Cor', 'color-wash', 'Filtro de cor', [p('Cor', .55), p('Força', .4)], `c = src(uv); c.rgb = mix(c.rgb, (luma(c.rgb) * .6 + c.rgb * .4) * ${tint('p0')} * 1.6, p1);`),
  fx('Cor', 'gradient-wash', 'Degradê de cor', [p('Cor 1', .6), p('Cor 2', .05), p('Força', .4), p('Ângulo', 90, -180, 180)],
    `c = src(uv); float x = clamp(dot(uv - .5, vec2(cos(radians(p3)), sin(radians(p3)))) + .5, 0., 1.); vec3 g = mix(${tint('p0')}, ${tint('p1')}, x); c.rgb = mix(c.rgb, c.a - (c.a - c.rgb) * (1. - g * .75), p2);`),
  fx('Cor', 'infrared', 'Infravermelho', [p('Força', 1)], `c = src(uv); vec3 q = c.rgb; float g = clamp(q.g * 1.6 - q.b * .6, 0., 1.); c.rgb = mix(c.rgb, vec3(max(g * 1.1, q.r), q.r * .7 + q.b * .1, q.b * .8 + g * .25), p0);`),
  fx('Cor', 'technicolor', 'Cinema em três películas', [p('Força', .8)], `c = src(uv); vec3 n = c.a - vec3(max(c.g, c.b), max(c.r, c.b), max(c.r, c.g)); c.rgb = mix(c.rgb, clamp(c.rgb * 1.25 - n.gbr * .12 + (c.rgb - luma(c.rgb)) * .7, 0., 1.), p0);`),
  fx('Cor', 'two-strip', 'Cinema em duas cores', [p('Força', 1)], `c = src(uv); float k = (c.g + c.b) * .5; c.rgb = mix(c.rgb, vec3(c.r, mix(k, c.r, .15), k), p0);`),
  fx('Cor', 'channel-swap', 'Trocar canais', [p('Mistura', 1)], `c = src(uv); c.rgb = mix(c.rgb, c.brg, p0);`),
  fx('Cor', 'levels', 'Níveis', [p('Preto', 0, 0, .9), p('Branco', 1, .1, 1), p('Gama', 1, .2, 4)], `c = src(uv); c.rgb = pow(clamp((c.rgb / max(c.a, .001) - p0) / max(p1 - p0, .01), 0., 1.), vec3(1. / p2)) * c.a;`),
  fx('Cor', 'warm-cool', 'Quente e frio', [p('Quente', .4), p('Frio', .4), p('Divisão', .5)], `c = src(uv); float m = smoothstep(p2 - .25, p2 + .25, uv.x); c.rgb *= mix(vec3(1. + p0 * .4, 1. + p0 * .08, 1. - p0 * .35), vec3(1. - p1 * .35, 1., 1. + p1 * .4), m);`),
  fx('Cor', 'replace-hue', 'Trocar uma cor', [p('De', 0), p('Para', .6), p('Alcance', .15)],
    `c = src(uv); vec3 h = c.rgb; float x = max(h.r, max(h.g, h.b)), d = x - min(h.r, min(h.g, h.b)); float q = d < .001 ? 0. : (x == h.r ? mod((h.g - h.b) / d, 6.) : x == h.g ? (h.b - h.r) / d + 2. : (h.r - h.g) / d + 4.) / 6.; float m = smoothstep(p2 + .05, p2, abs(fract(q - p0 + .5) - .5)) * smoothstep(.04, .15, d); vec3 o = c.rgb; ${HUE_TURN.replace('ANGLE', '6.283 * (p1 - p0)')} c.rgb = mix(o, c.rgb, m);`),
  fx('Cor', 'fade-film', 'Lavado', [p('Força', .5), p('Cor', .1)], `c = src(uv); c.rgb = mix(c.rgb, c.rgb * .74 + (.13 + ${tint('p1')} * .1) * c.a, p0);`),
  fx('Cor', 'hdr', 'HDR dramático', [p('Força', .5)],
    `c = src(uv); vec3 b = vec3(0); for (int i = 0; i < 32; i++) { float f = float(i), a = f * 2.39996; b += src(uv + vec2(cos(a), sin(a) * aspect) * sqrt(f / 32.) * .05).rgb; } float m = luma(b) / 32., l = luma(c.rgb); vec3 o = c.rgb * (1. + (.5 - m) * .9) + (l - m) * .8; o = mix(vec3(luma(o)), o, 1.2); c.rgb = mix(c.rgb, o, p0);`),
  fx('Cor', 'dream', 'Sonho', [p('Força', .6), p('Cor', .92)],
    `c = src(uv); vec3 b = vec3(0); for (int i = 0; i < 32; i++) { float f = float(i), a = f * 2.39996; b += src(uv + vec2(cos(a), sin(a) * aspect) * sqrt(f / 32.) * .03).rgb; } b /= 32.; vec3 o = c.a - (c.a - c.rgb) * (c.a - b * .75); c.rgb = mix(c.rgb, o * (.85 + .2 * ${tint('p1')}), p0);`),
];
