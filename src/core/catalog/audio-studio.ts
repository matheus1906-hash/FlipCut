// Efeitos de som de estúdio: afinação, vocoder, falhas, ritmo, texturas e espaços. As receitas usam as mesmas etapas dos essenciais.
import { MIX, au, bell, db, high, hz, low, ms, pass, pc, steep, type AudioType, type Space, type Stage, type StudioMode } from './audio-define';
import { u, type EffectParam } from './define';

const live = (mode: StudioMode, values: number[], tail?: number): Stage => ({ k: 'live', mode, values, tail });
const pick = (label: string, steps: string[], initial = 0): EffectParam => ({ ...u('', label, initial, 0, steps.length - 1), steps });
const BPM = u('', 'Batidas por minuto', 120, 60, 200);
const wet = (initial: number) => ({ ...MIX, initial });
const rate = (initial: number, min: number, max: number) => u('Hz', 'Velocidade', initial, min, max);
const FORCE = pc('Força', 0.5);
const NOTES = ['Dó', 'Dó#', 'Ré', 'Ré#', 'Mi', 'Fá', 'Fá#', 'Sol', 'Sol#', 'Lá', 'Lá#', 'Si'];
const VOWEL_NAMES = ['A', 'E', 'I', 'O', 'U'];
const DIVISIONS = [1, 2, 4, 8];
/** Quanto dura um eco até cair 50 dB. */
const ring = (time: number, feedback: number) => Math.min(10, time * Math.max(1, feedback > 0.01 ? Math.log(0.003) / Math.log(feedback) : 1));

const SPACES: [Space, string, number, number][] = [
  ['chamber', 'Câmara de eco', 1.1, 0.3], ['cathedral', 'Catedral de pedra', 5, 0.4], ['cave', 'Caverna profunda', 3.4, 0.4], ['tunnel', 'Túnel comprido', 2.6, 0.4], ['tank', 'Tanque de aço', 2.8, 0.35],
  ['pipe', 'Cano', 0.9, 0.4], ['box', 'Caixa de madeira', 0.25, 0.45], ['outdoor', 'Ar livre', 1.6, 0.3], ['bloom', 'Reverberação que floresce', 3, 0.45], ['shatter', 'Reverberação estilhaçada', 1.8, 0.4],
];
const NOISES: [string, string, number][] = [
  ['Chiado branco', 'white', -34], ['Chiado rosa', 'pink', -30], ['Chiado grave', 'brown', -28], ['Estalos de vinil', 'vinyl', -24], ['Chuva', 'rain', -24],
  ['Estática de rádio', 'static', -28], ['Ventilador', 'fan', -28], ['Vento', 'wind', -24], ['Fogueira', 'fire', -22],
];

export const AUDIO_STUDIO: AudioType[] = [
  // Equalizador
  au('Equalizador', 'eq-three', 'Graves, médios e agudos', [db('Graves', 0, -18, 18), db('Médios', 0, -18, 18), db('Agudos', 0, -18, 18)], v => [low(140, v[0]), bell(1000, v[1], 0.7), high(6000, v[2])]),
  au('Equalizador', 'eq-smile', 'Sorriso', [FORCE], v => [low(90, v[0] * 9), bell(800, -v[0] * 7, 0.6), high(9000, v[0] * 8)]),
  au('Equalizador', 'eq-frown', 'Só o miolo', [FORCE], v => [low(180, -v[0] * 12), bell(1300, v[0] * 6, 0.6), high(6000, -v[0] * 12)]),
  au('Equalizador', 'eq-dynamic', 'Equalizador dinâmico', [hz('Frequência', 2800, 60, 14_000), u('', 'Largura', 1.4, 0.4, 8), db('Limiar', -32, -60, 0), db('Quanto baixar', 8, -12, 18)], v => [live('dynamic', v)]),
  au('Equalizador', 'exciter', 'Excitador de agudos', [hz('Frequência', 3500, 1500, 9000), FORCE], v => [live('excite', v)]),
  au('Equalizador', 'sub-octave', 'Oitava grave', [hz('Até', 140, 60, 300), pc('Força', 0.5)], v => [live('sub', v, 0.1)]),
  au('Equalizador', 'warm-tilt', 'Quente e macio', [FORCE], v => [low(220, v[0] * 5), high(5000, -v[0] * 7), { k: 'shape', curve: 'tape', drive: 1 + v[0] * 3, mix: 0.4 }]),
  au('Equalizador', 'comb', 'Pente', [ms('Tempo', 2.4, 0.3, 15), pc('Retorno', 0.6, 0, 0.92), wet(0.5)], v => [{ k: 'sweep', base: v[0], depth: 0, rate: 0.1, feedback: v[1], mix: v[2] }]),
  au('Equalizador', 'telephone-eq', 'Faixa de telefone', [FORCE], v => [...steep('highpass', 200 + v[0] * 350), ...steep('lowpass', 4600 - v[0] * 2000), bell(1700, v[0] * 6, 1)]),
  au('Equalizador', 'body', 'Corpo', [db('Força', 4, -12, 12), hz('Frequência', 220, 100, 500)], v => [bell(v[1], v[0], 0.8)]),
  // Dinâmica
  au('Dinâmica', 'three-band', 'Compressor de três faixas', [pc('Força', 0.5), db('Graves', 0, -12, 12), db('Médios', 0, -12, 12), db('Agudos', 0, -12, 12)], v => [live('bands', v)]),
  au('Dinâmica', 'detail', 'Realçar o que é baixo', [FORCE], v => [live('upward', v)]),
  au('Dinâmica', 'expander', 'Expansor', [db('Limiar', -32, -60, -6), u(':1', 'Proporção', 2, 1, 6), ms('Soltura', 120, 20, 800)], v => [live('expand', v)]),
  au('Dinâmica', 'opto', 'Compressor macio', [FORCE], v => [{ k: 'comp', threshold: -14 - v[0] * 24, ratio: 3, attack: 0.02, release: 0.4, knee: 24, makeup: v[0] * 7 }]),
  au('Dinâmica', 'fet', 'Compressor rápido', [FORCE], v => [{ k: 'comp', threshold: -12 - v[0] * 26, ratio: 8, attack: 0.0005, release: 0.06, knee: 2, makeup: v[0] * 9 }, { k: 'shape', curve: 'tube', drive: 1.5, mix: 0.25 }]),
  au('Dinâmica', 'broadcast', 'Som de emissora', [FORCE], v => [live('bands', [0.3 + v[0] * 0.6, 2, 0, 2]), { k: 'live', mode: 'limit', values: [-1, 90] }]),
  au('Dinâmica', 'punch', 'Soco', [FORCE], v => [{ k: 'live', mode: 'transient', values: [v[0], v[0] * 0.2] }, bell(90, v[0] * 5, 1), { k: 'live', mode: 'limit', values: [-1, 60] }]),
  au('Dinâmica', 'soften', 'Amaciar ataques', [FORCE], v => [{ k: 'live', mode: 'transient', values: [-v[0], 0] }]),
  au('Dinâmica', 'sustain', 'Sustentar', [FORCE], v => [{ k: 'live', mode: 'transient', values: [0, v[0]] }, live('upward', [v[0]])]),
  // Limpeza
  au('Limpeza', 'de-reverb', 'Tirar eco da sala', [pc('Força', 0.6)], v => [live('deverb', v)]),
  au('Limpeza', 'de-click', 'Tirar estalos', [pc('Sensibilidade', 0.5)], v => [live('declick', v)]),
  au('Limpeza', 'de-harsh', 'Tirar aspereza', [FORCE], v => [live('dynamic', [3400, 0.9, -38, v[0] * 14]), live('dynamic', [7200, 1.2, -42, v[0] * 10])]),
  au('Limpeza', 'de-rumble', 'Tirar tremor de baixo', [hz('Abaixo de', 45, 20, 120)], v => [...steep('highpass', v[0]), ...steep('highpass', v[0])]),
  au('Limpeza', 'de-breath', 'Baixar respirações', [FORCE], v => [live('expand', [-30, 1 + v[0] * 2, 90]), live('dynamic', [5200, 0.8, -44, v[0] * 8])]),
  au('Limpeza', 'de-mouth', 'Tirar barulho de boca', [FORCE], v => [live('declick', [0.4 + v[0] * 0.6]), live('dynamic', [9000, 1, -46, v[0] * 8])]),
  au('Limpeza', 'voice-clean', 'Limpeza completa de voz', [FORCE], v => [...steep('highpass', 80), { k: 'live', mode: 'denoise', values: [8 + v[0] * 20, 8] }, live('deverb', [v[0] * 0.7]), { k: 'live', mode: 'deess', values: [6400, -36, 4 + v[0] * 6] }]),
  // Ambiente
  ...SPACES.map(([space, label, seconds, mix]) => au('Ambiente', `reverb-${space}`, label, [u('s', 'Duração', seconds, 0.1, 6), pc('Abafamento', 0.45), ms('Espera', 5, 0, 150), wet(mix)],
    v => [{ k: 'reverb', space, seconds: v[0], damp: v[1], pre: v[2] / 1000, mix: v[3] }])),
  au('Ambiente', 'dark-space', 'Espaço escuro', [u('s', 'Duração', 4.5, 0.5, 6), wet(0.45)], v => [{ k: 'pitch', semitones: -12, mix: v[1] * 0.4 }, { k: 'reverb', space: 'cathedral', seconds: v[0], damp: 0.9, pre: 0.03, mix: v[1] }]),
  au('Ambiente', 'cloud', 'Nuvem', [u('s', 'Duração', 4, 0.5, 6), wet(0.5)], v => [live('grain', [120, 0.5, 0, v[1] * 0.7], 0.6), { k: 'reverb', space: 'bloom', seconds: v[0], damp: 0.35, pre: 0, mix: v[1] }]),
  au('Ambiente', 'moving-room', 'Sala em movimento', [rate(0.35, 0.05, 4), wet(0.4)], v => [{ k: 'reverb', space: 'plate', seconds: 2.4, damp: 0.3, pre: 0.02, mix: v[1] }, { k: 'sweep', base: 14, depth: 5, rate: v[0], feedback: 0, mix: v[1], spread: true }]),
  au('Ambiente', 'megastore', 'Aviso em loja', [wet(0.35)], v => [...steep('highpass', 320), ...steep('lowpass', 4200), { k: 'reverb', space: 'tunnel', seconds: 1.7, damp: 0.5, pre: 0.04, mix: v[0] }]),
  // Eco
  au('Eco', 'echo-beat', 'Eco no ritmo', [BPM, pick('Tempo', ['1/1', '1/2', '1/4', '1/8'], 1), pc('Repetições', 0.45, 0, 0.9), wet(0.35)], v => [{ k: 'delay', time: 60 / v[0] / DIVISIONS[Math.round(v[1])], feedback: v[2], tone: 6000, mix: v[3] }]),
  au('Eco', 'echo-dotted', 'Eco pontuado', [BPM, pc('Repetições', 0.45, 0, 0.9), wet(0.35)], v => [{ k: 'delay', time: 60 / v[0] * 0.75, feedback: v[1], tone: 5500, mix: v[2], cross: true }]),
  au('Eco', 'echo-pattern', 'Eco em desenho', [BPM, pick('Desenho', ['Balanço', 'Galope', 'Tercinas', 'Escada', 'Largo']), pc('Repetições', 0.35, 0, 0.85), wet(0.45)], v => [live('taps', [v[0], v[1], v[2], v[3]], ring(180 / v[0], v[2]))]),
  au('Eco', 'echo-shy', 'Eco que espera a voz', [ms('Tempo', 360, 60, 1500), pc('Repetições', 0.5, 0, 0.88), pc('Recuo', 0.8), wet(0.5)], v => [live('duckecho', v, ring(v[0] / 1000, v[1]))]),
  au('Eco', 'echo-dub', 'Eco de dub', [ms('Tempo', 430, 80, 1500), pc('Repetições', 0.7, 0, 0.88), wet(0.45)], v => [{ k: 'delay', time: v[0] / 1000, feedback: v[1], tone: 1500, mix: v[2] }, { k: 'reverb', space: 'spring', seconds: 1.4, damp: 0.5, pre: 0, mix: v[2] * 0.4 }]),
  au('Eco', 'echo-lofi', 'Eco de brinquedo', [ms('Tempo', 260, 40, 1200), pc('Repetições', 0.5, 0, 0.88), wet(0.4)], v => [{ k: 'delay', time: v[0] / 1000, feedback: v[1], tone: 1900, mix: v[2] }, { k: 'live', mode: 'crush', values: [9, 4] }]),
  au('Eco', 'echo-rise', 'Eco que sobe', [ms('Tempo', 300, 60, 1200), u('st', 'Semitons', 7, -24, 24), wet(0.4)], v => [{ k: 'pitch', semitones: v[1], mix: v[2] * 0.5 }, { k: 'delay', time: v[0] / 1000, feedback: 0.6, tone: 7000, mix: v[2], cross: true }]),
  au('Eco', 'echo-robot', 'Eco metálico', [ms('Tempo', 38, 8, 120), pc('Repetições', 0.75, 0, 0.9), wet(0.4)], v => [{ k: 'delay', time: v[0] / 1000, feedback: v[1], tone: 8000, mix: v[2] }]),
  // Modulação
  au('Modulação', 'freq-shift', 'Deslocar frequências', [hz('Deslocamento', 80, -1000, 1000), wet(1)], v => [live('shift', v)]),
  au('Modulação', 'barber', 'Escada sem fim', [hz('Deslocamento', 1.2, -12, 12), wet(0.5)], v => [live('shift', [v[0], v[1]]), { k: 'sweep', base: 3, depth: 1.5, rate: 0.12, feedback: 0.6, mix: v[1] }]),
  au('Modulação', 'ensemble', 'Conjunto', [wet(0.6)], v => [{ k: 'sweep', base: 16, depth: 4, rate: 0.6, feedback: 0, mix: v[0], spread: true }, { k: 'sweep', base: 23, depth: 1.2, rate: 5.8, feedback: 0, mix: v[0] * 0.5, spread: true }]),
  au('Modulação', 'jet', 'Avião a jato', [rate(0.12, 0.02, 2), wet(0.6)], v => [{ k: 'sweep', base: 5, depth: 4.6, rate: v[0], feedback: 0.82, mix: v[1] }]),
  au('Modulação', 'deep-phaser', 'Phaser profundo', [rate(0.18, 0.02, 4), wet(0.6)], v => [{ k: 'phaser', rate: v[0], depth: 1, feedback: 0.7, mix: v[1] }, { k: 'phaser', rate: v[0] * 1.6, depth: 0.7, feedback: 0.3, mix: v[1] * 0.6 }]),
  au('Modulação', 'talk-wah', 'Fala de sintetizador', [pick('De', VOWEL_NAMES), pick('Até', VOWEL_NAMES, 2), rate(1.2, 0.05, 10), wet(0.85)], v => [live('vowel', v)]),
  au('Modulação', 'seasick', 'Enjoo', [FORCE], v => [live('wow', [0.7, v[0], 0]), { k: 'sweep', base: 12, depth: v[0] * 6, rate: 0.4, feedback: 0, mix: 0.4 }]),
  au('Modulação', 'harmonic-tremolo', 'Tremolo harmônico', [rate(4, 0.2, 14), pc('Profundidade', 0.7)], v => [{ k: 'phaser', rate: v[0], depth: v[1], feedback: 0, mix: 0.5 }, { k: 'pulse', rate: v[0], depth: v[1] * 0.5, wave: 'sine', target: 'volume' }]),
  // Distorção
  au('Distorção', 'tape-drive', 'Fita saturada', [FORCE, wet(0.7)], v => [{ k: 'shape', curve: 'tape', drive: 1 + v[0] * 9, mix: v[1] }, high(9000, -v[0] * 5), low(80, v[0] * 2)]),
  au('Distorção', 'diode-crunch', 'Crocante', [FORCE, wet(0.7)], v => [{ k: 'shape', curve: 'diode', drive: 2 + v[0] * 16, mix: v[1] }, pass('highpass', 40), pass('lowpass', 8500)]),
  au('Distorção', 'broken-amp', 'Amplificador com defeito', [FORCE], v => [{ k: 'gain', db: 4 }, { k: 'shape', curve: 'cross', drive: 1 + v[0] * 8, mix: 1 }]),
  au('Distorção', 'octave-fuzz', 'Fuzz com oitava', [FORCE, wet(0.6)], v => [{ k: 'shape', curve: 'octave', drive: 2 + v[0] * 14, mix: v[1] }, pass('highpass', 70), pass('lowpass', 7000)]),
  ...([['clean', 'Amplificador limpo', 1.6, 7000], ['british', 'Amplificador de rock', 9, 5200], ['metal', 'Amplificador de metal', 34, 4600]] as const).map(([id, label, drive, top]) =>
    au('Distorção', `amp-${id}`, label, [pc('Força', 0.6), db('Graves', 0, -12, 12), db('Agudos', 0, -12, 12)], v => [pass('highpass', 70), bell(700, 3, 0.7), { k: 'shape', curve: 'soft', drive: 1 + v[0] * drive, mix: 1 }, low(120, v[1]), high(2800, v[2]), ...steep('lowpass', top), { k: 'gain', db: 1.5 }])),
  au('Distorção', 'amp-bass', 'Amplificador de baixo', [FORCE], v => [{ k: 'comp', threshold: -24, ratio: 4, attack: 0.01, release: 0.12, makeup: 5 }, { k: 'shape', curve: 'tube', drive: 1 + v[0] * 7, mix: 0.5 }, low(90, 4), ...steep('lowpass', 3800)]),
  au('Distorção', 'digital-ruin', 'Ruína digital', [FORCE], v => [{ k: 'live', mode: 'crush', values: [8 - v[0] * 5, 3 + v[0] * 22] }, { k: 'shape', curve: 'fold', drive: 1 + v[0] * 3, mix: 0.4 }]),
  // Tom e voz
  au('Tom e voz', 'autotune', 'Afinação automática', [pick('Tom', NOTES), pick('Escala', ['Todas as notas', 'Maior', 'Menor', 'Pentatônica maior', 'Pentatônica menor', 'Uma nota só'], 1), pc('Rapidez', 0.9), pc('Força', 1), u('st', 'Semitons', 0, -12, 12)], v => [live('tune', v, 0.1)]),
  au('Tom e voz', 'vocoder', 'Vocoder', [hz('Nota', 110, 40, 440), pick('Som', ['Serra', 'Quadrada', 'Sussurro', 'Acorde maior', 'Acorde menor']), wet(1), pc('Brilho', 0.6)], v => [live('vocode', v)]),
  au('Tom e voz', 'octave-up', 'Oitava acima', [wet(0.5)], v => [{ k: 'pitch', semitones: 12, mix: v[0] }]),
  au('Tom e voz', 'octave-down', 'Oitava abaixo', [wet(0.5)], v => [{ k: 'pitch', semitones: -12, mix: v[0] }]),
  au('Tom e voz', 'choir', 'Coral', [wet(0.5)], v => [{ k: 'pitch', semitones: 12, mix: v[0] * 0.35 }, { k: 'pitch', semitones: -12, mix: v[0] * 0.35 }, { k: 'pitch', semitones: 7, mix: v[0] * 0.3 }, { k: 'sweep', base: 22, depth: 5, rate: 0.7, feedback: 0, mix: 0.5, spread: true }, { k: 'reverb', space: 'hall', seconds: 2.6, damp: 0.4, pre: 0.02, mix: v[0] * 0.6 }]),
  au('Tom e voz', 'detune', 'Desafinar de leve', [u('', 'Centésimos', 14, 1, 60), wet(0.5)], v => [{ k: 'pitch', semitones: v[0] / 100, mix: v[1] }, { k: 'pitch', semitones: -v[0] / 100, mix: v[1] * 0.6 }]),
  au('Tom e voz', 'chord-resonator', 'Cordas que respondem', [pick('Tom', NOTES), pick('Acorde', ['Oitavas', 'Maior', 'Menor', 'Suspenso', 'Maior com sétima', 'Menor com sétima', 'Diminuto'], 1), pc('Duração', 0.4), wet(0.5)], v => [live('chord', v, 0.15 + v[2] * 4)]),
  au('Tom e voz', 'monotone', 'Voz numa nota só', [pick('Tom', NOTES, 9), wet(1)], v => [live('tune', [v[0], 5, 1, v[1], 0], 0.1)]),
  au('Tom e voz', 'alien-voice', 'Voz de outro mundo', [FORCE], v => [live('shift', [40 + v[0] * 160, 0.7]), { k: 'sweep', base: 7, depth: 3, rate: 0.5, feedback: 0.5, mix: 0.4 }]),
  au('Tom e voz', 'anonymous', 'Esconder a identidade', [u('st', 'Semitons', -4, -12, 12)], v => [{ k: 'pitch', semitones: v[0], mix: 1 }, live('shift', [-18, 1]), ...steep('lowpass', 4500), live('bands', [0.6, 0, 0, 0])]),
  // Estéreo
  au('Estéreo', 'orbit', 'Girar em volta da cabeça', [rate(0.12, 0.02, 2), u('', 'Distância', 1.4, 0.5, 6)], v => [live('orbit', [v[0], 0, v[1], 0])]),
  au('Estéreo', 'place-3d', 'Posição em volta da cabeça', [u('°', 'Ângulo', 60, -180, 180), u('', 'Distância', 1.5, 0.5, 8), u('', 'Altura', 0, -3, 3)], v => [live('orbit', [0, v[0], v[1], v[2]])]),
  au('Estéreo', 'mono-to-wide', 'Mono para estéreo', [pc('Força', 0.6), ms('Atraso', 12, 4, 40)], v => [live('widen', v)]),
  au('Estéreo', 'mono-bass', 'Graves no centro', [hz('Abaixo de', 140, 40, 400)], v => [live('monobass', v)]),
  au('Estéreo', 'mid-side', 'Meio e lados', [db('Meio', 0, -24, 12), db('Lados', 0, -24, 12)], v => { const m = 10 ** (v[0] / 20) / 2, s = 10 ** (v[1] / 20) / 2; return [{ k: 'stereo', matrix: [m + s, m - s, m - s, m + s] }]; }),
  au('Estéreo', 'balance', 'Equilíbrio dos lados', [u('', 'Posição', 0, -1, 1)], v => [{ k: 'stereo', matrix: [Math.min(1, 1 - v[0]), 0, 0, Math.min(1, 1 + v[0])] }]),
  au('Estéreo', 'only-sides', 'Só o que está nos lados', [], () => [{ k: 'stereo', matrix: [0.5, -0.5, -0.5, 0.5] }]),
  // Ritmo
  au('Ritmo', 'pump', 'Respirar na batida', [BPM, pc('Profundidade', 0.8), u('', 'Curva', 1.6, 0.4, 5)], v => [live('pump', v)]),
  au('Ritmo', 'gate-pattern', 'Porta com desenho', [BPM, pick('Desenho', ['Colcheias', 'Três e pausa', 'Sincopado', 'Quebrado', 'Meio compasso', 'Dançante', 'Crescente', 'Aberto']), pc('Suavidade', 0.15)], v => [live('pattern', v)]),
  au('Ritmo', 'beat-repeat', 'Repetir a batida', [BPM, pick('Tempo', ['1/1', '1/2', '1/4', '1/8'], 1), u('', 'Vezes', 4, 2, 8), wet(1)], v => [live('repeat', [v[0], DIVISIONS[Math.round(v[1])], v[2], v[3]], 60 / v[0] / DIVISIONS[Math.round(v[1])] * v[2])]),
  au('Ritmo', 'tremolo-beat', 'Tremolo no ritmo', [BPM, pick('Tempo', ['1/1', '1/2', '1/4', '1/8'], 2), pc('Profundidade', 0.8)], v => [{ k: 'pulse', rate: v[0] / 60 * DIVISIONS[Math.round(v[1])], depth: v[2], wave: 'triangle', target: 'volume' }]),
  au('Ritmo', 'pan-beat', 'De um lado para o outro no ritmo', [BPM, pick('Tempo', ['1/1', '1/2', '1/4', '1/8'], 1), pc('Alcance', 0.9)], v => [{ k: 'pulse', rate: v[0] / 60 * DIVISIONS[Math.round(v[1])] / 2, depth: v[2], wave: 'triangle', target: 'pan' }]),
  au('Ritmo', 'wah-beat', 'Filtro no ritmo', [BPM, pick('Tempo', ['1/1', '1/2', '1/4', '1/8'], 1), u('', 'Ressonância', 4, 1, 12)], v => [{ k: 'wah', rate: v[0] / 60 * DIVISIONS[Math.round(v[1])], low: 260, high: 3600, q: v[2] }]),
  au('Ritmo', 'record-stop', 'Disco parando', [u('s', 'A cada', 4, 1, 16), u('s', 'Duração', 1, 0.2, 4)], v => [live('brake', v)]),
  // Textura
  ...NOISES.map(([label, id, level], i) => au('Textura', `noise-${id}`, label, [db('Volume', level, -60, -6)], v => [live('noise', [i, v[0]])])),
  au('Textura', 'tape-wobble', 'Fita ondulando', [u('Hz', 'Velocidade', 0.8, 0.1, 5), pc('Força', 0.4), pc('Tremor', 0.3)], v => [live('wow', v)]),
  au('Textura', 'tape-worn', 'Fita gasta', [FORCE, u('Hz', 'Velocidade', 1.4, 0.2, 8)], v => [live('dropout', v)]),
  au('Textura', 'old-film', 'Projetor antigo', [FORCE], v => [...steep('highpass', 160 + v[0] * 200), ...steep('lowpass', 7000 - v[0] * 3500), live('wow', [1.1, v[0] * 0.35, v[0] * 0.8]), live('noise', [3, -34 + v[0] * 12]), { k: 'stereo', matrix: [0.5, 0.5, 0.5, 0.5] }]),
  // Criativo
  au('Criativo', 'granular', 'Nuvem de grãos', [ms('Tamanho', 90, 15, 400), u('s', 'Espalhar', 0.4, 0, 1.8), u('st', 'Semitons', 0, -24, 24), wet(0.6)], v => [live('grain', v, v[1] + v[0] / 1000 * 2)]),
  au('Criativo', 'reverse-chunks', 'De trás para frente em pedaços', [ms('Tamanho', 280, 40, 1500), wet(1)], v => [live('backward', v, v[0] / 500)]),
  au('Criativo', 'glitch', 'Falha digital', [u('Hz', 'Velocidade', 7, 1, 24), pc('Quantas', 0.4), pick('Tipo', ['Misturadas', 'Some', 'Gagueja', 'Volta', 'Perde qualidade'])], v => [live('glitch', v, 1 / v[0])]),
  au('Criativo', 'bad-connection', 'Internet ruim', [FORCE], v => [live('glitch', [9, v[0] * 0.55, 2], 0.1), live('glitch', [5, v[0] * 0.3, 1], 0.1), { k: 'live', mode: 'crush', values: [11, 5] }]),
  au('Criativo', 'time-freeze', 'Tempo congelado', [wet(0.8)], v => [live('grain', [380, 0.12, 0, v[0]], 0.8), { k: 'reverb', space: 'bloom', seconds: 5, damp: 0.3, pre: 0, mix: v[0] * 0.8 }]),
  au('Criativo', 'octave-rain', 'Chuva de oitavas', [wet(0.5)], v => [live('grain', [70, 0.9, 12, v[0]], 1.1), { k: 'delay', time: 0.21, feedback: 0.5, tone: 8000, mix: v[0] * 0.6, cross: true }]),
  au('Criativo', 'broken-robot', 'Robô com defeito', [FORCE], v => [live('vocode', [82, 0, 0.8, 0.5]), live('glitch', [10, v[0] * 0.5, 0], 0.1)]),
  au('Criativo', 'radio-tuning', 'Procurando a estação', [FORCE], v => [...steep('highpass', 300), ...steep('lowpass', 3800), live('dropout', [0.4 + v[0] * 0.5, 2.2]), live('noise', [5, -32 + v[0] * 14])]),
];
