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
- Plugins de edição rodam num interpretador isolado, sem rede nem arquivos. O que devolvem é conferido campo por campo contra as permissões aceitas. Há testes com plugins que mentem, travam e tentam sair.
- Cada atualização tem o SHA-256 conferido ao baixar e de novo ao instalar.

- Cada versão sai com um relatório de falhas conhecidas, licenças e SHA-256. Uma falha média ou pior nas bibliotecas impede a publicação.
- Cada instalador tem um atestado de origem do GitHub, que prova que ele foi montado aqui, a partir deste código.

## Conferir um instalador
Compare o SHA-256 com o do `RELATORIO-DE-SEGURANCA.md` da versão. No Windows:

```powershell
Get-FileHash .\FlipCut-0.19.0-win-x64.exe
```

No Mac e no Linux:

```bash
shasum -a 256 FlipCut-*
```

Quem usa o GitHub CLI também confere a origem:

```bash
gh attestation verify FlipCut-0.19.0-win-x64.exe --repo matheus1906-hash/FlipCut
```

## Limite conhecido
Os instaladores ainda não têm assinatura digital paga. Por isso o Windows e o macOS mostram um aviso na primeira abertura: ele diz que o sistema não conhece o autor, não que achou algo ruim. Baixe só pela página de versões deste repositório.
