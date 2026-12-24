# FlipCut

FlipCut: editor de vídeo profissional que une a precisão dos grandes estúdios à rapidez dos apps modernos. 🎬

🚧 Em desenvolvimento. Roda em Windows, Mac e Linux, e também no navegador.

## Todo clipe tem dois lados

Aperte **F** para virar um clipe entre o **lado A** e o **lado B**. Cada lado guarda sua própria mídia, corte, cor, velocidade, som e animação. Compare dois takes ou dois tratamentos de cor no mesmo lugar, sem duplicar a linha do tempo.

## Seis áreas de trabalho

| Área | Para quê |
| --- | --- |
| **Editar** (Shift+1) | Montagem, com efeitos, transições, visuais, títulos, modelos e exemplos sempre à vista |
| **Cor** (Shift+2) | Rodas, tons, curvas, nós e instrumentos de medição |
| **Áudio** (Shift+3) | Mesa de som, equalizador, efeitos por clipe ou canal e medição de volume |
| **3D** (Shift+4) | Cenas prontas, objetos, luz, câmera e modelos importados |
| **Agentes** (Shift+5) | Você escreve o pedido, vê o plano e decide o que aplicar |
| **Filme** (Shift+6) | Roteiro, storyboard, lista de planos com etapas e as 21 funções de uma grande produção |

As divisórias entre os painéis podem ser arrastadas, e a largura de cada um fica guardada.

## Projetos

O programa abre nos seus projetos, salvos sozinhos enquanto você edita. Dali também dá para:

- **Compartilhar:** gera um arquivo com o projeto e as mídias, aberto para todos ou protegido por senha. Você envia por onde quiser.
- **Trazer uma edição pronta:** projeto do CapCut para computador, Final Cut Pro XML (Premiere, DaVinci Resolve, Vegas) ou um vídeo já exportado, que é separado em cenas, textos, fala e som. O programa diz o que veio igual, o que veio parecido e o que precisa ser refeito.
- **Trazer da nuvem:** abre a pasta que Google Drive, OneDrive, Dropbox, MEGA, iCloud, Box ou pCloud mantém no computador. O FlipCut nunca pede sua senha.

## O que já faz

- **Montagem:** trilha principal magnética com clipes conectados, trilhas ilimitadas, ripple, roll, slip, marcadores e som separado para cortes em J e L
- **Cor:** nós em sequência, cada um com rodas de sombras, médios e luzes, sete ajustes de tom, curvas de brilho, RGB e por matiz, seleção por cor, janelas e LUT `.cube`; 71 visuais prontos
- **Cor automática:** equilíbrio, igualar um clipe a um quadro de referência e comparação lado a lado com a imagem sem tratamento
- **Medição:** parada RGB, forma de onda, vetorscópio e histograma
- **Efeitos:** 298, ajustáveis e combináveis no mesmo clipe, com busca e prévia animada
- **Transições:** 685, inclusive 3D
- **3D:** 74 cenas prontas, texto com volume, formas, aparelhos com o seu vídeo na tela e modelos GLB, FBX, OBJ, STL, PLY e BVH, com as animações que trouxerem
- **Cinema:** fogo, fumaça, explosões, destroços, chuva, raios, escudos e portais, desenhados na hora e iguais na exportação
- **Modelos:** 2.290 projetos prontos, de 74 técnicas usadas nas redes em 40 assuntos, que aceitam as suas mídias ou as de exemplo
- **Banco de sons:** 813 sons sem necessidade de crédito, dentro do programa
- **Músicas:** 2.742 músicas livres para uso comercial, por estilo e duração; as que pedem crédito são marcadas, e o texto do crédito sai pronto
- **No corte:** um botão entre duas cenas abre transições, efeitos e sons
- **Plugins:** instala efeitos ISF (`.fs`) e transições gl-transitions (`.glsl`), os dois formatos abertos
- **Camadas:** 21 modos de mistura, recorte por forma, camada de ajuste, recorte de fundo por cor ou por brilho e fundo desfocado
- **Movimento:** keyframes de posição, tamanho, rotação, opacidade e volume
- **Rastreio:** prende um texto ou uma camada a um ponto do vídeo, tira o tremor da mão ou trava a câmera
- **Legenda automática:** transcreve a fala no próprio computador, descobre o idioma, acende cada palavra na hora em que ela é dita e pode traduzir para o inglês
- **Texto:** títulos animados e legendas palavra a palavra, com importação de SRT e VTT e exportação em SRT
- **Som:** mesa com canais, 73 efeitos e 135 predefinições, equalizador paramétrico, medição de volume em LUFS, remoção de silêncios, música que baixa durante a fala, volume nivelado entre clipes e fades
- **Idiomas:** português, inglês, espanhol, francês, alemão, japonês e chinês, com troca na hora

A origem de cada escolha está em [docs/PESQUISA.md](docs/PESQUISA.md).

## Agentes

Seis especialistas (montagem, efeitos, cor, som, legendas e revisão) leem o pedido em sete idiomas, medem o vídeo e propõem mudanças. Nada muda antes de você aceitar, e um desfazer volta tudo.

Eles rodam no próprio computador: um classificador pequeno, treinado em [scripts/train-assistant.mjs](scripts/train-assistant.mjs), entende o pedido, e regras de edição decidem o que fazer. Não são um modelo de conversa. Em 147 frases que não entraram no treino, o classificador acertou 81%.

## Câmeras profissionais

| Abre direto | Não abre |
| --- | --- |
| ProRes, DNxHD e DNxHR, CineForm, XAVC, XDCAM, AVC-Intra, em MXF e MOV | R3D (RED), BRAW (Blackmagic), ARRIRAW, X-OCN (Sony) e Cinema RAW Light (Canon) |

Os formatos da direita são fechados e só abrem com o programa do fabricante; o app explica como converter. Os da esquerda viram uma cópia de edição em H.264 de 8 bits, que também é usada na exportação. Há perfis de cor para ARRI, RED, Sony, Blackmagic, Canon, Panasonic e outros.

## Exportação

| | Opções |
| --- | --- |
| Tamanho | 144p, 240p, 360p, 480p, 720p, 1080p, 1440p, 4K e 8K |
| Quadros por segundo | 24, 25, 30, 50, 60, 90, 120, 144 e 240 |
| Vídeo | MP4 (H.264, H.265, AV1), MOV, WebM (VP9, VP8) e MKV |
| Só o som | MP3, M4A e WAV |

O app mostra o que o seu computador consegue gravar em cada combinação. H.265, 8K e taxas muito altas dependem da máquina. Na dúvida, use **MP4 · H.264**.

## Desempenho

O botão **Desempenho** define quanto do computador usar. Uma parte dos núcleos e pelo menos 2 GB de memória sempre ficam para o sistema.

- **Exportação paralela:** o vídeo é dividido em trechos feitos ao mesmo tempo, conforme os núcleos e a memória. Se a placa de vídeo recusar, o app refaz com um trecho por vez.
- **Visualização automática:** a nitidez baixa quando a máquina perde o fôlego e volta depois.
- **Cópias leves (proxies):** versões menores dos vídeos, só para editar. A exportação usa sempre os originais. São criadas sozinhas acima de 1080p ou quando você pedir.

## Legenda automática

O botão **Legendas automáticas** transcreve um clipe, todos os vídeos ou também as trilhas de áudio. O resultado vira uma trilha de legendas comum: dá para corrigir, mudar o estilo e exportar em SRT.

- **Precisa:** acerta mais e é a opção padrão.
- **Rápida:** leva menos da metade do tempo, com mais erros.

Sempre revise o texto. Nomes próprios, palavras estrangeiras e vozes baixas ou sobrepostas são os erros mais comuns.

## Atualizações

Ao abrir, o programa confere sem alarde se saiu versão nova. Se saiu, você baixa sem parar de editar e ele reinicia atualizado; projetos e preferências ficam onde estão. Só o endereço oficial do FlipCut é aceito, e cada arquivo é conferido por código SHA-256 antes de instalar. A checagem pode ser desligada na tela inicial.

Para publicar uma versão: **Actions → Publicar versão → Run workflow**, na `main`. Os testes rodam antes nos três sistemas.

## Como rodar

Requer Node.js 22 ou mais novo. Na primeira vez, são baixados cerca de 320 MB de modelos de fala, conferidos por código SHA-256.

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
| Shift+T | Camada de ajuste |
| C | Comparar com a imagem sem tratamento |
| Ctrl+Shift+C / V | Copiar / colar a cor |
| ← → | Um quadro (com Shift, dez) |
| Alt + arrastar a borda | Roll |
| Alt + arrastar o clipe | Slip |
| Ctrl + roda do mouse | Zoom |
| Shift+1 a 6 | Trocar de área |
| Ctrl+K | Buscar qualquer comando |

## Segurança

- Seus vídeos não saem da máquina, nem para fazer legendas. A tela não acessa a rede.
- O programa só fala com dois serviços: o GitHub, para procurar atualização, e o Free Music Archive, quando você ouve ou usa uma música. Nenhum dado seu é enviado.
- A tela roda isolada do sistema, sem acesso a arquivos além dos que você escolhe.
- Arquivos de projeto são conferidos campo a campo antes de abrir.
- Os testes cobrem essas regras, e o CI recusa dependências com falhas conhecidas.

## Organização do código

| Pasta | Conteúdo |
| --- | --- |
| `src/core` | Regras de edição, sem tela nem navegador |
| `src/engine` | Imagem, som, reprodução e exportação |
| `src/ui` | Interface |
| `src/i18n` | Traduções, uma linha por texto em `strings.txt` |
| `electron` | App de computador e política de segurança |
| `tests` | Testes das regras, de segurança e de uso real |

## Limitações atuais

- As mídias importadas são copiadas para dentro do app e ocupam espaço em disco.
- O arquivo `.flipcut` guarda só a edição. Para levar as mídias junto, use **Compartilhar**.
- Não há link de internet para um projeto: isso exigiria um servidor. O compartilhamento é por arquivo.
- Um vídeo já exportado é uma imagem só: efeitos e textos gravados nele são detectados e cobertos, não removidos por mágica.
- Do CapCut não vêm adesivos, vídeo ao contrário nem o recorte de pessoas dele. Projetos cifrados e do celular não abrem.
- As músicas precisam de internet para ouvir e trazer, e só funcionam no programa instalado. Licença livre não impede que um sistema automático, como o Content ID, marque um vídeo por engano; o crédito e o link da licença servem para contestar.
- Fogo, fumaça e destroços são animações calculadas, não simulação física. O rastreio é na imagem; não reconstrói a câmera em 3D.
- Exportar em uma taxa maior que a da gravação repete quadros do vídeo; só animações ficam mais fluidas.
- Plugins VST e OFX não funcionam: eles exigem acesso ao sistema, que o app bloqueia por segurança.
- Ainda não há recorte de pessoas nem rampas de velocidade.
- A legenda automática usa o processador, não a placa de vídeo. Vídeos longos demoram.
- As traduções não foram revisadas por falantes nativos.
- Mudar a velocidade também muda o tom do som.

Os projetos abertos usados estão em [docs/CREDITOS.md](docs/CREDITOS.md).
