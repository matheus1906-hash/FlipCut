# Novidades

## 0.21.1: fotos de 360° nítidas em 4K e licença livre

- **Fundo em foto de 360° nítido em 4K.** Antes a foto era sempre reduzida para 2048 pixels de largura e saía borrada na exportação grande. Agora ela acompanha o tamanho do vídeo, até o tamanho da própria foto. A prévia continua leve.
- **Licença GNU GPL 3.0 ou posterior.** Você pode usar, estudar, mudar e distribuir o FlipCut, desde que as versões distribuídas continuem livres.

Limite: em 4K, uma foto de 360° com 8192 pixels usa cerca de 130 MB de memória de vídeo a mais.

### Como testar

1. Numa cena 3D, escolha o fundo **Foto em volta (360°)** e uma foto grande.
2. Exporte em 4K e compare os detalhes do fundo com os de uma versão anterior.

## 0.21.0: resultados e plugins com permissão

- **Resultados dos vídeos,** em **Canal › Depois de publicar**. Digite os números ou traga o CSV do YouTube Studio e compare a versão A com a B por retenção, comentários e inscritos. Sem login, e os números ficam só no seu computador.
- **Sem adivinhação.** Com menos de 500 visualizações de um lado, ou quando a diferença pode ser acaso, o painel diz isso em vez de apontar um vencedor. Não há previsão.
- **Plugins de edição.** Um plugin agora pode mexer na linha do tempo, mas isolado: sem internet, sem arquivos e só com as permissões que você aceitar. Antes de mudar algo, ele mostra o plano. **Desfazer** volta tudo de uma vez.
- **Três plugins de exemplo:** marcar os cortes, zoom alternado e trocar uma palavra em todos os textos. Para criar o seu, veja [PLUGINS.md](PLUGINS.md).

Limites: a retenção é comparada pela média, porque o CSV não traz os dados de cada pessoa. Diferenças de menos de 5 pontos contam como pequenas. Dia, horário e assunto também mudam o resultado. O programa não confere quem é o autor de um plugin.

### Como testar

1. Em **Canal**, abra **Resultados dos vídeos** e clique em **Trazer CSV**.
2. Dê o mesmo nome de teste a dois vídeos, um como A e outro como B.
3. Em **Plugins**, instale **Zoom alternado**, clique em **Usar** e depois em **Ver o plano**.
4. Clique em **Aplicar** e desfaça com **Ctrl+Z**.

## 0.20.0: história, continuidade e busca

- **História por cenas,** em **Filme › História**. Escreva o gancho, o objetivo, a fala e a virada de cada cena. Cada parte vira um plano do storyboard, e daí tudo vai para a linha do tempo. O programa aponta o que falta, sem dar nota.
- **Conferir continuidade.** Mostra lado a lado os cortes em que a luz, a cor da roupa ou quem aparece muda de repente. Uma simples troca de cenário fica separada. Se foi escolha sua, marque **É de propósito**.
- **Buscar no projeto,** com **Ctrl+F**. Ache por fala, texto na imagem, objeto ("cachorro", "carro") ou cena ("cena escura"). Vá direto ao ponto na edição ou ponha o trecho na linha do tempo.

Limites: a análise roda no seu computador e erra às vezes. Em 32 fotos reais, achou todos os carros e motos e 3 de 4 cachorros, e confundiu um gato com cachorro. Reconhece 80 tipos de objeto; nomes de pessoas e de produtos, não. A troca de roupa foi testada só com imagens desenhadas. Sem placa de vídeo, um minuto de vídeo leva uns 7 segundos para objetos e até 40 para textos.

### Como testar

1. Em **Filme › História**, crie uma cena, preencha as partes e clique em **Criar o storyboard da história**.
2. Com dois ou mais clipes na trilha principal, procure **Conferir continuidade** em **Buscar comando**.
3. Aperte **Ctrl+F**, clique em **Analisar mídias** e digite o que procura.

## 0.19.0: projetos leves e seguros

- **Versões anteriores.** O programa guarda uma cópia da edição a cada 10 minutos de trabalho. Volte a qualquer uma pelo menu do projeto ou em **Buscar comando › Versões anteriores**. O estado de agora também fica guardado, então dá para mudar de ideia.
- **Recuperação após queda.** Se o programa ou o computador parar no meio, a tela inicial avisa e mostra de que horas é a edição recuperada.
- **Projeto antigo atualizado com cópia.** Quando um projeto de outra versão do FlipCut precisa ser adaptado, o original fica guardado antes.
- **Espaço e segurança,** na tela inicial: quanto cada projeto ocupa e o que dá para apagar sem perder nada.
- **Usar os arquivos onde estão, sem copiar.** Opcional, para as próximas mídias. O projeto guarda só o caminho.
- **Mídia que mudou de lugar.** Escolha uma pasta e o programa procura todas de uma vez, inclusive nas subpastas e com outro nome.
- **Cópia de segurança** de todos os projetos para um disco externo ou para a pasta da sua nuvem.
- **O que mudou** aparece no aviso de versão nova, antes de baixar.
- **Relatório de segurança** em cada versão publicada: falhas conhecidas, licenças das bibliotecas e o SHA-256 de cada instalador.
- **Corrigido:** depois de digitar num campo, clicar na linha do tempo não soltava o teclado, e Delete não apagava o clipe.

Limites: uma versão guarda a edição, e não outra cópia dos vídeos. O arquivo renomeado só é reconhecido se tiver mais de 100 kB e se nenhum outro da pasta tiver o mesmo tamanho. Os instaladores continuam sem assinatura paga.

### Como testar

1. Abra um projeto, mude algo, e em **Buscar comando** digite **Versões anteriores**.
2. Na tela inicial, clique em **Espaço e segurança** e confira o tamanho de cada projeto.
3. Marque **Usar os arquivos onde estão**, importe um vídeo, feche o programa, mova o vídeo de pasta e abra o projeto. Clique em **Procurar mídias numa pasta**.
4. Em **Cópia de segurança**, copie tudo para um pen drive e abra um dos arquivos em **Abrir arquivo**.

## 0.18.0: vários vídeos de uma vez

Fica em **Preparar vários vídeos**, na tela inicial, ou em **Canal › Entrada e lote**.

- **Lote.** Escolha uma pasta e o programa monta cada vídeo: em pé, enquadrado, com legenda, textos do kit e nome padronizado. Depois ele mostra cada um e espera a sua aprovação. Só o aprovado é exportado.
- **Dados ao lado do vídeo.** Um arquivo `.json` com o mesmo nome preenche título, produto, preço e link. O preço continua preso até alguém conferir.
- **Pasta vigiada.** Aponte a pasta do celular, da Ponte ou do OBS. Vídeo novo entra na lista com um aviso, e nada acontece sem você mandar.
- **Etiquetas** Episódio, Achado, Trend e Live, que já escolhem o kit. Dá para assistir na própria lista e guardar na biblioteca.
- **Cortes de live.** Abra uma gravação longa, marque os melhores momentos ou deixe o programa procurar pistas: onde o som sobe, onde há pergunta, onde a fala não para. Cada pista diz o motivo, e não há nota de "viral".
- **Kit Corte de live,** com o selo "Gravado" na imagem, para ninguém achar que é ao vivo.
- **Aviso de IA na imagem,** ligado por você em Canal.
- **Linha de comando** para o seu publicador local, com relatório e código de saída. Veja [LINHA-DE-COMANDO.md](LINHA-DE-COMANDO.md).

Limites: as pistas da live são medidas no som e na fala, e não preveem audiência. A pasta só é vigiada com o FlipCut aberto. A música de um kit não entra no lote.

### Como testar

1. Na tela inicial, clique em **Preparar vários vídeos** e em **Escolher uma pasta**.
2. Confira os títulos e clique em **Montar os escolhidos**.
3. Clique em **Abrir e corrigir** se quiser mudar algo, marque **Aprovado** e clique em **Exportar os aprovados**.
4. Para uma live, clique em **Achar momentos numa gravação longa**, depois em **Procurar momentos** e **Pôr os marcados na lista**.

## 0.17.0: som pronto para celular

Fica na nova prateleira **Voz**.

- **Deixar pronto para celular.** Um clique trata as falas, abaixa a música durante elas e leva o volume a −14 LUFS, com limitador em −1 dB. Um desfazer volta tudo.
- **Conferir o som.** Mede a mistura e avisa se ela estoura, está baixa ou alta demais, sai de um lado só ou começa em silêncio. Cada aviso leva ao ponto ou traz o botão que corrige.
- **Voz tratada:** locutora, gravação na rua e quarto com eco, com força ajustável. O botão "Ouvindo" alterna entre original e tratado. Nenhum tratamento clona ou troca a voz de ninguém.
- **Silêncios:** escolha o limiar, a duração mínima e o respiro, e veja quantos serão cortados antes de cortar.
- **Ritmo:** marca as batidas da música, corta o clipe em cima delas e espelha o movimento.
- **Vídeo de referência:** abre um vídeo ao lado, no mesmo tempo da sua edição, só para estudo. Ele não entra no projeto.
- **Manter o tom da voz** ao acelerar ou desacelerar um clipe.
- **Separar voz e música,** no seu computador e sem baixar nada. O som original fica guardado no clipe.
- **Corrigido:** gravação muito baixa não chegava ao volume pedido, porque o volume geral para em 12 dB. Acertar o volume duas vezes podia tirar o limitador. Um arquivo solto na janela enquanto o programa abria se perdia.
- **Corrigido: a exportação podia parar para sempre** no meio do vídeo, em computadores lentos, quando o ritmo caía perto do fim. Preparar a publicação sem abrir antes a tela de exportar falhava no Linux por falta do gravador de som.

Limites: a separação é uma estimativa por cálculo, sem inteligência artificial. Funciona melhor com música que se repete e voz no centro; sobra um pouco de cada uma na outra. Vai até 10 minutos por vez. A batida é estimada pelo volume e erra em música calma. O pico é medido por amostra.

### Como testar

1. Ponha um vídeo com fala e uma música em uma trilha de áudio.
2. Abra **Voz** e clique em **Deixar pronto para celular**.
3. Toque o vídeo e alterne **Ouvindo: tratado** e **Ouvindo: original**.
4. Em **Ritmo**, clique em **Marcar batidas**, escolha um clipe e clique em **Cortar nas batidas**.

## 0.16.0

**Kits do canal, achado protegido e pasta do dia pronta.** Fica na nova prateleira "Canal".

- **Kits prontos e seus:** Operação Bella, achado de produto, teoria, trend, resposta a comentário e enquete A ou B. Um clique põe o formato em pé, os textos, o estilo da legenda, a tela final e a lista de conferência. Você pode guardar o seu projeto como kit, salvar em arquivo e trazer de volta.
- **Campos que viram texto:** número, produto, preço, link, cupom, título e telas A/B. Muda o campo, muda o texto na imagem. O que você escreveu à mão não é tocado.
- **Preço nunca é inventado:** um achado sem preço, sem link, sem aviso de publicidade ou sem a sua conferência não exporta. Mudar o preço desmarca a conferência.
- **Personagens guardados:** biblioteca com etiquetas e busca, só neste computador, em todos os projetos. Música só entra num kit se você anotou a licença.
- **Folha de contato:** o vídeo inteiro em quadros, ao lado da lista. Quem aprova é você.
- **Preparar publicação:** uma pasta com a data de hoje e, para cada canal, vídeo, capa, legenda, textos, dados em JSON e um relatório com SHA-256. O FlipCut não publica nada.
- **Repetidos:** avisa se o mesmo corte ou o mesmo título já foi preparado para aquele canal, e se um arquivo importado já está no projeto.
- **Peso máximo:** escolha 16, 25, 50, 100 ou 287 MB e veja a perda estimada antes.
- **Corrigido:** a prateleira Shorts não rolava em telas baixas.

Limites: a folha mostra um quadro por segundo, até 60, e o programa não julga as imagens. A perda por peso é estimada. Um kit trazido de arquivo vem sem música.

### Como testar

1. Abra **Canal**, escolha **Achado de produto** e preencha número, produto, preço e link.
2. Marque a conferência e clique em **Folha de contato**.
3. Clique em **Preparar publicação** e escolha uma pasta.

## 0.15.0: curvas de animação e modelagem fina no 3D

- **Gráfico de curvas.** Na bancada 3D, o botão Curvas mostra tudo que está animado no objeto, nos modificadores ou na câmera. Arraste os pontos para mudar o tempo e o valor, e as alças para mudar o ritmo.
- **Seis ritmos novos:** começa devagar, termina devagar, passa e volta, quica no fim, elástico e curva à mão.
- **Faca (K).** Um clique no começo do traço e outro no fim. Corta só o que está à vista ou, com Z, atravessa a peça.
- **Ponte (Shift+E).** Liga dois contornos, ou troca duas faces por um túnel.
- **Chanfro só no que você escolheu (Ctrl+B),** com largura ajustável. Sem escolha, continua valendo para a peça inteira.
- **Corrigido:** desfazer uma operação na forma podia deixar escolhidas faces que não existiam mais.

Limites: a faca sempre divide a face inteira, então o corte não termina no meio dela. O chanfro é reto, com um só degrau.

As medidas do chanfro, da faca e da ponte são conferidas nos testes com as do Blender 5.3.1.

### Como testar

1. Na área **3D**, escolha uma cena e clique em **Abrir a bancada 3D**.
2. Grave um ponto com **I**, mude o tempo, mova o objeto com **G** e abra **Curvas**.
3. Clique no nome de uma propriedade para ver só ela. Escolha um ponto e troque o **Ritmo** para **Curva à mão**.
4. Com um objeto escolhido, aperte **Tab**, depois **3** para faces e **Ctrl+B** para chanfrar. Teste a faca com **K**.

## 0.14.0: aberturas e conferência antes de publicar

- **Duas aberturas no mesmo projeto.** Crie a B, mude o clipe e o título e veja as duas lado a lado, tocando juntas ou paradas em 0, 1, 3 e 5 segundos.
- **Avisos medidos do primeiro quadro:** escuro, claro demais, com pouco detalhe, sem rosto, pessoa ou bicho, com texto demais. Avisa também de texto rápido demais para ler, imagem parada e primeiro segundo sem som.
- **Exportar as duas** em arquivos separados, já com o nome de cada uma.
- **Antes de publicar:** uma lista por projeto, que você muda como quiser e pode reaproveitar. A janela de exportar lembra o que falta.

São medidas da imagem e do som. O programa não inventa nota nem promete audiência.

### Medidas

Num servidor de 4 núcleos sem placa de vídeo, ver e medir duas aberturas de 5 segundos em Full HD leva menos de 10 segundos.

### Como testar

1. Num projeto em pé, abra **Shorts** e clique em **Conferir e comparar aberturas**.
2. Clique em **Criar abertura B**, troque a mídia do primeiro clipe e o título.
3. Compare de novo, escolha uma, ou clique em **Exportar as duas**.
4. Em **Antes de publicar**, marque, edite e acrescente itens.

## 0.13.0: modo Shorts

- **Montar o Short.** Um botão muda para 9:16, enquadra os vídeos, põe título e tela final e liga a moldura do aplicativo. Um só Desfazer volta tudo.
- **Enquadramento que segue quem aparece.** Rosto, pessoa ou bicho, com movimento calmo, e salto certo nas trocas de cena. Tudo é visto dentro do computador. O caminho vira pontos no clipe, para acertar à mão.
- **Imagem inteira com fundo desfocado**, para quando não dá para cortar.
- **Tela final em duas versões**, A e B, trocadas com um clique.
- **Capa.** O programa sugere os quadros mais nítidos e com gente, você põe um texto e salva a imagem.
- **Repetição sem corte.** O começo é emendado no fim, na imagem e no som. Dá para ver a emenda repetindo.
- **Conferir.** Avisa de faixas vazias, texto coberto pelos botões, duração acima do limite, perda de nitidez, título de exemplo e falta de legenda.

Limites: a cabeça dos bichos é estimada, porque o detector só acha o corpo; confira e ajuste quando precisar. Se houver várias pessoas, ele segue uma só. As medidas de TikTok e Reels são aproximadas.

### Medidas

Num servidor de 4 núcleos sem placa de vídeo, enquadrar 10 segundos de vídeo Full HD leva 7,5 segundos.

### Como testar

1. Na tela inicial, clique em **Montar um Short** e traga um vídeo deitado.
2. Coloque o vídeo na linha do tempo e clique em **Montar o Short**.
3. Escreva o título, confira os avisos e troque a tela final entre A e B.
4. Clique em **Emendar fim e começo** e depois em **Ver a emenda, repetindo**.
5. Em **Escolher a capa**, escolha um quadro, escreva um texto e salve.

## 0.12.0: exportar sem esperar parado

- **Destinos prontos.** Um clique para YouTube Shorts, TikTok, Instagram Reels, YouTube 4K, prévia rápida, WhatsApp ou arquivo mestre. Cada um mostra tamanho, quadros, formato, taxa e peso do arquivo.
- **Fila.** Junte várias versões, continue editando e veja saírem uma por vez. Dá para pausar, continuar, cancelar e mudar a ordem. O erro de uma não para as outras.
- **Medir com 5 segundos.** O programa grava um trecho do seu vídeo na memória e diz o tempo e o peso reais. Se demorar mais que o dobro do vídeo, mostra qual etapa segurou e o que fazer.
- **Conferência.** O arquivo pronto é aberto de novo para checar duração, imagem, quadros, som, volume e se a legenda está mesmo na imagem. O SHA-256 é opcional.
- **Placa de vídeo sem mistério.** A janela diz o que a sua placa grava e, se ela não gravar, o porquê.

O que ainda não faz: a fila não continua depois de fechar o programa, e a previsão de tempo só aparece depois da primeira medida no seu computador.

### Medidas

Short de 1080 × 1920 a 30 quadros, H.264 a 12 Mbps, com legenda, num servidor de 4 núcleos **sem placa de vídeo**: 2,5 segundos de gravação para cada segundo de vídeo. Cerca de 60% do tempo foi comprimindo o vídeo, justamente o que uma placa de vídeo assume. Num notebook com placa, use **Medir com 5 segundos** para saber o seu número.

### Como testar

1. Abra um projeto em 9:16 e clique em **Exportar**.
2. Escolha **YouTube Shorts** e clique em **Medir com 5 segundos**.
3. Clique em **Pôr na fila**, escolha a pasta, depois **TikTok** e **Pôr na fila** outra vez.
4. Feche a janela, continue editando e abra **Fila**, no alto da tela, para pausar, reordenar ou ver a conferência.

## 0.11.0: legendas que respeitam os nomes

- **Português sem surpresa.** A fala é transcrita no idioma do programa, e cada projeto lembra a sua escolha. "Descobrir sozinho" virou opção: avisa quando há risco de errar e mostra o idioma achado antes de criar.
- **Dicionário de nomes.** Um para o projeto e outro para todos. Escreva "Victor Krauss" uma vez e veja cada correção, antes e depois, antes de aceitar. Dá para importar e exportar a lista.
- **Revisão ao lado do vídeo.** Lista que acompanha a reprodução, buscar e trocar, nomes suspeitos marcados, Enter e Alt com setas para andar.
- **Estilos para vídeo em pé.** Palavra em destaque, caixa escura e alto contraste, sempre fora da área que os botões cobrem.
- **Desvio de rostos e bichos.** A legenda escolhe uma altura que não cobre quem aparece.
- **Molduras** do YouTube Shorts, TikTok e Reels na prévia. Não saem no vídeo.
- **SRT, VTT e ASS**, com a legenda gravada na imagem, em arquivo ou nos dois.

Projetos antigos abrem como antes. Nada sai do computador.

### Como testar

1. Traga um vídeo com fala e abra **Legendas › Dicionário**. Escreva um nome por linha.
2. Clique em **Criar legendas**. O idioma já vem em português.
3. Confira a lista de antes e depois e aceite.
4. Mude o formato para 9:16 e escolha uma moldura ao lado do formato.
5. Em **Exportar**, escolha se a legenda vai na imagem, em arquivo ou nos dois.
