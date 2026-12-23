# FlipCut
FlipCut: editor de vídeo profissional que une a precisão dos grandes estúdios à rapidez dos apps modernos. 🎬


🚧 Em desenvolvimento: primeira versão utilizável, roda no navegador.

## O diferencial: todo clipe tem dois lados

Selecione um clipe e aperte **F** para virar entre o **lado A** e o **lado B**. Cada lado guarda sua própria mídia, corte, cor, velocidade e enquadramento. Dá para comparar dois takes ou dois tratamentos de cor no mesmo lugar, sem duplicar a linha do tempo.

## O que já funciona

- Vídeo, foto e áudio, com os arquivos guardados só no seu navegador
- Trilha principal magnética, mais uma de sobreposição e uma de áudio
- Cortar, aparar, mover, velocidade, títulos, desfazer e refazer
- Cor em WebGL: exposição, contraste, sombras, realces, temperatura, matiz e saturação
- Formatos 16:9, 9:16 e 1:1 em 24, 30 ou 60 fps
- Exportação quadro a quadro em MP4, ou WebM quando o navegador não grava H.264 e AAC
- Salvamento automático

## Como rodar

Requer Node.js 22 ou mais novo. Use o Chrome ou o Edge.

```bash
npm install
npm run dev
```

`npm test` roda os testes e `npm run build` gera a versão final em `dist/`.

## Atalhos

| Tecla | Ação |
| --- | --- |
| Espaço | Reproduzir ou pausar |
| S | Cortar no cursor |
| F | Virar o clipe |
| Delete | Apagar o clipe |
| ← → | Um quadro (com Shift, dez) |
| Home / End | Início / fim |
| Ctrl+Z / Ctrl+Shift+Z | Desfazer / refazer |

## Limitações atuais

- A exportação é montada na memória, então vídeos longos exigem bastante RAM.
- Mudar a velocidade também muda o tom do som.
- Há um projeto por navegador; "Novo" apaga o atual.
