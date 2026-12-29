# Segurança

## Relatar uma falha
Use **Security → Report a vulnerability** aqui no GitHub: o relato é privado. Por favor, não abra uma issue pública antes da correção.

Conte a versão, o sistema e os passos para repetir. Um projeto ou arquivo de exemplo ajuda muito.

## Versões com correção
A mais recente. O programa avisa quando há uma nova e atualiza sem apagar projetos.

## Como o FlipCut se protege
- Vídeos, projetos e modelos de fala e de imagem são processados no próprio computador.
- A janela do programa roda isolada, sem acesso ao sistema nem à internet. Só o programa principal busca músicas, sons, nuvem e atualizações, em endereços fixos.
- Projetos, legendas, LUTs, plugins e XML de fora são conferidos antes de abrir. Arquivos corrompidos de propósito fazem parte dos testes.
- Cada atualização tem o SHA-256 conferido ao baixar e de novo ao instalar.

## Limite conhecido
Os instaladores ainda não têm assinatura digital paga. Por isso o Windows e o macOS mostram um aviso na primeira abertura. Baixe só pela página de versões deste repositório.
