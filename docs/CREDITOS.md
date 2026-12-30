# Créditos

O código do FlipCut usa a [GNU GPL 3.0 ou posterior](../LICENSE). O que está nesta página é de outros autores e mantém a própria licença.

A legenda automática usa projetos abertos, que vão dentro do instalador:

- **[Whisper](https://github.com/openai/whisper)**, da OpenAI: modelos de fala `base` e `small`. Licença MIT.
- **[onnx-community](https://huggingface.co/onnx-community)**: os mesmos modelos no formato ONNX, reduzidos para 8 bits.
- **[Transformers.js](https://github.com/huggingface/transformers.js)**, da Hugging Face. Licença Apache 2.0.
- **[ONNX Runtime](https://github.com/microsoft/onnxruntime)**, da Microsoft. Licença MIT.

O automático que evita cobrir rostos e bichos usa dois detectores, que também rodam só na sua máquina:

- **[YuNet](https://github.com/opencv/opencv_zoo/tree/main/models/face_detection_yunet)**, de Shiqi Yu, pelo OpenCV Zoo: acha rostos (0,2 MB). Licença MIT.
- **[YOLOX Nano](https://github.com/Megvii-BaseDetection/YOLOX)**, da Megvii: acha pessoas e animais (3,7 MB). Licença Apache 2.0.

Os endereços e as somas SHA-256 conferidas estão em [scripts/detectors.json](../scripts/detectors.json).

As medidas das molduras vêm do [guia oficial do Google](https://services.google.com/fh/files/misc/universalsafezones-youtube.pdf), para o Shorts, e do [levantamento da Socialync](https://www.socialync.io/tools/safe-zones), para TikTok e Reels, que são aproximadas.

## Vídeo, som e 3D

- **[FFmpeg](https://ffmpeg.org) 8.1.4**: lê os arquivos de câmera. Só as partes com licença LGPL 2.1, compiladas por [scripts/build-decoder.sh](../scripts/build-decoder.sh).
- **[three.js](https://threejs.org)**: cenas 3D. Licença MIT.
- **[three-bvh-csg](https://github.com/gkjohnson/three-bvh-csg) e [three-mesh-bvh](https://github.com/gkjohnson/three-mesh-bvh)**, de Garrett Johnson: cortes entre formas. Licença MIT.
- **[Rapier](https://rapier.rs)**, da Dimforge: física. Licença Apache 2.0.
- **[RawTherapee Film Simulation Collection](https://rawpedia.rawtherapee.com/Film_Simulation)**, de Pat David, Pavlov Dmitry e Michael Ezra: 136 visuais de filmes fotográficos e 33 climas de cinema. Licença [CC BY-SA 4.0](https://creativecommons.org/licenses/by-sa/4.0/deed.pt-br), que também vale para as nossas versões reduzidas, em `public/films`. Os nomes dos filmes são marcas dos seus donos, que não têm ligação com o FlipCut.
- **[mediabunny](https://mediabunny.dev)**: leitura e gravação de vídeo. Licença MPL 2.0.

## Plugins

- **[QuickJS](https://bellard.org/quickjs/)**, de Fabrice Bellard e Charlie Gordon, pelo [quickjs-emscripten](https://github.com/justjake/quickjs-emscripten), de Jake Teton-Landis: roda os plugins de edição isolados. Licença MIT.
- **[gl-transitions](https://gl-transitions.com) 3.9.0**: 499 transições. Licença MIT, menos duas, que são BSD. A autoria de cada uma vai junto no app.
- **[ISF-Files](https://github.com/Vidvox/ISF-Files)**, da Vidvox: 130 efeitos. Licença MIT.

O FlipCut adaptou o código para rodar nele, com controles no lugar de valores fixos quando o formato permite.

## Leitura de edições prontas

- **[Tesseract.js](https://github.com/naptha/tesseract.js) 7** e os dados de idioma do **[Tesseract](https://github.com/tesseract-ocr/tesseract)**: leem os textos da imagem. Licença Apache 2.0.

## Fontes

Anton, Bangers, Bebas Neue, Caveat, Cinzel, Inter, Monoton, Oswald, Pacifico, Playfair Display, Press Start 2P e Space Mono: SIL Open Font License 1.1. Permanent Marker: Apache 2.0. Vêm pelo projeto [Fontsource](https://fontsource.org).

## Fotos e sons dos modelos

- **160 fotos** em domínio público ou CC0, quase todas do Wikimedia Commons.
- **813 sons** em CC0: 523 do [Freesound](https://freesound.org) e 290 do [SFX Kit](https://huggingface.co/datasets/wyzowl/sfx-kit), da Wyzowl.

A origem de cada arquivo está em [ORIGENS.tsv](ORIGENS.tsv).

## Músicas

O acervo lista 4.823 músicas: 3.427 do [Free Music Archive](https://freemusicarchive.org) e 1.396 de Kevin MacLeod, do [Incompetech](https://incompetech.com). Elas não vão no instalador: são baixadas quando você ouve ou usa. Todas permitem uso comercial e mudanças, e a licença de cada uma aparece na lista:

| Licença | Músicas | Pede crédito |
| --- | --- | --- |
| CC0 1.0 | 171 | Não |
| CC BY 2.0, 2.5, 3.0 e 4.0 | 4.652 | Sim |

O comando **Copiar créditos das músicas** monta o texto para a descrição do vídeo.

## Vídeos e músicas de exemplo

- **[Big Buck Bunny](https://peach.blender.org)**, © 2008 Blender Foundation, licença [CC BY 3.0](https://creativecommons.org/licenses/by/3.0/): `borboleta`, `coelho`, `floresta`, a imagem de `narracao` e a música `orquestra`.
- **[Sintel](https://durian.blender.org)**, © Blender Foundation, licença [CC BY 3.0](https://creativecommons.org/licenses/by/3.0/): `deserto`.
- **[Tears of Steel](https://mango.blender.org)**, © Blender Foundation, licença [CC BY 3.0](https://creativecommons.org/licenses/by/3.0/): cenas recortadas e recoloridas nas imagens e no vídeo do README. Não vão no programa.
- **NASA**, domínio público: Terra, Lua e aurora nas mesmas imagens. A NASA não tem ligação com o FlipCut.
- **[FLEURS](https://huggingface.co/datasets/google/fleurs)**, do Google, licença [CC BY 4.0](https://creativecommons.org/licenses/by/4.0/): a voz de `narracao`.
- As outras músicas de exemplo e os primeiros sons foram criados do zero por [scripts/build-sounds.mjs](../scripts/build-sounds.mjs).

Os trechos foram cortados, reduzidos e recomprimidos. Se publicar um vídeo com eles, mantenha o crédito.

Os textos completos das licenças estão em [LICENCAS.txt](LICENCAS.txt).

## Testes

Fora do instalador: a voz de `tests/fixtures/frase.webm` também vem do FLEURS. O som foi recomprimido e recebeu uma imagem lisa.
