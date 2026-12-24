# Créditos

A legenda automática usa projetos abertos, que vão dentro do instalador:

- **[Whisper](https://github.com/openai/whisper)**, da OpenAI: modelos de fala `base` e `small`. Licença MIT.
- **[onnx-community](https://huggingface.co/onnx-community)**: os mesmos modelos no formato ONNX, reduzidos para 8 bits.
- **[Transformers.js](https://github.com/huggingface/transformers.js)**, da Hugging Face. Licença Apache 2.0.
- **[ONNX Runtime](https://github.com/microsoft/onnxruntime)**, da Microsoft. Licença MIT.

## Vídeo, som e 3D

- **[FFmpeg](https://ffmpeg.org) 8.1.4**: lê os arquivos de câmera. Só as partes com licença LGPL 2.1, compiladas por [scripts/build-decoder.sh](../scripts/build-decoder.sh).
- **[three.js](https://threejs.org)**: cenas 3D. Licença MIT.
- **[mediabunny](https://mediabunny.dev)**: leitura e gravação de vídeo. Licença MPL 2.0.

## Plugins

- **[gl-transitions](https://gl-transitions.com) 3.9.0**: 499 transições. Licença MIT, menos duas, que são BSD. A autoria de cada uma vai junto no app.
- **[ISF-Files](https://github.com/Vidvox/ISF-Files)**, da Vidvox: 130 efeitos. Licença MIT.

O FlipCut adaptou o código para rodar nele, com controles no lugar de valores fixos quando o formato permite.

## Vídeos e músicas de exemplo

- **[Big Buck Bunny](https://peach.blender.org)**, © 2008 Blender Foundation, licença [CC BY 3.0](https://creativecommons.org/licenses/by/3.0/): `borboleta`, `coelho`, `floresta`, a imagem de `narracao` e a música `orquestra`.
- **[Sintel](https://durian.blender.org)**, © Blender Foundation, licença [CC BY 3.0](https://creativecommons.org/licenses/by/3.0/): `deserto`.
- **[FLEURS](https://huggingface.co/datasets/google/fleurs)**, do Google, licença [CC BY 4.0](https://creativecommons.org/licenses/by/4.0/): a voz de `narracao`.
- As outras músicas e todos os sons foram criados do zero por [scripts/build-sounds.mjs](../scripts/build-sounds.mjs).

Os trechos foram cortados, reduzidos e recomprimidos. Se publicar um vídeo com eles, mantenha o crédito.

Os textos completos das licenças estão em [LICENCAS.txt](LICENCAS.txt).

## Testes

Fora do instalador: a voz de `tests/fixtures/frase.webm` também vem do FLEURS. O som foi recomprimido e recebeu uma imagem lisa.
