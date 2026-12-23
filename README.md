# FlipCut

FlipCut: editor de vídeo profissional que une a precisão dos grandes estúdios à rapidez dos apps modernos. 🎬

🚧 Em desenvolvimento. Roda em Windows, Mac e Linux, e também no navegador.

## Todo clipe tem dois lados

Aperte **F** para virar um clipe entre o **lado A** e o **lado B**. Cada lado guarda sua própria mídia, corte, cor, velocidade, som e animação. Compare dois takes ou dois tratamentos de cor no mesmo lugar, sem duplicar a linha do tempo.

## O que já faz

- **Montagem:** trilha principal magnética com clipes conectados, trilhas ilimitadas, ripple, roll, slip, marcadores e som separado para cortes em J e L
- **Cor:** rodas de sombras, médios e luzes, sete ajustes de tom, vinheta, LUT `.cube` e scope RGB
- **Movimento:** keyframes de posição, tamanho, rotação, opacidade e volume; quatro transições
- **Composição:** chroma key, modos de mistura, desfoque e fundo desfocado
- **Texto:** títulos animados e legendas palavra a palavra, com importação de SRT e VTT e exportação em SRT
- **Som:** remoção de silêncios, melhoria de voz, fades e ondas na linha do tempo

A origem de cada escolha está em [docs/PESQUISA.md](docs/PESQUISA.md).

## Exportação

| | Opções |
| --- | --- |
| Tamanho | 144p, 240p, 360p, 480p, 720p, 1080p, 1440p, 4K e 8K |
| Quadros por segundo | 24, 25, 30, 50, 60, 90, 120, 144 e 240 |
| Vídeo | MP4 (H.264, H.265, AV1), MOV, WebM (VP9, VP8) e MKV |
| Só o som | MP3, M4A e WAV |

O app mostra o que o seu computador consegue gravar em cada combinação. H.265, 8K e taxas muito altas dependem da máquina. Na dúvida, use **MP4 · H.264**.

## Como rodar

Requer Node.js 22 ou mais novo.

```bash
npm install
npm run desktop
```

`npm run dev` abre a versão de navegador e `npm run dist` gera o instalador do sistema em uso, na pasta `release/`. O GitHub Actions gera os três instaladores a cada envio. Eles ainda não têm assinatura digital, então o Windows e o Mac mostram um aviso ao abrir.

## Atalhos

| Tecla | Ação |
| --- | --- |
| Espaço, J K L | Reproduzir; voltar, parar e avançar (repita J ou L para acelerar) |
| S / F | Cortar / virar o clipe |
| T / M | Título / marcador |
| ← → | Um quadro (com Shift, dez) |
| Alt + arrastar a borda | Roll |
| Alt + arrastar o clipe | Slip |
| Ctrl + roda do mouse | Zoom |
| Ctrl+K | Buscar qualquer comando |

## Segurança

- O app de computador não acessa a rede: seus vídeos não saem da máquina.
- A tela roda isolada do sistema, sem acesso a arquivos além dos que você escolhe.
- Arquivos de projeto são conferidos campo a campo antes de abrir.
- Os testes cobrem essas regras, e o CI recusa dependências com falhas conhecidas.

## Organização do código

| Pasta | Conteúdo |
| --- | --- |
| `src/core` | Regras de edição, sem tela nem navegador |
| `src/engine` | Imagem, som, reprodução e exportação |
| `src/ui` | Interface |
| `electron` | App de computador e política de segurança |
| `tests` | Testes das regras, de segurança e de uso real |

## Limitações atuais

- As mídias importadas são copiadas para dentro do app e ocupam espaço em disco.
- O arquivo `.flipcut` guarda a edição, não as mídias. Em outro computador, importe os mesmos arquivos para religar.
- Exportar em uma taxa maior que a da gravação repete quadros do vídeo; só animações ficam mais fluidas.
- Mudar a velocidade também muda o tom do som.
