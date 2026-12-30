# Novidades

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
