// Acervo de músicas livres. A lista vem com o app (public/musicas.json); cada música é buscada só quando a pessoa ouve ou usa.
export interface Song {
  id: number; /** título */ t: string; /** autor */ a: string; /** estilo */ c: string; /** segundos */ d: number; /** licença */ l: string; /** 1 se não tem voz */ i: 0 | 1; /** página da música */ u: string;
}
export const SONG_STYLES = ['Calma', 'Cinema', 'Clássica', 'Dançante', 'Eletrônica', 'Folk e acústica', 'Hip-hop', 'Jazz e blues', 'Mundo', 'Pop', 'Rock', '8 bits', 'Instrumental', 'Terror e suspense', 'Comédia', 'Vinhetas', 'Natal'];
/** Só estas não pedem crédito. */
export const isFree = (s: Song) => s.l.startsWith('CC0');
const PAGES: Record<string, string> = { 'CC0 1.0': 'publicdomain/zero/1.0', 'CC BY 4.0': 'licenses/by/4.0', 'CC BY 3.0': 'licenses/by/3.0', 'CC BY 2.5': 'licenses/by/2.5', 'CC BY 2.0': 'licenses/by/2.0' };
export const creditOf = (s: Song) => `“${s.t}”, ${s.a} — ${s.l} (https://creativecommons.org/${PAGES[s.l]}/)${s.u ? ` — ${s.u}` : ''}`;
