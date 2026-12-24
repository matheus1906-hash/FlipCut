// Perfis logarítmicos de câmeras: do sinal gravado para luz linear e daí para as cores da tela (Rec. 709).
// Fórmulas publicadas pelos fabricantes, conferidas em tests/core/cameras.test.ts com a biblioteca Colour Science.

type Matrix = readonly number[];
/** Acima de `cut`: (base^((x - d) / c) - b) / a. Abaixo: (x - f) / e. */
interface Curve { cut: number; a: number; b: number; c: number; d: number; e: number; f: number; base: number }
export interface CameraProfile { id: string; label: string; maker: string; curve: Curve; matrix: Matrix; /** Trechos que fogem da forma comum. */ low?: string; toLinear?: (x: number) => number }

const S_GAMUT3 = [1.87792, -0.79417, -0.08375, -0.17681, 1.351, -0.17419, -0.0262, -0.14842, 1.17462], S_CINE = [1.62695, -0.54014, -0.08681, -0.17852, 1.41794, -0.23943, -0.04444, -0.19592, 1.24036];
const AWG3 = [1.61752, -0.53729, -0.08024, -0.07057, 1.33461, -0.26404, -0.0211, -0.22695, 1.24806], AWG4 = [1.89312, -0.78088, -0.11224, -0.2057, 1.34026, -0.13456, -0.01271, -0.15218, 1.16489];
const RED = [1.98198, -0.90043, -0.08155, -0.17814, 1.50047, -0.32232, -0.1018, -0.53526, 1.63706], V_GAMUT = [1.80657, -0.6957, -0.11088, -0.17009, 1.30595, -0.13586, -0.02521, -0.15447, 1.17967];
const CANON = [1.92386, -0.79876, -0.1251, -0.20431, 1.4959, -0.29159, -0.02369, -0.42013, 1.44381], BMD = [1.56841, -0.52268, -0.04573, -0.08636, 1.34492, -0.25856, -0.05205, -0.24917, 1.30122];
const D_GAMUT = [1.67484, -0.57997, -0.09493, -0.09813, 1.33405, -0.23588, -0.04101, -0.24302, 1.28375], BT2020 = [1.66049, -0.58764, -0.07285, -0.12455, 1.1329, -0.00835, -0.01815, -0.10058, 1.11873];
const DAVINCI = [1.89861, -0.79218, -0.10644, -0.16895, 1.48898, -0.32003, -0.12154, -0.31568, 1.43722];

const E = Math.E;
const S_LOG3: Curve = { cut: 171.2102946929 / 1023, a: 1 / 0.19, b: 0.01 / 0.19, c: 261.5 / 1023, d: 420 / 1023, e: (171.2102946929 - 95) / 1023 / 0.01125, f: 95 / 1023, base: 10 };
const CLOG = (cut: number, a: number, c: number, d: number, e: number, f: number): Curve => ({ cut, a: a / 0.9, b: 1, c, d, e: e / 0.9, f, base: 10 }); // a Canon mede reflexão, em que o branco vale 0,9
const LOGC4 = (() => { const a = (2 ** 18 - 16) / 117.45, b = (1023 - 95) / 1023, c = 95 / 1023, s = 7 * Math.LN2 * 2 ** (7 - 14 * c / b) / (a * b), t = (2 ** (14 * (-c / b) + 6) - 64) / a; return { a, b, c, s, t }; })();

export const CAMERA_PROFILES: CameraProfile[] = [
  { id: 'slog3-cine', maker: 'Sony', label: 'Sony S-Log3 / S-Gamut3.Cine', curve: S_LOG3, matrix: S_CINE },
  { id: 'slog3', maker: 'Sony', label: 'Sony S-Log3 / S-Gamut3', curve: S_LOG3, matrix: S_GAMUT3 },
  { id: 'logc3', maker: 'ARRI', label: 'ARRI LogC3 (EI 800)', matrix: AWG3, curve: { cut: 5.367655 * 0.010591 + 0.092809, a: 5.555556, b: 0.052272, c: 0.24719, d: 0.385537, e: 5.367655, f: 0.092809, base: 10 } },
  { id: 'logc4', maker: 'ARRI', label: 'ARRI LogC4', matrix: AWG4, curve: { cut: 0, a: LOGC4.a, b: 64, c: LOGC4.b / 14, d: LOGC4.c - 6 * LOGC4.b / 14, e: 1 / LOGC4.s, f: -LOGC4.t / LOGC4.s, base: 2 } },
  { id: 'log3g10', maker: 'RED', label: 'RED Log3G10', matrix: RED, curve: { cut: 0, a: 155.975327, b: 1 + 0.01 * 155.975327, c: 0.224282, d: 0, e: 15.1927, f: 0.01 * 15.1927, base: 10 } },
  { id: 'bmd-gen5', maker: 'Blackmagic', label: 'Blackmagic Film Gen 5', matrix: BMD, curve: { cut: 8.283605932402494 * 0.005 + 0.09246575342465753, a: 1, b: 0.005494072432257808, c: 0.08692876065491224, d: 0.5300133392291939, e: 8.283605932402494, f: 0.09246575342465753, base: E } },
  { id: 'davinci', maker: 'Blackmagic', label: 'DaVinci Intermediate', matrix: DAVINCI, curve: { cut: 0.02740668, a: 1, b: 0.0075, c: 0.07329248, d: 7 * 0.07329248, e: 10.44426855, f: 0, base: 2 } },
  { id: 'vlog', maker: 'Panasonic', label: 'Panasonic V-Log', matrix: V_GAMUT, curve: { cut: 0.181, a: 1, b: 0.00873, c: 0.241514, d: 0.598206, e: 5.6, f: 0.125, base: 10 } },
  { id: 'clog2', maker: 'Canon', label: 'Canon Log 2', matrix: CANON, curve: CLOG(0.092864125, 87.099375, 0.24136077, 0.092864125, -1, 0),
    low: '-(pow(vec3(10.), (.092864125 - x) / .24136077) - 1.) * .9 / 87.099375', toLinear: x => -(10 ** ((0.092864125 - x) / 0.24136077) - 1) * 0.9 / 87.099375 },
  { id: 'clog3', maker: 'Canon', label: 'Canon Log 3', matrix: CANON, curve: CLOG(0.15277891, 14.98325, 0.36726845, 0.12240537, 1.9754798, 0.12512219),
    low: '.9 * mix((x - .12512219) / 1.9754798, -(pow(vec3(10.), (.12783901 - x) / .36726845) - 1.) / 14.98325, lessThan(x, vec3(.097465473)))',
    toLinear: x => 0.9 * (x < 0.097465473 ? -(10 ** ((0.12783901 - x) / 0.36726845) - 1) / 14.98325 : (x - 0.12512219) / 1.9754798) },
  { id: 'flog2', maker: 'Fujifilm', label: 'Fujifilm F-Log2', matrix: BT2020, curve: { cut: 0.100686685370811, a: 5.555556, b: 0.064829, c: 0.245281, d: 0.384316, e: 8.799461, f: 0.092864, base: 10 } },
  { id: 'flog', maker: 'Fujifilm', label: 'Fujifilm F-Log', matrix: BT2020, curve: { cut: 0.100537775223865, a: 0.555556, b: 0.009468, c: 0.344676, d: 0.790453, e: 8.735631, f: 0.092864, base: 10 } },
  { id: 'nlog', maker: 'Nikon', label: 'Nikon N-Log', matrix: BT2020, curve: { cut: 452 / 1023, a: 1, b: 0, c: 150 / 1023, d: 619 / 1023, e: 1, f: 0, base: E },
    low: 'pow(max(x, 0.) / (650. / 1023.), vec3(3.)) - .0075', toLinear: x => (x / (650 / 1023)) ** 3 - 0.0075 },
  { id: 'dlog', maker: 'DJI', label: 'DJI D-Log', matrix: D_GAMUT, curve: { cut: 0.14, a: 0.9892, b: 0.0108, c: 1 / 3.89616, d: 2.27752 / 3.89616, e: 6.025, f: 0.0929, base: 10 } },
  { id: 'apple', maker: 'Apple', label: 'Apple Log', matrix: BT2020, curve: { cut: 47.28711236 * (0.01 + 0.05641088) ** 2, a: 1, b: 0.00964052, c: 0.08550479, d: 0.69336945, e: 1, f: 0, base: 2 },
    low: 'sqrt(max(x, 0.) / 47.28711236) - .05641088', toLinear: x => Math.sqrt(Math.max(0, x) / 47.28711236) - 0.05641088 },
  { id: 'acescct', maker: 'ACES', label: 'ACEScct', matrix: [1.70505, -0.62179, -0.08326, -0.13026, 1.1408, -0.01055, -0.024, -0.12897, 1.15297], curve: { cut: 0.155251141552511, a: 1, b: 0, c: 1 / 17.52, d: 9.72 / 17.52, e: 10.5402377416545, f: 0.0729055341958355, base: 2 } },
];
export const profileById = (id: string) => CAMERA_PROFILES.find(p => p.id === id) ?? null;

export const toLinear = ({ curve: c, toLinear: low }: CameraProfile, x: number) =>
  x >= c.cut ? (c.base ** ((x - c.d) / c.c) - c.b) / c.a : low ? low(x) : (x - c.f) / c.e;

const g = (v: number) => { const s = v.toPrecision(9); return /[.e]/.test(s) ? s : `${s}.`; };
/** Código da placa de vídeo para um perfil: recebe `x` e devolve luz linear em Rec. 709. */
export function profileCode({ curve: c, matrix: m, low }: CameraProfile) {
  return `vec3 high = (pow(vec3(${g(c.base)}), (x - ${g(c.d)}) / ${g(c.c)}) - ${g(c.b)}) / ${g(c.a)};
  vec3 dark = ${low ?? `(x - ${g(c.f)}) / ${g(c.e)}`};
  vec3 light = mix(dark, high, greaterThanEqual(x, vec3(${g(c.cut)})));
  light = vec3(${[0, 3, 6].map(r => `dot(vec3(${m.slice(r, r + 3).map(g).join(', ')}), light)`).join(', ')});`;
}
