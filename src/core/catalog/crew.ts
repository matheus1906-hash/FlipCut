// A equipe de um filme grande e onde cada trabalho acontece no FlipCut. Fontes em docs/PESQUISA.md.
export interface Crew { id: string; phase: 'Antes de filmar' | 'Filmagem' | 'Efeitos visuais' | 'Finalização'; label: string; does: string; here: string; /** Onde abrir: área, tela do filme ou comando. */ go: string }
const c = (phase: Crew['phase'], id: string, label: string, does: string, here: string, go: string): Crew => ({ phase, id, label, does, here, go });

export const CREW: Crew[] = [
  c('Antes de filmar', 'direction', 'Direção e produção', 'Decide a história, o prazo e o que cada plano precisa.', 'Planos com enquadramento, duração e etapas; andamento do filme.', 'film:shots'),
  c('Antes de filmar', 'writing', 'Roteiro', 'Escreve cenas, ações e falas.', 'Roteiro que vira lista de planos e de personagens.', 'film:script'),
  c('Antes de filmar', 'storyboard', 'Storyboard', 'Desenha cada plano antes de gastar com filmagem.', 'Desenho direto no cartão do plano, ou uma imagem sua.', 'film:shots'),
  c('Antes de filmar', 'previs', 'Pré-visualização', 'Monta o filme com rascunhos para acertar o ritmo.', 'Um clique põe todos os planos na linha do tempo.', 'film:animatic'),
  c('Antes de filmar', 'design', 'Arte e figurino', 'Cria a aparência de lugares, objetos e roupas.', 'Imagens de referência presas a cada plano.', 'film:shots'),
  c('Filmagem', 'camera', 'Direção de fotografia', 'Escolhe câmera, lente e luz.', 'Arquivos de câmeras de cinema, LUTs e cópias leves para editar.', 'space:color'),
  c('Filmagem', 'mocap', 'Captura de movimento', 'Grava o corpo do ator para mover um personagem 3D.', 'Personagens animados em GLB e FBX, e captura BVH num boneco.', 'space:scene'),
  c('Filmagem', 'dailies', 'Assistência de câmera e dados', 'Copia, confere e organiza o material do dia.', 'Biblioteca do projeto, com reconexão de arquivos movidos.', 'space:edit'),
  c('Efeitos visuais', 'supervision', 'Supervisão de efeitos', 'Acompanha cada plano até a aprovação.', 'Quadro de planos por etapa, com exportação para planilha.', 'film:shots'),
  c('Efeitos visuais', 'matchmove', 'Rastreio de movimento', 'Descobre como a câmera andou para prender o 3D à imagem.', 'Texto e camadas presos a um ponto do vídeo; imagem sem tremor.', 'command:track'),
  c('Efeitos visuais', 'roto', 'Recorte e limpeza', 'Separa atores do fundo e apaga cabos.', 'Fundo verde, máscaras e sombras, clipe a clipe.', 'space:edit'),
  c('Efeitos visuais', 'modeling', 'Modelagem e textura', 'Constrói personagens, naves e cidades.', 'Formas, letras e cenários prontos; modelos GLB, FBX, OBJ, STL e PLY.', 'space:scene'),
  c('Efeitos visuais', 'animation', 'Animação', 'Dá movimento e emoção.', 'Movimentos prontos, animação do próprio modelo e quadros-chave.', 'space:scene'),
  c('Efeitos visuais', 'simulation', 'Simulação', 'Fogo, fumaça, explosões, chuva e destroços.', 'Elementos 3D que obedecem ao tempo e saem iguais na exportação.', 'space:scene'),
  c('Efeitos visuais', 'lighting', 'Luz e render', 'Ilumina o 3D para parecer real.', 'Estúdios de luz, reflexos, sombra e brilho na placa de vídeo.', 'space:scene'),
  c('Efeitos visuais', 'compositing', 'Composição', 'Junta tudo numa imagem só.', 'Camadas, mesclagem, fundo verde e centenas de efeitos.', 'space:edit'),
  c('Finalização', 'editing', 'Montagem', 'Escolhe o que fica e em que ritmo.', 'Linha do tempo, transições, agentes de corte e legendas.', 'space:edit'),
  c('Finalização', 'sound', 'Som e mixagem', 'Efeitos, ambientes, diálogos e mistura final.', 'Mesa de som, efeitos por trilha e banco de sons.', 'space:sound'),
  c('Finalização', 'music', 'Trilha musical', 'Compõe ou escolhe a música.', 'Acervo de músicas livres com crédito automático.', 'shelf:samples'),
  c('Finalização', 'color', 'Correção de cor', 'Iguala os planos e cria o visual do filme.', 'Rodas, curvas, nós, qualificadores e medidores.', 'space:color'),
  c('Finalização', 'delivery', 'Entrega', 'Prepara cópias para cinema, TV e internet.', 'Vídeo até 8K, legendas e lista de cortes para outros programas.', 'command:export'),
];
