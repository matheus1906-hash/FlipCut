// Fontes que vão dentro do app: o texto sai igual em qualquer computador, na tela e no arquivo exportado.
import anton from '@fontsource/anton/files/anton-latin-400-normal.woff2?url';
import bangers from '@fontsource/bangers/files/bangers-latin-400-normal.woff2?url';
import bebas from '@fontsource/bebas-neue/files/bebas-neue-latin-400-normal.woff2?url';
import caveat from '@fontsource/caveat/files/caveat-latin-700-normal.woff2?url';
import cinzel from '@fontsource/cinzel/files/cinzel-latin-700-normal.woff2?url';
import inter from '@fontsource/inter/files/inter-latin-800-normal.woff2?url';
import monoton from '@fontsource/monoton/files/monoton-latin-400-normal.woff2?url';
import oswald from '@fontsource/oswald/files/oswald-latin-600-normal.woff2?url';
import pacifico from '@fontsource/pacifico/files/pacifico-latin-400-normal.woff2?url';
import marker from '@fontsource/permanent-marker/files/permanent-marker-latin-400-normal.woff2?url';
import playfair from '@fontsource/playfair-display/files/playfair-display-latin-700-normal.woff2?url';
import pixel from '@fontsource/press-start-2p/files/press-start-2p-latin-400-normal.woff2?url';
import mono from '@fontsource/space-mono/files/space-mono-latin-700-normal.woff2?url';
import type { TextFont } from '../core/types';

const FILES: Record<TextFont, string> = {
  sans: inter, impact: anton, poster: bebas, narrow: oswald, elegant: playfair, script: pacifico, hand: caveat,
  mono, marker, comic: bangers, pixel, epic: cinzel, retro: monoton,
};
/** Letras que a fonte não tem, como ideogramas, saem na do sistema. */
export const familyOf = (font: TextFont) => `"FlipCut ${font}", "Segoe UI", "Helvetica Neue", Arial, "Noto Sans CJK SC", sans-serif`;
/** A mesma altura aparente em todas: umas nascem bem maiores que as outras. */
export const FONT_SIZE: Partial<Record<TextFont, number>> = { impact: 1.05, poster: 1.25, hand: 1.3, pixel: 0.66, retro: 0.85, mono: 0.88, epic: 0.92 };

let loaded: Promise<unknown> | null = null;
/** Vale na página e nos trabalhadores que exportam. Uma fonte que falhar não impede o resto. */
export const loadFonts = () => loaded ??= Promise.all(Object.entries(FILES).map(async ([id, url]) => {
  const face = new FontFace(`FlipCut ${id}`, `url(${JSON.stringify(new URL(url, self.location.href).href)})`);
  try { (globalThis.document?.fonts ?? (self as unknown as { fonts: FontFaceSet }).fonts).add(await face.load()); } catch (e) { console.warn(`Fonte ${id} não carregou`, e); }
}));
