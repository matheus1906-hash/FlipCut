# Lote pela linha de comando

O FlipCut instalado também prepara vídeos sem abrir a janela. Serve para outro programa seu, como o publicador local, pedir os arquivos prontos.

Ele **não usa a internet e não publica nada**. O resultado é uma pasta para uma pessoa conferir. O campo `aprovado` sai sempre `false`.

## Exemplo

Windows (PowerShell). O `Start-Process -Wait` espera terminar e traz o código de saída:

```powershell
$p = Start-Process "$env:LOCALAPPDATA\Programs\FlipCut\FlipCut.exe" -Wait -PassThru -ArgumentList '--lote="C:\Videos\hoje"','--modelo=bella','--saida="C:\Videos\prontos"'
$p.ExitCode
```

Mac:

```bash
/Applications/FlipCut.app/Contents/MacOS/FlipCut --lote="$HOME/Movies/hoje" --modelo=bella --saida="$HOME/Movies/prontos"
```

Linux (sem tela, use `xvfb-run` na frente):

```bash
flipcut --lote=/videos/hoje --modelo=bella --saida=/videos/prontos
```

No Windows, o programa não escreve no terminal. Use o relatório e o código de saída.

## Opções

| Opção | O que faz |
| --- | --- |
| `--lote=ENTRADA` | Um vídeo ou uma pasta. Subpastas não entram. |
| `--modelo=MODELO` | `bella`, `find`, `theory`, `trend`, `reply`, `live`, `poll`, ou um kit salvo em arquivo `.json`. |
| `--saida=PASTA` | Os arquivos vão para `PASTA/AAAA-MM-DD`. Nada é substituído: um nome repetido ganha número. |
| `--canais=LISTA` | `shorts,tiktok,reels`. Sem isto, os três. |
| `--legenda=IDIOMA` | `pt`, `en`, `es`... ou `nao`. Sem isto, `pt`. |
| `--precisao=MODO` | `precisa` (padrão) ou `rapida`. |
| `--enquadrar=QUEM` | `auto`, `face`, `person`, `animal`, `center` ou `whole` (imagem inteira com fundo desfocado). |
| `--quadros=N` | 30 (padrão) ou 60. |
| `--peso=MB` | Peso máximo de cada vídeo. |
| `--nomes=ARQUIVO` | Dicionário de nomes, um por linha, no mesmo formato do programa. |
| `--relatorio=ARQUIVO` | Onde gravar o relatório. Sem isto, `PASTA/relatorio.json`. |
| `--conferir` | Só confere os dados, sem gravar vídeo. |

## Dados de cada vídeo

Ponha um `.json` com o mesmo nome ao lado do vídeo: `caneca.mp4` e `caneca.json`. Todos os campos são opcionais.

```json
{
  "modelo": "find",
  "titulo": "A caneca que não esfria",
  "descricao": "...",
  "hashtags": ["achado", "caneca"],
  "comentario_fixado": "...",
  "descricao_da_imagem": "...",
  "comentarios_finais": { "a": "Compraria?", "b": "E você, usaria?" },
  "achado": { "numero": "7", "produto": "Caneca térmica", "preco": "R$ 39,90", "link": "https://...", "cupom": "" },
  "conferido": true,
  "feito_com_ia": false
}
```

`conferido` quer dizer que **uma pessoa** abriu o link e viu o preço. Sem isso, o achado não sai. O programa nunca marca sozinho.

## Relatório

```json
{
  "formato": "flipcut-lote",
  "versao": 1,
  "resumo": { "prontos": 1, "pendentes": 1, "falhas": 0 },
  "itens": [
    { "arquivo": "caneca.mp4", "estado": "pendente", "motivos": ["Confira preço e link e marque que conferiu."], "avisos": [], "canais": [] },
    { "arquivo": "bella.mp4", "estado": "pronto", "motivos": [], "avisos": [], "canais": [{ "canal": "YouTube Shorts", "video": "...mp4", "capa": "...jpg", "legenda": "...srt", "bytes": 1, "sha256": "..." }] }
  ],
  "aprovado": false,
  "codigo": 3
}
```

| Código | Significado |
| --- | --- |
| 0 | Tudo pronto para conferir. |
| 1 | Pelo menos um vídeo falhou, ou o lote parou. |
| 2 | Pedido errado ou entrada vazia. |
| 3 | Nada falhou, mas há vídeo esperando dados ou conferência. |

## Limites

- A música de um kit não entra no lote, porque ela fica guardada dentro do programa.
- São até 500 vídeos por vez.
- Sem placa de vídeo, gravar demora bastante: cerca de 10 segundos por segundo de vídeo num servidor de 4 núcleos.
