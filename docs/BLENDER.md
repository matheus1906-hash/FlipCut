# O 3D do FlipCut comparado ao Blender

Voltar ao [README](../README.md).

Este relatório mede o 3D do FlipCut 0.10.0 contra o Blender 5.3.1: o que já existe, o que falta e o que vem primeiro.

**Resumo.** O FlipCut agora modela, anima, simula e ilumina dentro da linha do tempo, com os atalhos do Blender. Ele não substitui o Blender: o Blender tem 2.552 comandos, feitos em mais de trinta anos, e o FlipCut cobre a parte que um vídeo mais usa. Para escultura, personagens com esqueleto e imagem fotorrealista por traçado de raios, o Blender continua sendo a ferramenta certa. O caminho entre os dois é o arquivo GLB, nos dois sentidos.

## Como foi feito

O Blender 5.3.1 foi instalado como biblioteca e consultado por código, sem depender de memória nem de artigos. Dele saíram as listas completas de comandos, modificadores, restrições e nós.

As operações de malha do FlipCut são código próprio. Para saber se estão certas, as mesmas operações foram feitas nos dois programas e o número de pontos, arestas e faces, a área e o volume foram comparados. São 55 testes, que rodam a cada mudança. Nenhum código do Blender foi copiado.

## Como o Blender é construído

| Parte | O que faz | Tamanho no Blender 5.3.1 |
| --- | --- | --- |
| Objetos e malhas | Cada objeto aponta para dados; vários objetos podem dividir a mesma malha | 250 comandos de objeto, 171 de malha |
| Modificadores | Pilha que muda a forma sem estragar o original | 83 tipos, 26 deles só de desenho 2D |
| Restrições | Regras entre objetos: olhar, seguir, limitar | 29 tipos |
| Nós | Materiais, geometria e composição montados por ligações | 107 de material, 291 de geometria, 91 de composição |
| Desenho 2D no espaço | Grease Pencil | 124 comandos |
| Animação | Curvas, ações, camadas de animação | 68 de animação, 67 de curvas, 39 de camadas |
| Personagens | Ossos, pose e pesos | 49 de esqueleto, 51 de pose |
| Escultura e pintura | Pincéis sobre a malha | 39 de escultura, 55 de pintura |
| Desenho final | Eevee, em tempo real, e Cycles, por traçado de raios | 16 comandos de render |

O que torna o Blender forte não é a quantidade, e sim três ideias: **nada estraga o original**, **qualquer valor pode ser animado** e **o teclado faz tudo**. O FlipCut adota as três.

## O que o FlipCut tem

| Assunto | No FlipCut 0.10.0 | No Blender | Situação |
| --- | --- | --- | --- |
| Mover, girar, escalar | G, R, S; eixos X, Y, Z; medida digitada; encaixe; alça na tela | O mesmo | Igual no essencial |
| Escolha na malha | Pontos, arestas, faces, ligados, anel, crescer, inverter, retângulo | Também por semelhança, por laço e por atributo | Parcial |
| Edição de malha | Puxar, encolher para dentro, corte em anel, chanfro, dividir, tampar, juntar, soldar, alisar, copiar, virar | 171 comandos | Parcial |
| Edição suave | Alcance ajustável | Mais formatos de curva | Parcial |
| Modificadores | 32, em pilha, com ordem, ligar e desligar e keyframes | 83 | Parcial |
| Regras entre objetos | 11 | 29 | Parcial |
| Pai e filho | Com posição preservada e bloqueio de voltas sem fim | O mesmo | Igual no essencial |
| Caminhos | Curva editável que guia objetos e molda formas | Também Bézier e NURBS | Parcial |
| Materiais | Aspereza, metal, verniz, vidro, brilho, veludo, furta-cor e 17 texturas calculadas | Nós livres | Parcial |
| Luzes | Sol, ponto, foco e painel, com sombra macia | O mesmo, mais perfis de luminária | Quase igual |
| Câmera | Livre, com keyframes, foco, desfoque e alvo | O mesmo, mais tipos de lente | Quase igual |
| Desenho final | Tempo real, com até 64 amostras: borrão de movimento, foco, sombra macia e sombra nos cantos | Eevee e Cycles | Parcial |
| Ambiente | Cor, céu com sol e foto de 360° | O mesmo, mais volumes | Quase igual |
| Física | Corpos, pano, corpo macio, ímãs, vento e gravidade | Também fluidos e fogo simulados | Parcial |
| Pelos e grama | Modificador com quantidade, comprimento e queda | Penteado à mão | Parcial |
| Animação | Keyframes em posição, giro, escala, câmera e modificadores, com três ritmos | Editor de curvas completo | Parcial |
| Troca de arquivos | Abre GLB, FBX, OBJ, STL e PLY; salva GLB | Também USD e Alembic | Parcial |

## O que o FlipCut faz melhor para vídeo

- **A cena é um clipe.** Ela é cortada, colorida, sonorizada e misturada com a filmagem na mesma linha do tempo. No Blender, a cena precisa ser desenhada e levada a um editor.
- **O que se vê é o que sai.** A bancada, a prévia e a exportação usam o mesmo motor.
- **Começa pronto.** São 112 cenas para trocar o texto, a foto ou a cor, incluindo dominós, pano sobre o produto e letras que caem.
- **Física sem etapa de cálculo separada.** Mudou um valor, a simulação se refaz sozinha e dá sempre o mesmo resultado.
- **Quatro dimensões.** Hipercubo, garrafa de Klein e outras formas 4D são objetos comuns. O Blender não traz isso de fábrica.
- **Texto em português claro** e em outros seis idiomas, em vez de termos técnicos.

## O que falta

| Falta | Por que importa | Dificuldade |
| --- | --- | --- |
| Editor de curvas de animação no 3D | Ajustar o ritmo fino entre dois keyframes | Média |
| Faca, ponte entre anéis, rasgar, deslizar aresta | Modelagem livre mais rápida | Média |
| Chanfro só nas arestas escolhidas | Hoje o chanfro vale para a peça inteira | Média |
| Fotos como textura com recorte ajustável (UV) | Rótulos e embalagens | Média |
| Materiais por nós | Combinar texturas à vontade | Grande |
| Vários materiais na mesma peça | Peças complexas em um só objeto | Média |
| Esqueleto e pesos criados no FlipCut | Personagens. Hoje só tocam animações que já vêm no modelo | Grande |
| Escultura e pintura na malha | Formas orgânicas | Grande |
| Fluidos, fogo e fumaça simulados | Hoje são animações calculadas | Grande |
| Traçado de raios | Vidro e reflexos exatos. Hoje os reflexos vêm do ambiente, não dos outros objetos | Muito grande |
| Nós de geometria | Cenas geradas por regras próprias | Muito grande |
| Desenho 2D no espaço | Animação quadro a quadro | Grande |
| Coleções e instâncias | Cenas com centenas de objetos. O limite atual é 200 objetos | Média |
| USD e Alembic | Troca com estúdios de efeitos | Média |

## O que melhorar no que já existe

1. **Velocidade em cenas pesadas.** Pano com muitos pontos e 64 amostras por quadro demoram em máquinas sem placa de vídeo. A saída é simular fora da tela e guardar o resultado.
2. **GLB com texturas.** As texturas calculadas viram cor lisa no arquivo exportado.
3. **Modificador por modificador.** Repetir em linha ainda não segue uma curva por conta própria, e o corte entre objetos exige formas fechadas.
4. **Ajuda na tela.** Os atalhos ficam em uma lista; falta mostrar os da ação em curso.

## Ordem proposta

1. Curvas de animação no 3D, chanfro por aresta, faca e ponte
2. Fotos como textura com recorte e vários materiais por peça
3. Reflexos entre objetos e simulação fora da tela
4. Esqueleto com pesos automáticos
5. Materiais por nós
6. Escultura simples

A ordem segue o que mais aparece em vídeo, não o que é mais fácil.

## Atalhos iguais aos do Blender

| Tecla | Ação |
| --- | --- |
| G, R, S | Mover, girar, escalar; depois X, Y ou Z e a medida |
| Tab | Entrar e sair da edição da forma |
| 1, 2, 3 | Pontos, arestas, faces |
| E, I, Ctrl+R, Ctrl+B | Puxar, encolher, cortar em anel, chanfrar |
| F, M, X | Criar face, juntar, apagar |
| Shift+D | Copiar e mover |
| I, com o objeto escolhido | Gravar keyframe |
| Ctrl+P, Alt+P | Ligar ao pai e soltar |
| H, Alt+H | Esconder e mostrar |
| Num 1, 3, 7, 5, 0 | Frente, lado, cima, sem perspectiva, câmera |

Blender é marca da Blender Foundation, que não tem ligação com o FlipCut.
