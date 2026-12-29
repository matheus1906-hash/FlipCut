// Perfis de cor medidos de filmes de verdade. Cada um é uma tabela em public/films, carregada só quando usada.
// Origem: RawTherapee Film Simulation Collection (2015-09-20), de Pat David, Pavlov Dmitry e Michael Ezra, licença CC BY-SA 4.0.
// Os nomes das marcas só informam qual filme cada perfil imita; nenhuma delas participa do FlipCut.

export type FilmCategory = 'Filme Kodak' | 'Filme Fuji' | 'Outros filmes' | 'Instantâneo' | 'Filme preto e branco' | 'Clima de cinema';
/** Lado da tabela: 25 passos por cor. */
export const FILM_SIZE = 25;

const GROUPS: Record<FilmCategory, [id: string, label: string][]> = {
  'Filme Kodak': [
    ['kodak-e-100-gx-ektachrome-100', 'Kodak E-100 GX Ektachrome 100'], ['kodak-ektachrome-100-vs', 'Kodak Ektachrome 100 VS'], ['kodak-ektachrome-100-vs-generico', 'Kodak Ektachrome 100 VS (Generic)'], ['kodak-ektar-100', 'Kodak Ektar 100'],
    ['kodak-elite-100-xpro', 'Kodak Elite 100 XPRO'], ['kodak-elite-chrome-200', 'Kodak Elite Chrome 200'], ['kodak-elite-chrome-400', 'Kodak Elite Chrome 400'], ['kodak-elite-color-200', 'Kodak Elite Color 200'],
    ['kodak-elite-color-400', 'Kodak Elite Color 400'], ['kodak-elite-extracolor-100', 'Kodak Elite ExtraColor 100'], ['kodak-kodachrome-200', 'Kodak Kodachrome 200'], ['kodak-kodachrome-25', 'Kodak Kodachrome 25'],
    ['kodak-kodachrome-64', 'Kodak Kodachrome 64'], ['kodak-kodachrome-64-generico', 'Kodak Kodachrome 64 (Generic)'], ['kodak-portra-160', 'Kodak Portra 160'], ['kodak-portra-160-mais1', 'Kodak Portra 160 +1'],
    ['kodak-portra-160-mais2', 'Kodak Portra 160 +2'], ['kodak-portra-160-nc', 'Kodak Portra 160 NC'], ['kodak-portra-160-vc', 'Kodak Portra 160 VC'], ['kodak-portra-160-menos1', 'Kodak Portra 160 −1'],
    ['kodak-portra-400', 'Kodak Portra 400'], ['kodak-portra-400-mais1', 'Kodak Portra 400 +1'], ['kodak-portra-400-mais2', 'Kodak Portra 400 +2'], ['kodak-portra-400-nc', 'Kodak Portra 400 NC'],
    ['kodak-portra-400-uc', 'Kodak Portra 400 UC'], ['kodak-portra-400-vc', 'Kodak Portra 400 VC'], ['kodak-portra-400-menos1', 'Kodak Portra 400 −1'], ['kodak-portra-800', 'Kodak Portra 800'],
    ['kodak-portra-800-mais1', 'Kodak Portra 800 +1'], ['kodak-portra-800-mais2', 'Kodak Portra 800 +2'], ['kodak-portra-800-hc', 'Kodak Portra 800 HC'], ['kodak-portra-800-menos1', 'Kodak Portra 800 −1'],
  ],
  'Filme Fuji': [
    ['fuji-160c', 'Fuji 160C'], ['fuji-160c-mais1', 'Fuji 160C +1'], ['fuji-160c-mais2', 'Fuji 160C +2'], ['fuji-160c-menos1', 'Fuji 160C −1'],
    ['fuji-400h', 'Fuji 400H'], ['fuji-400h-mais1', 'Fuji 400H +1'], ['fuji-400h-mais2', 'Fuji 400H +2'], ['fuji-400h-menos1', 'Fuji 400H −1'],
    ['fuji-800z', 'Fuji 800Z'], ['fuji-800z-mais1', 'Fuji 800Z +1'], ['fuji-800z-mais2', 'Fuji 800Z +2'], ['fuji-800z-menos1', 'Fuji 800Z −1'],
    ['fuji-astia-100-generico', 'Fuji Astia 100 (Generic)'], ['fuji-astia-100f', 'Fuji Astia 100F'], ['fuji-fp-100c', 'Fuji FP-100c'], ['fuji-fp-100c-mais1', 'Fuji FP-100c +1'],
    ['fuji-fp-100c-cool', 'Fuji FP-100c Cool'], ['fuji-fp-100c-negative', 'Fuji FP-100c Negative'], ['fuji-fp-100c-menos1', 'Fuji FP-100c −1'], ['fuji-provia-100-generico', 'Fuji Provia 100 (Generic)'],
    ['fuji-provia-100f', 'Fuji Provia 100F'], ['fuji-provia-400f', 'Fuji Provia 400F'], ['fuji-provia-400x', 'Fuji Provia 400X'], ['fuji-sensia-100', 'Fuji Sensia 100'],
    ['fuji-superia-100', 'Fuji Superia 100'], ['fuji-superia-1600', 'Fuji Superia 1600'], ['fuji-superia-1600-mais1', 'Fuji Superia 1600 +1'], ['fuji-superia-1600-mais2', 'Fuji Superia 1600 +2'],
    ['fuji-superia-1600-menos1', 'Fuji Superia 1600 −1'], ['fuji-superia-200', 'Fuji Superia 200'], ['fuji-superia-200-xpro', 'Fuji Superia 200 XPRO'], ['fuji-superia-400', 'Fuji Superia 400'],
    ['fuji-superia-400-mais1', 'Fuji Superia 400 +1'], ['fuji-superia-400-mais2', 'Fuji Superia 400 +2'], ['fuji-superia-400-menos1', 'Fuji Superia 400 −1'], ['fuji-superia-800', 'Fuji Superia 800'],
    ['fuji-superia-hg-1600', 'Fuji Superia HG 1600'], ['fuji-superia-reala-100', 'Fuji Superia Reala 100'], ['fuji-superia-x-tra-800', 'Fuji Superia X-Tra 800'], ['fuji-velvia-100-generico', 'Fuji Velvia 100 (Generic)'],
    ['fuji-velvia-50', 'Fuji Velvia 50'],
  ],
  'Outros filmes': [
    ['agfa-precisa-100', 'Agfa Precisa 100'], ['agfa-ultra-color-100', 'Agfa Ultra Color 100'], ['agfa-vista-200', 'Agfa Vista 200'], ['lomography-redscale-100', 'Lomography Redscale 100'],
    ['lomography-x-pro-slide-200', 'Lomography X-Pro Slide 200'],
  ],
  'Instantâneo': [
    ['polaroid-669', 'Polaroid 669'], ['polaroid-669-cold', 'Polaroid 669 Cold'], ['polaroid-690', 'Polaroid 690'], ['polaroid-690-cold', 'Polaroid 690 Cold'],
    ['polaroid-690-warm', 'Polaroid 690 Warm'], ['polaroid-px-100uv-cold', 'Polaroid PX-100UV+ Cold'], ['polaroid-px-100uv-warm', 'Polaroid PX-100UV+ Warm'], ['polaroid-px-680', 'Polaroid PX-680'],
    ['polaroid-px-680-cold', 'Polaroid PX-680 Cold'], ['polaroid-px-680-warm', 'Polaroid PX-680 Warm'], ['polaroid-px-70', 'Polaroid PX-70'], ['polaroid-px-70-cold', 'Polaroid PX-70 Cold'],
    ['polaroid-px-70-warm', 'Polaroid PX-70 Warm'], ['polaroid-polachrome', 'Polaroid Polachrome'], ['polaroid-time-zero-expired', 'Polaroid Time Zero (Expired)'], ['polaroid-time-zero-expired-cold', 'Polaroid Time Zero (Expired) Cold'],
  ],
  'Filme preto e branco': [
    ['agfa-apx-100', 'Agfa APX 100'], ['agfa-apx-25', 'Agfa APX 25'], ['fuji-fp-3000b', 'Fuji FP-3000b'], ['fuji-fp-3000b-hc', 'Fuji FP-3000b HC'],
    ['fuji-fp-3000b-negative', 'Fuji FP-3000b Negative'], ['fuji-fp-3000b-negative-early', 'Fuji FP-3000b Negative Early'], ['fuji-neopan-1600', 'Fuji Neopan 1600'], ['fuji-neopan-1600-mais1', 'Fuji Neopan 1600 +1'],
    ['fuji-neopan-1600-mais2', 'Fuji Neopan 1600 +2'], ['fuji-neopan-1600-menos1', 'Fuji Neopan 1600 −1'], ['fuji-neopan-acros-100', 'Fuji Neopan Acros 100'], ['ilford-delta-100', 'Ilford Delta 100'],
    ['ilford-delta-3200', 'Ilford Delta 3200'], ['ilford-delta-400', 'Ilford Delta 400'], ['ilford-fp4-plus-125', 'Ilford FP4 Plus 125'], ['ilford-hp5', 'Ilford HP5'],
    ['ilford-hp5-mais1', 'Ilford HP5 +1'], ['ilford-hp5-mais2', 'Ilford HP5 +2'], ['ilford-hp5-plus-400', 'Ilford HP5 Plus 400'], ['ilford-hp5-menos1', 'Ilford HP5 −1'],
    ['ilford-hps-800', 'Ilford HPS 800'], ['ilford-pan-f-plus-50', 'Ilford Pan F Plus 50'], ['ilford-xp2', 'Ilford XP2'], ['kodak-bw-400-cn', 'Kodak BW 400 CN'],
    ['kodak-hie-hs-infra', 'Kodak HIE (HS Infra)'], ['kodak-t-max-100', 'Kodak T-Max 100'], ['kodak-t-max-400', 'Kodak T-Max 400'], ['kodak-tmax-3200', 'Kodak TMAX 3200'],
    ['kodak-tri-x-400', 'Kodak TRI-X 400'], ['kodak-tri-x-400-mais1', 'Kodak TRI-X 400 +1'], ['kodak-tri-x-400-mais2', 'Kodak TRI-X 400 +2'], ['kodak-tri-x-400-menos1', 'Kodak TRI-X 400 −1'],
    ['polaroid-664', 'Polaroid 664'], ['polaroid-665', 'Polaroid 665'], ['polaroid-665-negative', 'Polaroid 665 Negative'], ['polaroid-665-negative-hc', 'Polaroid 665 Negative HC'],
    ['polaroid-667', 'Polaroid 667'], ['polaroid-672', 'Polaroid 672'], ['rollei-ir-400', 'Rollei IR 400'], ['rollei-ortho-25', 'Rollei Ortho 25'],
    ['rollei-retro-100-tonal', 'Rollei Retro 100 Tonal'], ['rollei-retro-80s', 'Rollei Retro 80s'],
  ],
  'Clima de cinema': [
    ['anime', 'Anime'], ['azul-e-laranja', 'Azul e laranja 4'], ['azul-e-laranja-1', 'Azul e laranja 1'], ['azul-e-laranja-2', 'Azul e laranja 2'],
    ['azul-e-laranja-3', 'Azul e laranja 3'], ['azul-magenta-e-ouro', 'Azul, magenta e ouro'], ['brasa', 'Brasa 2'], ['calor-suave', 'Calor suave'],
    ['cores-de-outono', 'Cores de outono'], ['dia-virando-noite', 'Dia virando noite 2'], ['esfumacado', 'Esfumaçado'], ['fim-do-por-do-sol', 'Fim do pôr do sol'],
    ['futuro-frio-1', 'Futuro frio 1'], ['futuro-frio-2', 'Futuro frio 2'], ['futuro-frio-3', 'Futuro frio 3'], ['futuro-frio-4', 'Futuro frio 4'],
    ['inverno-nitido', 'Inverno nítido'], ['luar', 'Luar 2'], ['luz-de-vela', 'Luz de vela'], ['negativo-colorido', 'Negativo colorido'],
    ['noite-com-neblina', 'Noite com neblina'], ['quente-nitido', 'Quente nítido'], ['sem-azuis', 'Sem azuis'], ['sem-banho-1', 'Sem banho 1'],
    ['sem-banho-2', 'Sem banho 2'], ['sem-banho-3', 'Sem banho 3'], ['sem-banho-4', 'Sem banho 4'], ['tensao-verde-1', 'Tensão verde 1'],
    ['tensao-verde-2', 'Tensão verde 2'], ['tensao-verde-3', 'Tensão verde 3'], ['tensao-verde-4', 'Tensão verde 4'], ['terror-azul', 'Terror azul'],
    ['vermelho-azul-e-amarelo', 'Vermelho, azul e amarelo'],
  ],
};

export const FILMS = Object.entries(GROUPS).flatMap(([category, films]) => films.map(([id, label]) => ({ id, label, category: category as FilmCategory })));
const IDS = new Set(FILMS.map(f => f.id));
export const isFilm = (id: string) => IDS.has(id);
