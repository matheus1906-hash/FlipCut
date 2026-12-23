// Partículas, clima e luzes desenhados por cima da imagem.
import { fx, p, type EffectType } from './define';

/** Percorre camadas de células; em cada uma há uma partícula de posição e fase próprias. */
const field = (layers: number, body: string) => `c = src(uv); vec2 q0 = uv * vec2(aspect, 1);
  for (int i = 0; i < ${layers}; i++) { float L = float(i); ${body} }`;

export const PARTICLE_EFFECTS: EffectType[] = [
  fx('Partículas', 'snow', 'Neve', [p('Quantidade', .5), p('Velocidade', .4), p('Vento', .15, -1, 1)],
    field(5, `float n = 5. + L * 4.; vec2 q = q0 * n + vec2(-p2 * time * n * .3, -time * (1. + p1 * 4.)); vec2 g = floor(q), f = fract(q) - .5; float r = rnd(g + L * 9.);
      vec2 o = vec2(sin(time * (.5 + r) + r * 40.) * .25, (r - .5) * .4); c.rgb += smoothstep(.16, .02, length(f - o)) * step(1. - p0, rnd(g + 3.)) * (1. - L * .12) * c.a;`)),
  fx('Partículas', 'rain', 'Chuva', [p('Quantidade', .5), p('Velocidade', .6), p('Inclinação', .15, -1, 1), p('Escurecer', .2)],
    `c = src(uv); c.rgb *= 1. - p3 * .6; for (int i = 0; i < 4; i++) { float L = float(i), n = 40. + L * 25.; vec2 q = vec2(uv.x * aspect + uv.y * p2 * .5, uv.y) * vec2(n, 2.5 + L); q.y -= time * (4. + p1 * 10.) + rnd(vec2(floor(q.x), L)) * 9.; vec2 f = fract(q);
     c.rgb += vec3(.7, .8, .95) * smoothstep(.5, .1, abs(f.x - .5) * 2.2) * smoothstep(0., .5, f.y) * smoothstep(1., .9, f.y) * step(1. - p0 * .7, rnd(floor(q) + L)) * .32 * c.a; }`),
  fx('Partículas', 'confetti', 'Confete', [p('Quantidade', .5), p('Velocidade', .5)],
    field(4, `float n = 6. + L * 3.; vec2 q = q0 * n - vec2(0, time * (1. + p1 * 4.)); vec2 g = floor(q); float r = rnd(g + L * 5.); vec2 f = rot(r * 6.3 + time * (r + .5) * 3.) * (fract(q) - .5 - vec2(sin(time * 2. + r * 9.) * .2, 0));
      f.x /= abs(cos(time * 4. * (r + .3))) + .15; float m = step(max(abs(f.x), abs(f.y) * 2.), .13) * step(1. - p0 * .8, rnd(g + 7.)); c.rgb = mix(c.rgb, (.5 + .5 * cos(6.283 * (r * 3. + vec3(0, .33, .67)))) * c.a, m);`)),
  fx('Partículas', 'sparkles', 'Brilhinhos', [p('Quantidade', .4), p('Brilho', .8), p('Cor', .12)],
    field(3, `float n = 7. + L * 5.; vec2 q = q0 * n; vec2 g = floor(q); float r = rnd(g + L * 3.); vec2 f = fract(q) - .5 - (vec2(r, rnd(g + 11.)) - .5) * .6; float w = pow(max(0., sin(time * (1. + r * 3.) + r * 30.)), 6.) * step(1. - p0, rnd(g + 5.));
      float s = .004 / (abs(f.x) * abs(f.y) * 8. + .004) * smoothstep(.45, 0., length(f)); c.rgb += s * w * p1 * mix(vec3(1), .6 + .4 * cos(6.283 * (p2 + vec3(0, .67, .33))), .6) * c.a;`)),
  fx('Partículas', 'hearts', 'Corações', [p('Quantidade', .4), p('Velocidade', .4), p('Tamanho', .5)],
    field(3, `float n = 4. + L * 2.; vec2 q = q0 * n + vec2(0, time * (.5 + p1 * 2.)); vec2 g = floor(q); float r = rnd(g + L); vec2 f = (fract(q) - .5 - vec2(sin(time + r * 20.) * .2, 0)) / (.2 + p2 * .3); f.y = -f.y;
      float a = f.x * f.x + f.y * f.y - .3; float m = step(a * a * a - f.x * f.x * f.y * f.y * f.y, 0.) * step(1. - p0, rnd(g + 4.)); c.rgb = mix(c.rgb, vec3(1, .2 + r * .3, .4 + r * .2) * c.a, m * .9);`)),
  fx('Partículas', 'bubbles', 'Bolhas', [p('Quantidade', .5), p('Velocidade', .4)],
    field(3, `float n = 3. + L * 2.5; vec2 q = q0 * n + vec2(0, time * (.3 + p1)); vec2 g = floor(q); float r = rnd(g + L * 7.); vec2 f = fract(q) - .5 - vec2(sin(time + r * 12.) * .15, 0); float d = length(f), s = .14 + r * .14;
      float m = step(1. - p0, rnd(g + 2.)); c.rgb += (smoothstep(s, s - .03, d) * smoothstep(s - .11, s, d) * (.5 + .5 * cos(6.283 * (r + d * 4. + vec3(0, .33, .67)))) + smoothstep(.04, 0., length(f + s * .4))) * m * .7 * c.a;`)),
  fx('Partículas', 'fireflies', 'Vaga-lumes', [p('Quantidade', .5), p('Cor', .18)],
    field(3, `float n = 4. + L * 2.; vec2 q = q0 * n; vec2 g = floor(q); float r = rnd(g + L * 13.); vec2 f = fract(q) - .5 - vec2(sin(time * (.4 + r) + r * 50.), cos(time * (.5 + r) + r * 30.)) * .3; float w = .5 + .5 * sin(time * (1. + r * 2.) + r * 9.);
      c.rgb += .012 / (dot(f, f) * 9. + .012) * smoothstep(.45, .1, length(f)) * w * step(1. - p0, r) * (.55 + .45 * cos(6.283 * (p1 + vec3(0, .67, .33)))) * c.a;`)),
  fx('Partículas', 'embers', 'Faíscas de fogueira', [p('Quantidade', .5), p('Velocidade', .5)],
    field(4, `float n = 6. + L * 4.; vec2 q = q0 * n + vec2(noise(uv * 3. + time * .3) * 1.5, time * (1. + p1 * 4.)); vec2 g = floor(q); float r = rnd(g + L * 3.); vec2 f = fract(q) - .5 - (vec2(r, rnd(g + 8.)) - .5) * .6;
      c.rgb += vec3(1, .45, .12) * .006 / (dot(f, f) * 6. + .006) * smoothstep(.4, .05, length(f)) * step(1. - p0 * .7, rnd(g + 2.)) * uv.y * (.6 + .4 * sin(time * 9. + r * 30.)) * c.a;`)),
  fx('Partículas', 'dust', 'Poeira na luz', [p('Quantidade', .5), p('Brilho', .5)],
    field(4, `float n = 9. + L * 6.; vec2 q = q0 * n + vec2(time * .25, sin(time * .2 + L) * .8); vec2 g = floor(q); float r = rnd(g + L * 17.); vec2 f = fract(q) - .5 - (vec2(r, rnd(g + 1.)) - .5) * .7;
      c.rgb += smoothstep(.09 + r * .08, 0., length(f)) * step(1. - p0 * .6, rnd(g + 6.)) * p1 * .5 * (.5 + .5 * sin(time * r * 2. + r * 40.)) * c.a;`)),
  fx('Partículas', 'starfield', 'Viagem nas estrelas', [p('Quantidade', .5), p('Velocidade', .4)],
    `c = src(uv); vec2 d = (uv - .5) * vec2(aspect, 1); float a = atan(d.y, d.x), r = length(d); for (int i = 0; i < 3; i++) { float L = float(i), n = 60. + L * 50.; float s = floor((a / 6.2832 + .5) * n), h = rnd(vec2(s, L)); float z = fract(h * 7. + time * (.2 + p1) * (.5 + h)); float w = abs(fract((a / 6.2832 + .5) * n) - .5) * r * 30.;
     c.rgb += smoothstep(.09 * z + .02, 0., abs(r - z * z * 1.2)) * smoothstep(.9, .1, w) * step(1. - p0, rnd(vec2(s, L + 4.))) * z * c.a; }`),
  fx('Partículas', 'fog', 'Névoa', [p('Densidade', .5), p('Velocidade', .3), p('Altura', .6)],
    `c = src(uv); vec2 q = uv * vec2(aspect, 1) * 2.5 + vec2(time * p1 * .5, 0); float n = noise(q) * .5 + noise(q * 2.1 + time * p1 * .3) * .3 + noise(q * 4.3) * .2; c.rgb = mix(c.rgb, vec3(.82, .86, .9) * c.a, clamp(n * p0 * 1.5 * smoothstep(1. - p2 - .3, 1. - p2 + .5, uv.y), 0., 1.));`),
  fx('Partículas', 'smoke', 'Fumaça', [p('Densidade', .5), p('Velocidade', .4), p('Cor', .3)],
    `c = src(uv); vec2 q = uv * vec2(aspect, 1) * 3.; float t = time * p1; vec2 w = vec2(noise(q + t), noise(q - t + 7.)); float n = noise(q + w * 2.5 + vec2(0, t * 2.)) * .65 + noise(q * 2.4 + w * 2. + vec2(0, t * 3.)) * .35; c.rgb = mix(c.rgb, vec3(p2) * c.a, smoothstep(.45, .95, n) * p0 * 1.6 * (.3 + uv.y));`),
  fx('Partículas', 'flames', 'Fogo', [p('Altura', .4), p('Intensidade', .8), p('Velocidade', .5)],
    `c = src(uv); vec2 q = vec2(uv.x * aspect * 4., uv.y * 2.5 + time * (1. + p2 * 3.)); float n = noise(q) * .6 + noise(q * 2.3) * .4; float h = 1. - (1. - uv.y) / max(p0, .01); float f = clamp(h + n * 1.1 - .55, 0., 1.) * step(0., h + .4); c.rgb += vec3(1.6, .75, .22) * vec3(f, f * f, f * f * f) * p1 * 1.3 * c.a;`),
  fx('Partículas', 'lightning', 'Relâmpago', [p('Intensidade', .8), p('Frequência', .5)],
    `c = src(uv); float s = floor(time * (1. + p1 * 4.)), a = fract(time * (1. + p1 * 4.)); float on = step(.45, rnd(vec2(s, 2))) * exp(-a * 5.); float x = rnd(vec2(s, 5)) * .7 + .15 + (noise(vec2(uv.y * 5., s)) - .5) * .35 + (noise(vec2(uv.y * 24., s + 4.)) - .5) * .09;
     c.rgb += (vec3(.65, .75, 1) * .0035 / (abs(uv.x - x) + .0015) * smoothstep(1., .6, uv.y) + vec3(.3, .35, .5)) * on * p0 * c.a;`),
  fx('Partículas', 'light-bokeh', 'Luzes desfocadas', [p('Quantidade', .4), p('Tamanho', .5), p('Cor', .1)],
    field(3, `float n = 2. + L * 1.3; vec2 q = q0 * n + vec2(time * .08 * (L + 1.), time * .04); vec2 g = floor(q); float r = rnd(g + L * 9.); vec2 f = fract(q) - .5 - (vec2(r, rnd(g + 5.)) - .5) * .3; float s = .12 + p1 * .3 * r, d = length(f);
      c.rgb += smoothstep(s, s - .025, d) * (.6 + .4 * smoothstep(s * .6, s, d)) * step(1. - p0, rnd(g + 3.)) * .35 * (.5 + .5 * sin(time * .7 + r * 20.)) * (.6 + .4 * cos(6.283 * (p2 + r * .25 + vec3(0, .67, .33)))) * c.a;`)),
  fx('Partículas', 'code-rain', 'Chuva de código', [p('Opacidade', .7), p('Colunas', 60, 20, 120), p('Velocidade', .5)],
    `c = src(uv); vec2 n = vec2(p1, p1 / aspect * .6), q = uv * n, g = floor(q), f = fract(q); float r = rnd(vec2(g.x, 1)); float h = fract(r * 9. + time * (.15 + p2 * .6) * (.5 + r)); float d = fract(h - uv.y); vec2 b = floor(f * vec2(4, 5)); float on = step(.5, rnd(b + g * 7. + floor(time * 6. * r))) * step(.1, f.x) * step(f.x, .9) * step(.08, f.y);
     vec3 k = mix(vec3(.1, 1, .35), vec3(.85, 1, .9), smoothstep(.04, 0., d)); c.rgb = mix(c.rgb, k * c.a, on * pow(1. - d, 5.) * p0);`),
  fx('Partículas', 'petals', 'Pétalas', [p('Quantidade', .4), p('Velocidade', .4), p('Cor', .95)],
    field(4, `float n = 4. + L * 2.; vec2 q = q0 * n - vec2(time * .4, time * (.5 + p1 * 2.)); vec2 g = floor(q); float r = rnd(g + L * 21.); vec2 f = rot(time * (r + .2) * 2. + r * 9.) * (fract(q) - .5 - vec2(sin(time * 1.3 + r * 20.) * .2, 0)); f.y *= 1.7 + sin(time * 2. + r * 30.);
      c.rgb = mix(c.rgb, (.78 + .22 * cos(6.283 * (p2 + vec3(0, .67, .33)))) * (1. - length(f) * 1.5) * c.a, smoothstep(.13, .11, length(f)) * step(1. - p0, rnd(g + 9.)) * .95);`)),
  fx('Partículas', 'meteors', 'Estrelas cadentes', [p('Quantidade', .7), p('Velocidade', .5)],
    `c = src(uv); for (int i = 0; i < 10; i++) { float L = float(i), s = time * (.25 + p1 * .7) + rnd(vec2(L, 1)) * 5., n = floor(s), t = fract(s); if (rnd(vec2(L, n)) > p0) continue; vec2 o = vec2(rnd(vec2(L, n + 3.)) * aspect * 1.3, rnd(vec2(L, n + 7.)) * .5) + vec2(-1, .6) * t * 1.1; vec2 d = uv * vec2(aspect, 1) - o; float a = dot(d, normalize(vec2(1, -.6))), b = length(d - a * normalize(vec2(1, -.6)));
     c.rgb += smoothstep(.0035, 0., b) * smoothstep(.28, 0., a) * step(0., a) * sin(t * 3.14) * c.a; }`),
  fx('Partículas', 'frost', 'Gelo nas bordas', [p('Quantidade', .5), p('Brilho', .7)],
    `float e = min(min(uv.x, 1. - uv.x) * aspect, min(uv.y, 1. - uv.y)); float n = noise(uv * vec2(aspect, 1) * 9.) * .5 + noise(uv * 38.) * .3 + rnd(floor(uv * size / 2.)) * .2; float m = smoothstep(p0 * .45, 0., e - n * p0 * .3 + .02); c = src(uv + (n - .5) * m * .04); c.rgb = mix(c.rgb, vec3(.85, .94, 1) * (.65 + n * .5) * c.a, m * p1);`),
  fx('Partículas', 'drops', 'Gotas no vidro', [p('Quantidade', .5), p('Tamanho', .4)],
    `vec2 o = vec2(0); float h = 0.; for (int i = 0; i < 3; i++) { float L = float(i), n = mix(16., 6., p1) + L * 6.; vec2 q = uv * vec2(aspect, 1) * n - vec2(0, L < 1. ? time * .25 : 0.); vec2 g = floor(q); float r = rnd(g + L * 5.); vec2 f = fract(q) - .5 - (vec2(r, rnd(g + 2.)) - .5) * .5; float s = .1 + r * .2, m = smoothstep(s, s - .06, length(f)) * step(1. - p0, rnd(g + 8.)); o -= f * m * .28; h += m * smoothstep(.0, -.2, f.x + f.y) * .22; } c = src(uv + o); c.rgb += h * c.a;`),

  fx('Luz', 'light-sweep', 'Passagem de luz', [p('Intensidade', .6), p('Largura', .25), p('Velocidade', .4), p('Ângulo', 20, -80, 80)],
    `c = src(uv); vec2 d = rot(radians(p3)) * ((uv - .5) * vec2(aspect, 1)); float x = fract(time * p2) * 3. - 1.5; c.rgb += smoothstep(p1 * .6, 0., abs(d.x - x)) * p0 * (c.rgb * .8 + .35 * c.a);`),
  fx('Luz', 'disco', 'Luzes de festa', [p('Intensidade', .6), p('Velocidade', .5)],
    `c = src(uv); vec3 g = vec3(0); for (int i = 0; i < 6; i++) { float f = float(i), t = time * (.4 + p1 * 2.); vec2 o = vec2(.5 + sin(t + f * 2.1) * .5, .5 + cos(t * .8 + f * 1.7) * .45); g += (.5 + .5 * cos(6.283 * (f / 6. + vec3(0, .33, .67)))) * smoothstep(.45, 0., length((uv - o) * vec2(aspect, 1))); } c.rgb += (c.rgb * 1.6 + .12 * c.a) * g * p0;`),
  fx('Luz', 'lasers', 'Raios laser', [p('Intensidade', .7), p('Quantidade', 6, 1, 12), p('Cor', .33), p('Velocidade', .5)],
    `c = src(uv); vec2 d = (uv - vec2(.5, -.05)) * vec2(aspect, 1); float a = atan(d.x, d.y); for (int i = 0; i < 12; i++) { if (float(i) >= p1) break; float f = float(i), b = sin(time * (p3 * 2. + .1) + f * 1.9) * .9; c.rgb += (.5 + .5 * cos(6.283 * (p2 + f * .07 + vec3(0, .67, .33)))) * .0022 / (abs(a - b) * length(d) + .0014) * p0 * .5 * c.a; }`),
  fx('Luz', 'rainbow', 'Arco-íris', [p('Intensidade', .5), p('Velocidade', .2), p('Ângulo', 30, -180, 180)],
    `c = src(uv); float x = dot(uv - .5, vec2(cos(radians(p2)), sin(radians(p2)))); c.rgb = mix(c.rgb, c.a - (c.a - c.rgb) * (1. - (.5 + .5 * cos(6.283 * (x + time * p1 + vec3(0, .33, .67)))) * .8), p0);`),
  fx('Luz', 'prism', 'Prisma', [p('Distância', .4), p('Giro', .2)],
    `c = src(uv) * .55; for (int i = 0; i < 6; i++) { float a = float(i) * 1.0472 + time * p1; vec2 o = vec2(cos(a), sin(a) * aspect) * p0 * .16; c.rgb += src(uv + o).rgb * (.5 + .5 * cos(a + vec3(0, 2.1, 4.2))) * .2; } c.a = src(uv).a;`),
  fx('Luz', 'star-glow', 'Brilho em estrela', [p('Intensidade', .6), p('Limiar', .7), p('Tamanho', .4)],
    `c = src(uv); vec3 g = vec3(0); for (int k = 0; k < 4; k++) { float a = .785 * float(k) + .39; vec2 d = vec2(cos(a), sin(a) * aspect) * p2 * .14; for (int i = -8; i <= 8; i++) { float f = float(i) / 8.; vec3 s = src(uv + d * f).rgb; g += s * smoothstep(p1 - .05, p1 + .1, luma(s)) * (1. - abs(f)); } } c.rgb += g * p0 * .09;`),
  fx('Luz', 'halation', 'Halo de película', [p('Intensidade', .5), p('Limiar', .6)],
    `c = src(uv); float g = 0.; for (int i = 0; i < 32; i++) { float f = float(i), a = f * 2.39996; g += smoothstep(p1, 1., luma(src(uv + vec2(cos(a), sin(a) * aspect) * sqrt(f / 32.) * .035).rgb)); } c.rgb += vec3(1, .32, .12) * g / 32. * p0 * 1.4 * c.a;`),
  fx('Luz', 'shutter', 'Persiana na parede', [p('Força', .6), p('Faixas', 9, 2, 30), p('Ângulo', 15, -60, 60)],
    `c = src(uv); float y = (rot(radians(p2)) * (uv - .5)).y * p1; c.rgb *= 1. - p0 * smoothstep(.12, .25, abs(fract(y) - .5)) + p0 * .15;`),
];
