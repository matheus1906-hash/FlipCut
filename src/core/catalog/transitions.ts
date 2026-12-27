// Catálogo de transições. Cada uma é um trecho de GLSL que mistura A(uv), o clipe que sai, e B(uv), o que entra.
// Disponível: k (0 a 1), uv (topo à esquerda), aspect, rnd, noise, rot, luma. O resultado vai em `c`.

import { DIAGONALS, DIRECTIONS, each, reveal, tr, type TransitionType } from './define';
import { CREATIVE_TRANSITIONS } from './transitions-creative';
import { STUDIO_TRANSITIONS } from './transitions-studio';

export type { TransitionCategory, TransitionType } from './define';

const SHAPE = 'vec2 d = (uv - .5) * vec2(aspect, 1); float far = length(vec2(aspect, 1)) * .5;';

export const TRANSITIONS: TransitionType[] = [
  tr('Fusão', 'dissolve', 'Fusão', 'c = mix(A(uv), B(uv), k);'),
  tr('Fusão', 'dissolve-film', 'Fusão de cinema', 'vec4 a = A(uv), b = B(uv); c = vec4(pow(mix(pow(a.rgb, vec3(2.2)), pow(b.rgb, vec3(2.2)), k), vec3(1. / 2.2)), mix(a.a, b.a, k));'),
  tr('Fusão', 'dissolve-add', 'Fusão com luz', 'c = mix(A(uv), B(uv), k); c.rgb += (A(uv).rgb + B(uv).rgb) * sin(k * 3.1416) * .5;'),
  tr('Fusão', 'dip-black', 'Passar pelo preto', 'c = k < .5 ? mix(A(uv), vec4(0, 0, 0, 1), k * 2.) : mix(vec4(0, 0, 0, 1), B(uv), k * 2. - 1.);'),
  tr('Fusão', 'dip-white', 'Passar pelo branco', 'c = k < .5 ? mix(A(uv), vec4(1), k * 2.) : mix(vec4(1), B(uv), k * 2. - 1.);'),
  tr('Fusão', 'dissolve-noise', 'Fusão em nuvem', reveal('clamp(noise(uv * vec2(aspect, 1) * 5.) * .6 + noise(uv * 17.) * .4, 0., 1.)', '.1')),
  tr('Fusão', 'dissolve-grain', 'Fusão em grão', 'c = rnd(floor(uv * vec2(aspect, 1) * 400.)) < k ? B(uv) : A(uv);'),
  tr('Fusão', 'luma-light', 'Pelas luzes', 'vec4 a = A(uv); float f = 1. - luma(a.rgb); c = mix(a, B(uv), smoothstep(f - .15, f + .15, k * 1.3 - .15));'),
  tr('Fusão', 'luma-dark', 'Pelas sombras', 'vec4 a = A(uv); float f = luma(a.rgb); c = mix(a, B(uv), smoothstep(f - .15, f + .15, k * 1.3 - .15));'),
  tr('Fusão', 'blur', 'Desfocar', 'float r = sin(k * 3.1416) * .05; c = vec4(0); for (int i = 0; i < 32; i++) { float f = float(i), a = f * 2.39996; vec2 o = vec2(cos(a), sin(a) * aspect) * sqrt(f / 32.) * r; c += mix(A(uv + o), B(uv + o), k); } c /= 32.;'),

  ...each(DIRECTIONS, 'Cortina', 'wipe', 'Cortina', v => reveal(`dot(uv - .5, ${v}) + .5`, '.004')),
  ...each(DIAGONALS, 'Cortina', 'wipe', 'Cortina', v => reveal(`dot(uv - .5, ${v}) / 1.4142 + .5`, '.004')),
  ...each(DIRECTIONS, 'Cortina', 'wipe-soft', 'Cortina suave', v => reveal(`dot(uv - .5, ${v}) + .5`, '.2')),
  tr('Cortina', 'doors-open', 'Portas abrindo', reveal('abs(uv.x - .5) * 2.', '.004')),
  tr('Cortina', 'doors-close', 'Portas fechando', reveal('1. - abs(uv.x - .5) * 2.', '.004')),
  tr('Cortina', 'curtain-open', 'Abrir na vertical', reveal('abs(uv.y - .5) * 2.', '.004')),
  tr('Cortina', 'curtain-close', 'Fechar na vertical', reveal('1. - abs(uv.y - .5) * 2.', '.004')),
  tr('Cortina', 'blinds', 'Persiana horizontal', reveal('fract(uv.y * 10.)', '.01')),
  tr('Cortina', 'blinds-v', 'Persiana vertical', reveal('fract(uv.x * 14.)', '.01')),
  tr('Cortina', 'blinds-wave', 'Persiana em onda', reveal('fract(uv.x * 12.) * .4 + uv.x * .6', '.01')),
  tr('Cortina', 'clock', 'Relógio', reveal('fract(atan(uv.x - .5, .5 - uv.y) / 6.2832 + 1.)', '.004')),
  tr('Cortina', 'clock-double', 'Leque duplo', reveal('fract(atan(uv.x - .5, .5 - uv.y) / 3.1416 + 1.)', '.006')),
  tr('Cortina', 'zigzag', 'Ziguezague', reveal('clamp(uv.x * .86 + abs(fract(uv.y * 8.) - .5) * .28, 0., 1.)', '.004')),

  ...each(DIRECTIONS, 'Movimento', 'push', 'Empurrar', v => `vec2 v = ${v}, a = uv - v * k, b = uv - v * (k - 1.); c = b.x >= 0. && b.x <= 1. && b.y >= 0. && b.y <= 1. ? B(b) : A(a);`),
  ...each(DIRECTIONS, 'Movimento', 'cover', 'Cobrir', v => `vec2 b = uv - ${v} * (k - 1.); c = b.x >= 0. && b.x <= 1. && b.y >= 0. && b.y <= 1. ? B(b) : A(uv);`),
  ...each(DIRECTIONS, 'Movimento', 'uncover', 'Descobrir', v => `vec2 a = uv - ${v} * k; c = a.x >= 0. && a.x <= 1. && a.y >= 0. && a.y <= 1. ? A(a) : B(uv);`),
  ...each(DIRECTIONS, 'Movimento', 'whip', 'Chicote', v => `vec2 v = ${v}; float s = sin(k * 3.1416) * .35; c = vec4(0); for (int i = 0; i < 24; i++) { vec2 q = uv - v * (k + (float(i) / 23. - .5) * s); vec2 m = 1. - abs(1. - mod(q, 2.)); c += k < .5 ? A(m) : B(m); } c /= 24.;`),
  tr('Movimento', 'slide', 'Deslizar', 'vec2 b = uv - vec2(1. - k, 0); c = b.x >= 0. ? B(b) : A(uv + vec2(k, 0));'),
  tr('Movimento', 'split-h', 'Dividir ao meio', 'float s = uv.y < .5 ? -1. : 1.; vec2 a = uv + vec2(s * k, 0); c = a.x >= 0. && a.x <= 1. ? A(a) : B(uv);'),
  tr('Movimento', 'strips', 'Tiras alternadas', 'float s = mod(floor(uv.y * 8.), 2.) * 2. - 1.; vec2 b = uv + vec2(s * (1. - k), 0); c = b.x >= 0. && b.x <= 1. ? B(b) : A(uv);'),
  tr('Movimento', 'flip-h', 'Virar cartão', 'float a = k * 3.1416, w = abs(cos(a)); vec2 q = vec2((uv.x - .5) / max(w, .001) + .5, (uv.y - .5) * (1. + (uv.x - .5) * sin(a) * .5) + .5); c = q.x < 0. || q.x > 1. || q.y < 0. || q.y > 1. ? vec4(0, 0, 0, 1) : k < .5 ? A(q) : B(q);'),
  tr('Movimento', 'flip-v', 'Virar na vertical', 'float a = k * 3.1416, w = abs(cos(a)); vec2 q = vec2((uv.x - .5) * (1. + (uv.y - .5) * sin(a) * .5) + .5, (uv.y - .5) / max(w, .001) + .5); c = q.x < 0. || q.x > 1. || q.y < 0. || q.y > 1. ? vec4(0, 0, 0, 1) : k < .5 ? A(q) : B(q);'),
  tr('Movimento', 'cube', 'Cubo', 'float e = 1. - k; bool n = uv.x > e; float w = n ? k : e; vec2 q = n ? vec2((uv.x - e) / max(k, .001), 0) : vec2(uv.x / max(e, .001), 0); float z = 1. + (n ? q.x : 1. - q.x) * (1. - w) * .5; q.y = (uv.y - .5) * z + .5; c = q.y < 0. || q.y > 1. ? vec4(0, 0, 0, 1) : (n ? B(q) : A(q)) * vec4(vec3(.45 + .55 * w), 1);'),

  tr('Forma', 'circle-open', 'Círculo abrindo', SHAPE + reveal('length(d) / far', '.005')),
  tr('Forma', 'circle-close', 'Círculo fechando', SHAPE + reveal('1. - length(d) / far', '.005')),
  tr('Forma', 'circle-soft', 'Círculo suave', SHAPE + reveal('length(d) / far', '.2')),
  tr('Forma', 'diamond', 'Losango', SHAPE + reveal('(abs(d.x) + abs(d.y)) / ((aspect + 1.) * .5)', '.005')),
  tr('Forma', 'box-open', 'Retângulo abrindo', reveal('max(abs(uv.x - .5), abs(uv.y - .5)) * 2.', '.005')),
  tr('Forma', 'box-close', 'Retângulo fechando', reveal('1. - max(abs(uv.x - .5), abs(uv.y - .5)) * 2.', '.005')),
  tr('Forma', 'star', 'Estrela', SHAPE + 'float a = atan(d.x, -d.y), s = .62 + .38 * abs(fract(a / 6.2832 * 5.) - .5) * 2.;' + reveal('clamp(length(d) * s / far, 0., 1.)', '.005')),
  tr('Forma', 'heart', 'Coração', SHAPE + 'vec2 h = d / max(k * k * far * 2.6, .0001); h.y = -h.y + .25; float q = pow(h.x * h.x + h.y * h.y - .3, 3.) - h.x * h.x * h.y * h.y * h.y; c = k > .995 || q < 0. ? B(uv) : A(uv);'),
  tr('Forma', 'checker', 'Tabuleiro', 'vec2 g = floor(uv * vec2(floor(aspect * 6.), 6.));' + reveal('mod(g.x + g.y, 2.) * .5 + fract(uv.x * floor(aspect * 6.)) * .5', '.01')),
  tr('Forma', 'squares', 'Quadrados soltos', reveal('rnd(floor(uv * vec2(floor(aspect * 9.), 9.)) + 3.)', '.08')),
  tr('Forma', 'hexagons', 'Colmeia', 'vec2 q = uv * vec2(aspect, 1) * 9., r = vec2(1, 1.732), h = r * .5, a = mod(q, r) - h, b = mod(q - h, r) - h; vec2 g = q - (dot(a, a) < dot(b, b) ? a : b);' + reveal('rnd(floor(g * 2. + .5) + 11.)', '.1')),
  tr('Forma', 'dots', 'Bolinhas', 'vec2 g = fract(uv * vec2(aspect, 1) * 12.) - .5; float f = uv.x * .6; c = length(g) < clamp((k * 1.6 - f), 0., 1.) * .75 ? B(uv) : A(uv);'),

  tr('Zoom', 'zoom', 'Zoom', 'vec2 a = .5 + (uv - .5) / (1. + .35 * k), b = .5 + (uv - .5) / (1.35 - .35 * k); c = mix(A(a), B(b), k);'),
  tr('Zoom', 'zoom-in', 'Mergulhar', 'c = mix(A(.5 + (uv - .5) * (1. - k * .92)), B(uv), smoothstep(.55, 1., k));'),
  tr('Zoom', 'zoom-out', 'Afastar', 'vec2 q = .5 + (uv - .5) / max(1. - k, .001); c = q.x < 0. || q.x > 1. || q.y < 0. || q.y > 1. ? B(uv) : A(q);'),
  tr('Zoom', 'zoom-pop', 'Saltar para a frente', 'vec2 q = .5 + (uv - .5) / max(k, .001); c = q.x < 0. || q.x > 1. || q.y < 0. || q.y > 1. ? A(uv) : B(q);'),
  tr('Zoom', 'zoom-blur', 'Zoom com rastro', 'float s = sin(k * 3.1416) * .5; vec2 d = .5 - uv; c = vec4(0); for (int i = 0; i < 24; i++) { vec2 q = uv + d * s * float(i) / 24.; c += mix(A(q), B(q), smoothstep(.3, .7, k)); } c /= 24.;'),
  tr('Zoom', 'spin', 'Girar', 'float a = k * k * 3.1416 * 2., z = 1. + sin(k * 3.1416) * 1.2; vec2 q = .5 + rot(a) * ((uv - .5) * vec2(aspect, 1)) / vec2(aspect, 1) * z; q = 1. - abs(1. - mod(q, 2.)); c = mix(A(q), B(q), smoothstep(.4, .6, k));'),
  tr('Zoom', 'spin-out', 'Sair girando', 'vec2 q = .5 + rot(k * 4.) * ((uv - .5) * vec2(aspect, 1)) / vec2(aspect, 1) / max(1. - k, .001); c = q.x < 0. || q.x > 1. || q.y < 0. || q.y > 1. ? B(uv) : A(q);'),

  tr('Efeito', 'pixels', 'Pixels', 'float n = mix(400., 10., sin(k * 3.1416)); vec2 g = vec2(aspect, 1) * n, q = (floor(uv * g) + .5) / g; c = k < .5 ? A(q) : B(q);'),
  tr('Efeito', 'glitch', 'Falha digital', 'float s = sin(k * 3.1416), r = rnd(vec2(floor(uv.y * 24.), floor(k * 14.))); float o = (r - .5) * step(.45, r) * s * .4; vec2 q = uv + vec2(o, 0); vec4 m = k + (r - .5) * .4 * s < .5 ? A(q) : B(q); c = m; c.r = (k < .5 ? A(q + vec2(.02 * s, 0)) : B(q + vec2(.02 * s, 0))).r;'),
  tr('Efeito', 'rgb', 'Cores separadas', 'float s = sin(k * 3.1416) * .08; vec4 r = mix(A(uv + vec2(s, 0)), B(uv + vec2(s, 0)), k), g = mix(A(uv), B(uv), k), b = mix(A(uv - vec2(s, 0)), B(uv - vec2(s, 0)), k); c = vec4(r.r, g.g, b.b, g.a);'),
  tr('Efeito', 'burn', 'Queimar', 'float f = noise(uv * vec2(aspect, 1) * 4.) * .7 + noise(uv * 19.) * .3, t = k * 1.3 - .15; c = mix(A(uv), B(uv), smoothstep(f - .01, f + .01, t)); float e = smoothstep(.12, 0., abs(f - t)); c.rgb = mix(c.rgb, vec3(1, .45, .08) * (1. + e), e * step(.001, k) * step(k, .999));'),
  tr('Efeito', 'film-burn', 'Luz de filme', 'float s = sin(k * 3.1416), n = noise(uv * vec2(2., 1.2) + k * 2.); c = mix(A(uv), B(uv), smoothstep(.4, .6, k)); c.rgb += vec3(1.3, .62, .2) * smoothstep(1. - s, 1.35 - s, n + .25) * s * 1.6;'),
  tr('Efeito', 'flash', 'Clarão', 'c = k < .35 ? A(uv) : B(uv); c.rgb += smoothstep(.0, .35, k) * smoothstep(1., .35, k) * 1.2;'),
  tr('Efeito', 'ripple', 'Onda na água', 'vec2 d = (uv - .5) * vec2(aspect, 1); float r = length(d), s = sin(k * 3.1416); vec2 o = normalize(d + 1e-5) * sin(r * 50. - k * 25.) * s * .04; c = mix(A(uv + o), B(uv + o), smoothstep(r - .2, r + .2, k * 1.6 - .2));'),
  tr('Efeito', 'swirl', 'Redemoinho', 'vec2 d = (uv - .5) * vec2(aspect, 1); float a = sin(k * 3.1416) * 6. * smoothstep(1., 0., length(d)); vec2 q = .5 + rot(a) * d / vec2(aspect, 1); c = mix(A(q), B(q), smoothstep(.35, .65, k));'),
  tr('Efeito', 'melt', 'Derreter', 'float o = max(0., k * 1.8 - noise(vec2(uv.x * 22., 3.)) * .8); vec2 q = uv - vec2(0, o); c = q.y < 0. ? B(uv) : A(q);'),
  tr('Efeito', 'liquid', 'Líquido', 'float s = sin(k * 3.1416); vec2 n = vec2(noise(uv * 5. + k), noise(uv * 5. + 9. - k)) - .5; c = mix(A(uv + n * s * .35), B(uv - n * s * .35), smoothstep(.3, .7, k));'),
  tr('Efeito', 'vhs', 'Rebobinar fita', 'float s = sin(k * 3.1416); float y = fract(uv.y + k * k * 3. * (1. - k) * 4.), j = (noise(vec2(uv.y * 60., k * 40.)) - .5) * s * .12; vec2 q = vec2(uv.x + j, mix(uv.y, y, step(.02, s))); c = k < .5 ? A(q) : B(q); c.rgb += (rnd(uv + k) - .5) * s * .35;'),
  tr('Efeito', 'mosaic', 'Peças viradas', 'vec2 g = vec2(floor(aspect * 5.), 5.), i = floor(uv * g), f = fract(uv * g) - .5; float t = clamp(k * 2. - rnd(i) * 1., 0., 1.), w = abs(cos(t * 3.1416)); vec2 q = (i + .5 + vec2(f.x / max(w, .001), f.y)) / g; c = abs(f.x) > w * .5 ? vec4(0, 0, 0, 1) : t < .5 ? A(q) : B(q);'),
  ...CREATIVE_TRANSITIONS, ...STUDIO_TRANSITIONS,
];

const BY_ID = new Map(TRANSITIONS.map(t => [t.id, t]));
export const allTransitions = () => [...BY_ID.values()];
export const addTransitions = (types: TransitionType[]) => { for (const t of types) if (!TRANSITIONS.some(x => x.id === t.id)) BY_ID.set(t.id, t); };
export const removeTransition = (id: string) => { if (!TRANSITIONS.some(x => x.id === id)) BY_ID.delete(id); };
export const transitionById = (id: string) => BY_ID.get(id) ?? null;
