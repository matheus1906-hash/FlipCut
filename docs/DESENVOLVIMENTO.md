# Desenvolvimento

Voltar ao [README](../README.md).

## Como rodar

Requer Node.js 22 ou mais novo. Na primeira vez, são baixados cerca de 320 MB de modelos de fala, conferidos por código SHA-256.

```bash
npm install
npm run desktop
```

`npm run dev` abre a versão de navegador e `npm run dist` gera o instalador do sistema em uso, na pasta `release/`. O GitHub Actions gera os três instaladores a cada envio. Eles ainda não têm assinatura digital, então o Windows e o Mac mostram um aviso ao abrir.

## Publicar uma versão

1. Aumente o número em `package.json` e junte à `main`.
2. No GitHub: **Actions → Publicar versão → Run workflow**.

Os testes rodam nos três sistemas antes de publicar. Depois disso, a versão aparece em **Releases** e os programas instalados avisam da atualização.

## Organização do código

| Pasta | Conteúdo |
| --- | --- |
| `src/core` | Regras de edição, sem tela nem navegador |
| `src/engine` | Imagem, som, reprodução e exportação |
| `src/ui` | Interface |
| `src/i18n` | Traduções, uma linha por texto em `strings.txt` |
| `electron` | App de computador e política de segurança |
| `tests` | Testes das regras, de segurança e de uso real |

## Imagens do README

As fotos em `docs/imagens` são do programa de verdade. Para refazer, com o ffmpeg instalado:

```bash
npm run build && npm run shots
```

## Segurança

- Seus vídeos não saem da máquina, nem para fazer legendas. A tela não acessa a rede.
- O programa só fala com dois serviços: o GitHub, para procurar atualização, e o Free Music Archive, quando você ouve ou usa uma música. Nenhum dado seu é enviado.
- A tela roda isolada do sistema, sem acesso a arquivos além dos que você escolhe.
- Arquivos de projeto são conferidos campo a campo antes de abrir.
- Os testes cobrem essas regras, e o CI recusa dependências com falhas conhecidas.
