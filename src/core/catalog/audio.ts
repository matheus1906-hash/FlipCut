// Efeitos de som. Cada um é uma receita: `stages` transforma os valores numa sequência de etapas simples,
// que o motor em engine/sound.ts monta do mesmo jeito na prévia e na exportação.
import { u, type EffectParam } from './define';

export type Stage =
  | { k: 'filter'; type: BiquadFilterType; f: number; q?: number; g?: number }
  | { k: 'gain'; db: number }
  | { k: 'comp'; threshold: number; ratio: number; attack: number; release: number; knee?: number; makeup?: number }
  | { k: 'shape'; curve: Curve; drive: number; mix: number }
  | { k: 'delay'; time: number; feedback: number; tone: number; mix: number; cross?: boolean }
  | { k: 'reverb'; space: Space; seconds: number; damp: number; pre: number; mix: number }
  | { k: 'sweep'; base: number; depth: number; rate: number; feedback: number; mix: number; spread?: boolean }
  | { k: 'phaser'; rate: number; depth: number; feedback: number; mix: number }
  | { k: 'pulse'; rate: number; depth: number; wave: Wave; target: 'volume' | 'pan' }
  | { k: 'wah'; rate: number; low: number; high: number; q: number }
  | { k: 'ring'; f: number; mix: number }
  | { k: 'pitch'; semitones: number; mix: number; window?: number }
  | { k: 'stereo'; matrix: [number, number, number, number]; lateRight?: number }
  | { k: 'live'; mode: LiveMode; values: number[] };

export type Curve = 'soft' | 'tube' | 'hard' | 'fold' | 'fuzz';
export type Space = 'room' | 'hall' | 'plate' | 'spring' | 'reverse' | 'gated';
export type Wave = 'sine' | 'square' | 'saw' | 'triangle';
/** Etapas calculadas amostra a amostra, em engine/sound-worklet.ts. */
export type LiveMode = 'gate' | 'denoise' | 'limit' | 'crush' | 'deess' | 'transient' | 'follow' | 'hum' | 'level' | 'slice';

export type AudioCategory = 'Equalizador' | 'Dinâmica' | 'Limpeza' | 'Ambiente' | 'Eco' | 'Modulação' | 'Distorção' | 'Tom e voz' | 'Estéreo';
export interface AudioType { id: string; label: string; category: AudioCategory; params: EffectParam[]; stages: (v: number[]) => Stage[] }

const pc = (label: string, initial: number, min = 0, max = 1) => u('%', label, initial, min, max);
const hz = (label: string, initial: number, min: number, max: number) => u('Hz', label, initial, min, max);
const db = (label: string, initial: number, min = -24, max = 24) => u('dB', label, initial, min, max);
const ms = (label: string, initial: number, min: number, max: number) => u('ms', label, initial, min, max);
const au = (category: AudioCategory, id: string, label: string, params: EffectParam[], stages: AudioType['stages']): AudioType =>
  ({ id, label, category, params, stages });
const MIX = pc('Mistura', 0.35);

const bell = (f: number, g: number, q = 1): Stage => ({ k: 'filter', type: 'peaking', f, g, q });
const low = (f: number, g: number): Stage => ({ k: 'filter', type: 'lowshelf', f, g });
const high = (f: number, g: number): Stage => ({ k: 'filter', type: 'highshelf', f, g });
const pass = (type: 'highpass' | 'lowpass', f: number, q = 0.707): Stage => ({ k: 'filter', type, f, q });
const steep = (type: 'highpass' | 'lowpass', f: number): Stage[] => [pass(type, f, 0.541), pass(type, f, 1.307)];

export const GRAPHIC_BANDS = [31, 62, 125, 250, 500, 1000, 2000, 4000, 8000, 16_000];
/** Faixas do equalizador paramétrico: frequência, ganho e largura de cada uma, nesta ordem. */
export const PARAMETRIC_BANDS = [80, 250, 800, 2500, 6000, 12_000];

export const AUDIO_EFFECTS: AudioType[] = [
  au('Equalizador', 'eq-parametric', 'Equalizador paramétrico', [
    ...PARAMETRIC_BANDS.flatMap((f, i) => [hz(`Frequência ${i + 1}`, f, 20, 20_000), db(`Ganho ${i + 1}`, 0), u('', `Largura ${i + 1}`, 1, 0.1, 12)]),
    hz('Cortar abaixo de', 20, 20, 1000), hz('Cortar acima de', 20_000, 1000, 20_000),
  ], v => [
    ...PARAMETRIC_BANDS.map((_, i) => i === 0 ? low(v[0], v[1]) : i === 5 ? high(v[15], v[16]) : bell(v[i * 3], v[i * 3 + 1], v[i * 3 + 2])),
    ...(v[18] > 20.5 ? [pass('highpass', v[18])] : []), ...(v[19] < 19_990 ? [pass('lowpass', v[19])] : []),
  ]),
  au('Equalizador', 'eq-graphic', 'Equalizador gráfico de 10 faixas', GRAPHIC_BANDS.map(f => db(f < 1000 ? `${f} Hz` : `${f / 1000} kHz`, 0, -15, 15)),
    v => GRAPHIC_BANDS.map((f, i) => bell(f, v[i], 1.41))),
  au('Equalizador', 'eq-tilt', 'Inclinação de timbre', [db('Escuro ou claro', 0, -12, 12), hz('Centro', 900, 200, 4000)], v => [low(v[1], -v[0]), high(v[1], v[0])]),
  au('Equalizador', 'bass-boost', 'Reforço de graves', [db('Força', 6, 0, 18), hz('Frequência', 90, 40, 250)], v => [low(v[1], v[0]), bell(v[1] * 2.6, -v[0] * 0.25, 1)]),
  au('Equalizador', 'air', 'Ar e brilho', [db('Força', 4, -12, 15), hz('Frequência', 10_000, 4000, 16_000)], v => [high(v[1], v[0])]),
  au('Equalizador', 'presence', 'Presença da voz', [db('Força', 4, -12, 12), hz('Frequência', 3200, 1500, 6000), u('', 'Largura', 0.9, 0.3, 4)], v => [bell(v[1], v[0], v[2])]),
  au('Equalizador', 'mud-cut', 'Limpar som abafado', [db('Quanto tirar', 5, 0, 15), hz('Frequência', 320, 150, 700)], v => [bell(v[1], -v[0], 1.2)]),
  au('Equalizador', 'low-cut', 'Corte de graves', [hz('Abaixo de', 90, 20, 2000)], v => steep('highpass', v[0])),
  au('Equalizador', 'high-cut', 'Corte de agudos', [hz('Acima de', 9000, 300, 20_000)], v => steep('lowpass', v[0])),
  au('Equalizador', 'band-pass', 'Só uma faixa', [hz('De', 300, 20, 5000), hz('Até', 3400, 400, 20_000)], v => [...steep('highpass', v[0]), ...steep('lowpass', Math.max(v[1], v[0] * 1.2))]),
  au('Equalizador', 'notch', 'Tirar uma frequência', [hz('Frequência', 1000, 40, 16_000), u('', 'Precisão', 12, 1, 40)], v => [{ k: 'filter', type: 'notch', f: v[0], q: v[1] }]),
  au('Equalizador', 'resonance', 'Filtro ressonante', [hz('Frequência', 1200, 60, 12_000), u('', 'Ressonância', 6, 0.7, 20)], v => [pass('lowpass', v[0], v[1])]),
  au('Equalizador', 'loudness', 'Som cheio em volume baixo', [pc('Força', 0.5)], v => [low(110, v[0] * 9), bell(700, -v[0] * 2.5, 0.6), high(8000, v[0] * 6)]),

  au('Dinâmica', 'compressor', 'Compressor', [db('Limiar', -24, -60, 0), u(':1', 'Proporção', 3, 1, 20), ms('Ataque', 8, 0, 200), ms('Soltura', 160, 10, 1000), db('Compensar', 4, 0, 24)],
    v => [{ k: 'comp', threshold: v[0], ratio: v[1], attack: v[2] / 1000, release: v[3] / 1000, knee: 8, makeup: v[4] }]),
  au('Dinâmica', 'limiter', 'Limitador', [db('Teto', -1, -12, 0), db('Volume de entrada', 0, 0, 24), ms('Soltura', 80, 5, 500)],
    v => [{ k: 'gain', db: v[1] }, { k: 'live', mode: 'limit', values: [v[0], v[2]] }]),
  au('Dinâmica', 'gate', 'Porta de ruído', [db('Limiar', -45, -80, -10), db('Quanto baixar', 40, 3, 80), ms('Ataque', 3, 0.1, 50), ms('Soltura', 140, 10, 1000)], v => [{ k: 'live', mode: 'gate', values: v }]),
  au('Dinâmica', 'auto-level', 'Volume constante', [db('Nível desejado', -20, -36, -8), db('Correção máxima', 12, 1, 24), u('s', 'Rapidez', 0.6, 0.1, 4)], v => [{ k: 'live', mode: 'level', values: v }]),
  au('Dinâmica', 'multiband', 'Cola de mixagem', [pc('Força', 0.4)], v => [{ k: 'comp', threshold: -14 - v[0] * 14, ratio: 1.5 + v[0] * 2, attack: 0.03, release: 0.25, knee: 14, makeup: v[0] * 5 }]),
  au('Dinâmica', 'transient', 'Ataque e sustentação', [pc('Ataque', 0.5, -1, 1), pc('Sustentação', 0, -1, 1)], v => [{ k: 'live', mode: 'transient', values: v }]),
  au('Dinâmica', 'smash', 'Compressão esmagada', [pc('Força', 0.6), MIX], v => [{ k: 'comp', threshold: -20 - v[0] * 30, ratio: 12, attack: 0.001, release: 0.08, knee: 4, makeup: v[0] * 14 }, { k: 'shape', curve: 'soft', drive: 1 + v[1] * 2, mix: v[1] }]),
  au('Dinâmica', 'volume', 'Ganho', [db('Volume', 0, -40, 24)], v => [{ k: 'gain', db: v[0] }]),

  au('Limpeza', 'denoise', 'Reduzir ruído de fundo', [db('Quanto baixar', 18, 0, 40), db('Sensibilidade', 9, 0, 24)], v => [{ k: 'live', mode: 'denoise', values: v }]),
  au('Limpeza', 'de-esser', 'Suavizar o som de S', [hz('Frequência', 6200, 3000, 12_000), db('Limiar', -34, -60, -10), db('Quanto baixar', 8, 0, 20)], v => [{ k: 'live', mode: 'deess', values: v }]),
  au('Limpeza', 'de-hum', 'Tirar zumbido elétrico', [{ ...hz('Rede elétrica', 0, 0, 1), unit: '', steps: ['60 Hz', '50 Hz'] }, u('', 'Harmônicos', 6, 1, 12)], v => [{ k: 'live', mode: 'hum', values: [v[0] >= 0.5 ? 50 : 60, Math.round(v[1])] }]),
  au('Limpeza', 'de-wind', 'Diminuir vento e batidas', [pc('Força', 0.6)], v => [...steep('highpass', 70 + v[0] * 130), bell(180, -v[0] * 5, 1)]),
  au('Limpeza', 'de-plosive', 'Suavizar P e B', [pc('Força', 0.5)], v => [pass('highpass', 60 + v[0] * 70, 0.9), { k: 'live', mode: 'deess', values: [-160, -26, v[0] * 14] }]),
  au('Limpeza', 'de-box', 'Tirar som de caixa', [db('Quanto tirar', 6, 0, 15)], v => [bell(450, -v[0], 1.4), bell(900, -v[0] * 0.35, 2)]),

  ...([['room', 'Sala', 0.5, 0.25], ['hall', 'Salão de concerto', 2.4, 0.3], ['plate', 'Placa', 1.6, 0.28], ['spring', 'Mola', 1.3, 0.3], ['gated', 'Reverberação cortada', 0.45, 0.4], ['reverse', 'Reverberação ao contrário', 1.2, 0.5]] as const)
    .map(([space, label, seconds, mix]) => au('Ambiente', `reverb-${space}`, label,
      [u('s', 'Duração', seconds, 0.1, 6), pc('Abafamento', 0.45), ms('Espera', space === 'hall' ? 25 : 8, 0, 150), { ...MIX, initial: mix }],
      v => [{ k: 'reverb', space, seconds: v[0], damp: v[1], pre: v[2] / 1000, mix: v[3] }])),
  au('Ambiente', 'shimmer', 'Reverberação cintilante', [u('s', 'Duração', 3.5, 0.5, 6), MIX], v => [{ k: 'pitch', semitones: 12, mix: v[1] * 0.45 }, { k: 'reverb', space: 'hall', seconds: v[0], damp: 0.15, pre: 0.03, mix: v[1] }]),
  au('Ambiente', 'next-door', 'Atrás da parede', [pc('Espessura', 0.6)], v => [...steep('lowpass', 1600 - v[0] * 1250), { k: 'reverb', space: 'room', seconds: 0.5, damp: 0.7, pre: 0, mix: 0.25 }, { k: 'gain', db: 2 }]),
  au('Ambiente', 'underwater', 'Debaixo d’água', [pc('Profundidade', 0.6)], v => [...steep('lowpass', 1100 - v[0] * 800), { k: 'sweep', base: 9, depth: 4, rate: 0.6, feedback: 0.2, mix: 0.5 }, { k: 'gain', db: 4 }]),
  au('Ambiente', 'distance', 'Distância', [pc('Longe', 0.5)], v => [pass('lowpass', 12_000 - v[0] * 9000), pass('highpass', 60 + v[0] * 240), { k: 'gain', db: -v[0] * 9 }, { k: 'reverb', space: 'hall', seconds: 1 + v[0] * 2, damp: 0.6, pre: 0.02, mix: v[0] * 0.6 }]),

  au('Eco', 'echo', 'Eco', [ms('Tempo', 320, 20, 2000), pc('Repetições', 0.4, 0, 0.9), hz('Brilho', 5000, 500, 16_000), MIX], v => [{ k: 'delay', time: v[0] / 1000, feedback: v[1], tone: v[2], mix: v[3] }]),
  au('Eco', 'ping-pong', 'Eco de um lado para o outro', [ms('Tempo', 280, 20, 1500), pc('Repetições', 0.5, 0, 0.9), MIX], v => [{ k: 'delay', time: v[0] / 1000, feedback: v[1], tone: 7000, mix: v[2], cross: true }]),
  au('Eco', 'slapback', 'Eco curto dos anos 50', [ms('Tempo', 110, 50, 200), MIX], v => [{ k: 'delay', time: v[0] / 1000, feedback: 0.12, tone: 4500, mix: v[1] }]),
  au('Eco', 'tape-echo', 'Eco de fita', [ms('Tempo', 380, 60, 1500), pc('Repetições', 0.55, 0, 0.9), MIX], v => [{ k: 'delay', time: v[0] / 1000, feedback: v[1], tone: 2400, mix: v[2] }, { k: 'sweep', base: 5, depth: 0.7, rate: 0.7, feedback: 0, mix: 1 }]),
  au('Eco', 'canyon', 'Desfiladeiro', [MIX], v => [{ k: 'delay', time: 0.62, feedback: 0.45, tone: 2600, mix: v[0], cross: true }, { k: 'reverb', space: 'hall', seconds: 4, damp: 0.5, pre: 0.06, mix: v[0] * 0.7 }]),

  au('Modulação', 'chorus', 'Coro', [u('Hz', 'Velocidade', 0.8, 0.05, 8), pc('Profundidade', 0.4), { ...MIX, initial: 0.5 }], v => [{ k: 'sweep', base: 18, depth: v[1] * 8, rate: v[0], feedback: 0, mix: v[2], spread: true }]),
  au('Modulação', 'flanger', 'Flanger', [u('Hz', 'Velocidade', 0.3, 0.02, 6), pc('Profundidade', 0.7), pc('Retorno', 0.5, 0, 0.9), { ...MIX, initial: 0.5 }], v => [{ k: 'sweep', base: 4, depth: v[1] * 3.6, rate: v[0], feedback: v[2], mix: v[3] }]),
  au('Modulação', 'phaser', 'Phaser', [u('Hz', 'Velocidade', 0.4, 0.02, 8), pc('Profundidade', 0.7), pc('Retorno', 0.4, 0, 0.85), { ...MIX, initial: 0.5 }], v => [{ k: 'phaser', rate: v[0], depth: v[1], feedback: v[2], mix: v[3] }]),
  au('Modulação', 'vibrato', 'Vibrato', [u('Hz', 'Velocidade', 5, 0.1, 14), pc('Profundidade', 0.3)], v => [{ k: 'sweep', base: 7, depth: v[1] * 4, rate: v[0], feedback: 0, mix: 1 }]),
  au('Modulação', 'tremolo', 'Tremolo', [u('Hz', 'Velocidade', 5, 0.1, 24), pc('Profundidade', 0.7), { ...pc('Onda', 0, 0, 2), unit: '', steps: ['Suave', 'Quadrada', 'Triângulo'] }],
    v => [{ k: 'pulse', rate: v[0], depth: v[1], wave: (['sine', 'square', 'triangle'] as const)[Math.round(v[2])], target: 'volume' }]),
  au('Modulação', 'auto-pan', 'Passear entre os lados', [u('Hz', 'Velocidade', 0.4, 0.02, 10), pc('Alcance', 0.9)], v => [{ k: 'pulse', rate: v[0], depth: v[1], wave: 'sine', target: 'pan' }]),
  au('Modulação', 'auto-wah', 'Wah automático', [u('Hz', 'Velocidade', 1.6, 0.1, 10), hz('De', 350, 100, 1500), hz('Até', 2200, 600, 6000), u('', 'Ressonância', 5, 1, 15)], v => [{ k: 'wah', rate: v[0], low: v[1], high: v[2], q: v[3] }]),
  au('Modulação', 'touch-wah', 'Wah pela força do som', [pc('Sensibilidade', 0.6), u('', 'Ressonância', 4, 1, 12)], v => [{ k: 'live', mode: 'follow', values: v }]),
  au('Modulação', 'rotary', 'Alto-falante giratório', [{ ...pc('Rotação', 0, 0, 1), unit: '', steps: ['Lenta', 'Rápida'] }], v => [{ k: 'sweep', base: 5, depth: 1.1, rate: v[0] >= 0.5 ? 6.6 : 0.9, feedback: 0, mix: 0.6, spread: true }, { k: 'pulse', rate: v[0] >= 0.5 ? 6.6 : 0.9, depth: 0.45, wave: 'sine', target: 'pan' }]),
  au('Modulação', 'slicer', 'Picotar no ritmo', [u('', 'Batidas por minuto', 120, 60, 200), pc('Corte', 0.5, 0.1, 0.9)], v => [{ k: 'live', mode: 'slice', values: v }]),

  au('Distorção', 'warmth', 'Calor de válvula', [pc('Força', 0.35), MIX], v => [{ k: 'shape', curve: 'tube', drive: 1 + v[0] * 6, mix: v[1] }]),
  au('Distorção', 'overdrive', 'Saturação', [pc('Força', 0.5), hz('Brilho', 6500, 1000, 16_000), { ...MIX, initial: 0.8 }], v => [{ k: 'shape', curve: 'soft', drive: 1 + v[0] * 24, mix: v[2] }, pass('lowpass', v[1])]),
  au('Distorção', 'fuzz', 'Fuzz', [pc('Força', 0.6), { ...MIX, initial: 0.8 }], v => [{ k: 'shape', curve: 'fuzz', drive: 4 + v[0] * 50, mix: v[1] }, pass('lowpass', 5200), { k: 'gain', db: -5 }]),
  au('Distorção', 'hard-clip', 'Estouro', [pc('Força', 0.4)], v => [{ k: 'shape', curve: 'hard', drive: 1 + v[0] * 14, mix: 1 }, { k: 'gain', db: -v[0] * 5 }]),
  au('Distorção', 'wave-fold', 'Dobra de onda', [pc('Força', 0.4), MIX], v => [{ k: 'shape', curve: 'fold', drive: 1 + v[0] * 7, mix: v[1] }]),
  au('Distorção', 'bit-crush', 'Som de 8 bits', [u('', 'Bits', 6, 2, 16), u('', 'Redução de amostras', 8, 1, 40)], v => [{ k: 'live', mode: 'crush', values: v }]),
  au('Distorção', 'speaker', 'Alto-falante pequeno', [pc('Força', 0.6)], v => [...steep('highpass', 250 + v[0] * 350), ...steep('lowpass', 7000 - v[0] * 3600), { k: 'shape', curve: 'soft', drive: 1 + v[0] * 6, mix: 0.7 }]),

  au('Tom e voz', 'pitch', 'Mudar o tom', [u('st', 'Semitons', 3, -24, 24), { ...MIX, initial: 1 }], v => [{ k: 'pitch', semitones: v[0], mix: v[1] }]),
  au('Tom e voz', 'harmony', 'Harmonia', [u('st', 'Segunda voz', 4, -24, 24), u('st', 'Terceira voz', 7, -24, 24), MIX], v => [{ k: 'pitch', semitones: v[0], mix: v[2] * 0.7 }, { k: 'pitch', semitones: v[1], mix: v[2] * 0.6 }]),
  au('Tom e voz', 'double', 'Voz dobrada', [pc('Força', 0.5)], v => [{ k: 'sweep', base: 24, depth: 2.2, rate: 0.5, feedback: 0, mix: v[0] * 0.6, spread: true }, { k: 'pitch', semitones: 0.12, mix: v[0] * 0.4 }]),
  au('Tom e voz', 'robot', 'Robô', [hz('Timbre', 55, 20, 300), { ...MIX, initial: 0.85 }], v => [{ k: 'ring', f: v[0], mix: v[1] }, { k: 'delay', time: 0.011, feedback: 0.65, tone: 6000, mix: v[1] * 0.5 }]),
  au('Tom e voz', 'ring-mod', 'Modulação em anel', [hz('Frequência', 440, 10, 4000), { ...MIX, initial: 0.6 }], v => [{ k: 'ring', f: v[0], mix: v[1] }]),
  au('Tom e voz', 'metal', 'Tubo de metal', [ms('Tamanho', 6, 1, 25), { ...MIX, initial: 0.55 }], v => [{ k: 'delay', time: v[0] / 1000, feedback: 0.82, tone: 9000, mix: v[1] }]),
  au('Tom e voz', 'whisper', 'Sussurro próximo', [pc('Força', 0.6)], v => [pass('highpass', 160 + v[0] * 240), high(5000, v[0] * 8), { k: 'comp', threshold: -40, ratio: 6, attack: 0.002, release: 0.12, knee: 6, makeup: v[0] * 10 }]),

  au('Estéreo', 'width', 'Largura do estéreo', [pc('Largura', 1.4, 0, 2)], v => { const a = (1 + v[0]) / 2, b = (1 - v[0]) / 2; return [{ k: 'stereo', matrix: [a, b, b, a] }]; }),
  au('Estéreo', 'mono', 'Juntar em mono', [], () => [{ k: 'stereo', matrix: [0.5, 0.5, 0.5, 0.5] }]),
  au('Estéreo', 'swap', 'Trocar os lados', [], () => [{ k: 'stereo', matrix: [0, 1, 1, 0] }]),
  au('Estéreo', 'haas', 'Abrir som mono', [ms('Atraso', 14, 1, 35)], v => [{ k: 'stereo', matrix: [1, 0, 0, 1], lateRight: v[0] / 1000 }]),
  au('Estéreo', 'one-side', 'Usar só um canal', [{ ...pc('Canal', 0, 0, 1), unit: '', steps: ['Esquerdo', 'Direito'] }], v => [{ k: 'stereo', matrix: v[0] >= 0.5 ? [0, 1, 0, 1] : [1, 0, 1, 0] }]),
  au('Estéreo', 'karaoke', 'Diminuir a voz da música', [pc('Força', 1)], v => [{ k: 'stereo', matrix: [1 - v[0] * 0.5, -v[0] * 0.5, -v[0] * 0.5, 1 - v[0] * 0.5] }]),
  au('Estéreo', 'phase', 'Inverter a fase', [], () => [{ k: 'stereo', matrix: [-1, 0, 0, -1] }]),
];

const byId = new Map(AUDIO_EFFECTS.map(e => [e.id, e]));
export const audioById = (id: string) => byId.get(id);

/** Quanto tempo o som ainda soa depois que a entrada acaba, em segundos. */
export function tailOf(stage: Stage): number {
  if (stage.k === 'reverb') return stage.mix ? stage.seconds + stage.pre : 0;
  if (stage.k !== 'delay' || !stage.mix) return 0;
  // Até a repetição cair 50 dB.
  const turns = stage.feedback > 0.01 ? Math.log(0.003) / Math.log(stage.feedback) : 1;
  return Math.min(10, stage.time * Math.max(1, turns));
}
