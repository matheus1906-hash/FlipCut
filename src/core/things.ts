// O que a rede YOLOX sabe reconhecer: as 80 classes do COCO, com o nome que a pessoa usaria para procurar.
export const THINGS = ['pessoa', 'bicicleta', 'carro', 'moto', 'avião', 'ônibus', 'trem', 'caminhão', 'barco', 'semáforo', 'hidrante', 'placa de pare', 'parquímetro', 'banco de praça', 'pássaro', 'gato', 'cachorro', 'cavalo', 'ovelha', 'vaca',
  'elefante', 'urso', 'zebra', 'girafa', 'mochila', 'guarda-chuva', 'bolsa', 'gravata', 'mala', 'frisbee', 'esquis', 'snowboard', 'bola', 'pipa', 'taco de beisebol', 'luva de beisebol', 'skate', 'prancha de surfe', 'raquete', 'garrafa',
  'taça', 'copo', 'garfo', 'faca', 'colher', 'tigela', 'banana', 'maçã', 'sanduíche', 'laranja', 'brócolis', 'cenoura', 'cachorro-quente', 'pizza', 'rosquinha', 'bolo', 'cadeira', 'sofá', 'planta em vaso', 'cama',
  'mesa', 'vaso sanitário', 'televisão', 'notebook', 'mouse', 'controle remoto', 'teclado', 'celular', 'micro-ondas', 'forno', 'torradeira', 'pia', 'geladeira', 'livro', 'relógio', 'vaso', 'tesoura', 'urso de pelúcia', 'secador de cabelo', 'escova de dentes'] as const;
/** Outros nomes comuns no Brasil. Só ajudam quem procura em português. */
export const ALSO: Partial<Record<(typeof THINGS)[number], string>> = { pessoa: 'gente homem mulher', cachorro: 'cão cadela pet', gato: 'gata pet', copo: 'caneca xícara', carro: 'automóvel', moto: 'motocicleta', televisão: 'tv tela', notebook: 'computador laptop', celular: 'telefone smartphone', bolsa: 'sacola', 'planta em vaso': 'flor' };

const SURE = 0.45, EACH = THINGS.length + 5;
/** Classes vistas com segurança na resposta da rede, sem repetir. */
export function readThings(out: Float32Array): number[] {
  const seen = new Set<number>();
  for (let i = 0; i + EACH <= out.length; i += EACH) {
    if (!(out[i + 4] >= SURE)) continue;
    let best = 0;
    for (let c = 1; c < THINGS.length; c++) if (out[i + 5 + c] > out[i + 5 + best]) best = c;
    if (out[i + 4] * out[i + 5 + best] >= SURE) seen.add(best);
  }
  return [...seen].sort((a, b) => a - b);
}
