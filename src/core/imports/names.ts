// Nomes de efeitos, transições e filtros de outros editores, ligados ao mais parecido do FlipCut.
import { normalize } from '../agents/features';
import type { Blend, TextAnimation } from '../types';

export interface Match { id: string; /** Mesmo efeito, e não só parecido. */ exact: boolean }
type Row = [pattern: RegExp, id: string, exact?: boolean];
const finder = (rows: Row[], fallback: string | null) => (name: string): Match | null => {
  const clean = normalize(name);
  for (const [pattern, id, exact = false] of rows) if (pattern.test(clean)) return { id, exact };
  return fallback ? { id: fallback, exact: false } : null;
};

export const matchTransition = finder([
  [/^(cross )?(dissolve|dissolver|mix|cross ?fade|crossfade|fundir|叠化|mezclar|disolvencia)( cruzada)?$/, 'dissolve', true], [/dip to black|fade to black|black fade|preto|negro|闪黑|fade in out/, 'dip-black', true], [/dip to white|white (flash|fade)|branco|blanco|闪白/, 'dip-white', true],
  [/film dissolve/, 'dissolve-film', true], [/additive/, 'dissolve-add', true], [/ink|tinta/, 'dissolve-ink'], [/snow|noise|static|ruido|雪花/, 'static'],
  [/rgb|color(ful)? (split|glitch)|chroma/, 'rgb'], [/glitch|falha|故障|distor/, 'glitch'], [/vhs|rewind|tape|fita/, 'vhs'], [/pixel|mosaic|mosaico/, 'pixels'],
  [/whip|chicote|swish/, 'whip'], [/(pull|puxar).*(in|frente)|zoom in|mergulh|推近/, 'zoom-in'], [/(pull|puxar).*out|zoom out|afast|拉远/, 'zoom-out'], [/zoom.*(blur|desfoque)/, 'zoom-blur'], [/zoom.*(spin|rota)|spiral zoom/, 'zoom-spin'], [/zoom|scale/, 'zoom-blur'],
  [/spin|rota|gir|旋转/, 'spin'], [/shake|tremor|vibra|抖动/, 'shake'], [/(burn|queim|燃烧)/, 'burn'], [/light leak|vazamento|leak|漏光/, 'light-leak'], [/flash|clarao|flare|闪光/, 'flash'], [/glow|brilho|bloom/, 'glow'], [/strobe|estrobo/, 'strobe'],
  [/page|pagina|book|livro|翻页/, 'page-turn'], [/cube|cubo|立方/, 'cube'], [/door|porta|开门/, 'doors-open'], [/flip|virar|翻转/, 'flip-h'], [/fold|dobr/, 'fold'], [/card|carta/, 'cards'],
  [/clock|relogio|radial/, 'clock'], [/iris|circle|circulo|round|圆/, 'circle-open'], [/heart|corac/, 'heart'], [/star|estrela/, 'star'], [/diamond|losango/, 'diamond'], [/blind|persiana|百叶/, 'blinds'], [/check|tabuleiro/, 'checker'], [/split|divid|分割/, 'split-h'],
  [/tear|torn|rasg|paper|papel|撕/, 'wipe-torn'], [/(wipe|cortina|limpar|擦除|barn).*(left|esquerda|左)/, 'wipe-left', true], [/(wipe|cortina|擦除).*(up|cima|上)/, 'wipe-up', true], [/(wipe|cortina|擦除).*(down|baixo|下)/, 'wipe-down', true], [/wipe|cortina|limpar|擦除|barn door/, 'wipe', true],
  [/(push|slide|deslizar|empurrar|move|滑).*(left|esquerda|左)/, 'push-left'], [/(push|slide|deslizar|empurrar|move|滑).*(up|cima|上)/, 'push-up'], [/(push|slide|deslizar|empurrar|move|滑).*(down|baixo|下)/, 'push-down'], [/push|slide|desliz|empurr|move|滑/, 'push'], [/cover|cobrir/, 'cover'],
  [/water|ripple|wave|onda|agua|水/, 'ripple'], [/swirl|twirl|vortex|redemoinho|漩涡/, 'swirl'], [/melt|derret|liquid/, 'melt'], [/smoke|fumaca|烟/, 'smoke'], [/fire|fogo|火/, 'fire'], [/glass|vidro|shatter|broken/, 'glass-break'], [/film|filme|胶片/, 'film-roll'], [/comic|cartoon|halftone/, 'halftone'], [/blur|desfo|模糊/, 'blur'], [/invert|negativ/, 'negative'],
], 'dissolve');

export const matchEffect = finder([
  [/vhs|fita|录像|camcorder/, 'vhs'], [/rgb|chromatic|aberra|cores separadas|色差/, 'rgb-split'], [/glitch|falha|故障/, 'glitch'], [/crt|old tv|tv antiga|电视/, 'crt'], [/scan ?line|varredura/, 'scanlines'], [/old film|filme antigo|retro film|super ?8|老电影/, 'old-film'], [/grain|grao|noise|ruido|颗粒|噪点/, 'grain'],
  [/camera shake|shake|tremor|tremid|抖动|handheld/, 'shake'], [/heart ?beat|batimento|心跳/, 'heartbeat'], [/zoom.*(beat|pulse)|pulse|puls/, 'pulse'], [/zoom/, 'zoom-beat'], [/ghost|fantasma|trail|rastro|残影/, 'ghosts'],
  [/directional blur|motion blur|movimento/, 'blur-directional', true], [/radial blur|zoom blur/, 'blur-zoom'], [/tilt/, 'tilt-shift', true], [/bokeh/, 'bokeh'], [/gaussian|blur|desfo|模糊/, 'frosted'],
  [/neon|edge glow|霓虹/, 'neon'], [/halation|halo/, 'halation'], [/star ?(light|glow)|estrela/, 'star-glow'], [/glow|bloom|brilho|发光|柔光/, 'glow'], [/light leak|leak|vazamento|漏光/, 'leak'], [/ray|raios|光线/, 'rays'], [/flare|reflexo/, 'flare'], [/strobe|flash|flicker|闪/, 'strobe'], [/disco|party|festa/, 'disco'], [/rainbow|arco iris|彩虹/, 'rainbow'], [/prism/, 'prism'],
  [/snow|neve|雪/, 'snow'], [/rain|chuva|雨/, 'rain'], [/confetti|confete|彩带/, 'confetti'], [/heart|corac|爱心/, 'hearts'], [/sparkle|glitter|brilhin|闪粉|星星/, 'sparkles'], [/bubble|bolha/, 'bubbles'], [/firefl|vaga lume|萤火/, 'fireflies'], [/ember|spark|faisca|火花/, 'embers'], [/fire|flame|fogo|火/, 'flames'], [/smoke|fumaca|烟/, 'smoke'], [/fog|mist|nevoa|雾/, 'fog'], [/dust|poeira|灰尘/, 'dust'], [/lightning|relampago|闪电/, 'lightning'], [/petal|petala|花瓣/, 'petals'], [/star|meteor|流星/, 'meteors'],
  [/pixel|mosaic|马赛克/, 'pixelate'], [/halftone|meio tom/, 'halftone'], [/comic|quadrinho|漫画/, 'comic'], [/cartoon|toon|anime|desenho/, 'toon'], [/sketch|pencil|lapis|素描/, 'sketch'], [/oil|oleo|油画/, 'oil'], [/watercolor|aquarela/, 'watercolor'], [/invert|negativ|反色/, 'invert', true], [/posteri/, 'posterize', true], [/thermal|heat map|termica|热成像/, 'thermal'], [/night vision|visao noturna|夜视/, 'night'], [/x ?ray|raio x/, 'x-ray'], [/emboss|relevo/, 'emboss', true],
  [/fish ?eye|olho de peixe|鱼眼/, 'fisheye', true], [/kaleido|caleido|万花筒/, 'kaleidoscope', true], [/mirror|espelho|镜像/, 'mirror', true], [/swirl|twirl|redemoinho/, 'swirl', true], [/wave|ripple|onda|波纹/, 'wave'], [/bulge|lupa/, 'bulge', true], [/shatter|broken glass|vidro quebrado/, 'shatter'],
  [/letterbox|cinema bars|black bars|faixas|widescreen|黑边/, 'letterbox', true], [/viewfinder|recording|rec|gravando|录制/, 'viewfinder'], [/polaroid|instant/, 'polaroid'], [/film (strip|frame)|tira de filme|胶片框/, 'film-strip'], [/vignett|vinheta|暗角/, 'vignette-soft', true], [/split|three|triple|tela dividida|分屏/, 'split-screen'], [/border|frame|moldura|borda|边框/, 'border'],
  [/black (and|&) white|b w|mono|preto e branco|黑白/, 'mono', true], [/sharpen|nitidez|锐化/, 'sharpen', true], [/dream|sonho|梦/, 'dream'], [/hdr/, 'hdr'],
], null);

export const matchLook = finder([
  [/black|white|b w|mono|noir|preto|黑白/, 'noir'], [/teal|orange|blockbuster|青橙/, 'teal-orange'], [/sepia/, 'sepia'], [/vintage|retro|old|复古/, 'seventies'], [/film|kodak|portra|胶片/, 'portrait-film'], [/fuji/, 'film-cool'], [/fade|desbot/, 'faded'], [/warm|quente|sun|gold|暖/, 'golden'], [/cold|cool|frio|ice|冷/, 'arctic'], [/night|moon|noite|夜/, 'moonlight'],
  [/cyber|neon|赛博/, 'cyber'], [/horror|dark|terror/, 'horror'], [/food|delicious|comida|美食/, 'food'], [/forest|green|floresta|森/, 'forest'], [/sea|ocean|blue|mar|海/, 'ocean'], [/pink|rose|rosa|粉/, 'rose'], [/skin|portrait|natural|fresh|clear|bright|pele|清/, 'clean'], [/drama|contrast|metal/, 'drama'], [/cinema|movie|电影/, 'blockbuster'], [/80|eight/, 'eighties'], [/desert|deserto/, 'desert'],
], 'clean');

export const matchBlend = (name: string): Blend | null => {
  const found = finder([[/linear burn/, 'linearburn'], [/screen|clarear cor|滤色/, 'screen'], [/multiply|multiplic|正片叠底/, 'multiply'], [/soft ?light|luz suave|柔光/, 'softlight'], [/hard ?light|luz (direta|forte)|强光/, 'hardlight'], [/overlay|sobrepor|叠加/, 'overlay'], [/lighten|clarear|变亮/, 'lighten'], [/darken|escurecer|变暗/, 'darken'], [/color dodge|颜色减淡/, 'dodge'], [/color burn|颜色加深/, 'burn'], [/add|linear dodge|adic/, 'add'], [/difference|diferenc/, 'difference'], [/exclusion/, 'exclusion'], [/subtract/, 'subtract']], null)(name);
  return found?.id as Blend ?? null;
};

export const matchTextMove = (name: string): Match & { id: TextAnimation } => finder([
  [/typewriter|typing|digit|maquina|打字/, 'type', true], [/word|palavra|karaoke|逐字/, 'words'], [/fade|aparec|渐显/, 'fade', true], [/bounce|spring|elastic|mola|quicar|弹/, 'spring'], [/drop|fall|cair|落/, 'drop'], [/(slide|fly|move|deslizar).*(up|cima)|rise|subir|向上/, 'rise'], [/slide|fly|desliz|滑/, 'slide'], [/spin|rota|gir|旋转/, 'spin'], [/flip|virar|翻/, 'flip'], [/shake|trem|抖/, 'shake'], [/flicker|flash|blink|glitch|pisc|闪/, 'flicker'], [/zoom ?(out|down)|slam|缩小/, 'slam'], [/zoom|pop|grow|surg|放大/, 'pop']], 'fade')(name) as Match & { id: TextAnimation };
