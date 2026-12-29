/** Aviso para quem tem chip Apple e baixou a versão Intel: ela funciona traduzida pelo sistema, mas fica lentíssima. */
type Text = [message: string, detail: string, download: string, keep: string];

const TEXTS: Record<string, Text> = {
  pt: ['Esta é a versão para Mac com processador Intel', 'Seu Mac tem chip Apple. Baixe o arquivo que termina em mac-arm64.dmg: o FlipCut fica muito mais rápido e seus projetos continuam salvos.', 'Baixar a versão certa', 'Continuar assim'],
  en: ['This is the version for Intel Macs', 'Your Mac has an Apple chip. Download the file ending in mac-arm64.dmg: FlipCut will be much faster and your projects stay saved.', 'Get the right version', 'Continue anyway'],
  es: ['Esta es la versión para Mac con procesador Intel', 'Tu Mac tiene chip de Apple. Descarga el archivo que termina en mac-arm64.dmg: FlipCut irá mucho más rápido y tus proyectos seguirán guardados.', 'Descargar la versión correcta', 'Continuar así'],
  fr: ['Cette version est destinée aux Mac Intel', 'Votre Mac a une puce Apple. Téléchargez le fichier qui se termine par mac-arm64.dmg : FlipCut sera bien plus rapide et vos projets restent enregistrés.', 'Obtenir la bonne version', 'Continuer ainsi'],
  de: ['Dies ist die Version für Macs mit Intel-Prozessor', 'Dein Mac hat einen Apple-Chip. Lade die Datei, die auf mac-arm64.dmg endet: FlipCut wird viel schneller, und deine Projekte bleiben erhalten.', 'Richtige Version laden', 'Trotzdem fortfahren'],
  ja: ['これはIntel搭載Mac用のバージョンです', 'お使いのMacはAppleチップ搭載です。末尾が mac-arm64.dmg のファイルをダウンロードすると大幅に速くなります。プロジェクトはそのまま残ります。', '正しいバージョンを入手', 'このまま続ける'],
  zh: ['这是适用于 Intel 处理器 Mac 的版本', '您的 Mac 使用 Apple 芯片。请下载以 mac-arm64.dmg 结尾的文件：FlipCut 会快得多，项目也会保留。', '获取正确版本', '仍然继续'],
};

export const textFor = (locale: string): Text => TEXTS[locale.slice(0, 2).toLowerCase()] ?? TEXTS.en;
export const isWrongVersion = (platform: NodeJS.Platform, translated: boolean) => platform === 'darwin' && translated;
