# Plugins de edição

Um plugin de edição é um arquivo de texto `.flipcutplugin`. Ele recebe uma cópia reduzida do projeto, muda o que quiser nela e devolve. O FlipCut confere cada mudança, mostra o plano e só aplica se você aprovar. Um **Desfazer** volta tudo.

## O que um plugin nunca consegue

- Usar a internet, abrir arquivos ou guardar dados.
- Ver as imagens ou ouvir o som do projeto.
- Trocar mídias, trilhas, tamanho do vídeo, cenas 3D ou o texto da publicação.
- Rodar por mais de 5 segundos ou usar mais de 128 MB.

O código roda num interpretador separado, o [QuickJS](https://bellard.org/quickjs/), dentro de um processo isolado. Lá não existem `fetch`, página, arquivos nem relógios de espera. Se o plugin mudar algo fora das permissões, tudo o que ele fez é recusado.

O FlipCut não confere quem é o autor. Leia as permissões antes de instalar.

## Permissões

| Nome | O que libera |
|---|---|
| `texts` | Ler e mudar textos e legendas |
| `timeline` | Mover, aparar, dividir e apagar clipes |
| `look` | Enquadramento, cor, efeitos e transições |
| `sound` | Volume e efeitos de som dos clipes |
| `markers` | Pôr e tirar marcadores |
| `names` | Ler os nomes das mídias e das trilhas |

Sem `texts` e `names`, esses campos chegam vazios ao plugin.

## Exemplo completo

```js
/*{
  "flipcut": 1, "id": "meu.zoom", "name": "Meu zoom", "version": "1.0.0", "author": "Eu",
  "description": "Aproxima todos os clipes da trilha principal.",
  "permissions": ["look"],
  "options": [{ "key": "zoom", "label": "Aproximar (%)", "type": "number", "default": 10, "min": 0, "max": 100 }]
}*/
function run(project, options) {
  const main = project.tracks.find(t => t.kind === 'main');
  for (const clip of main.clips) clip.sides[clip.active].scale *= 1 + options.zoom / 100;
  return project;
}
```

- **Opções:** `number` (com `min` e `max`), `text`, `check` e `choice` (com `choices`).
- **Clipe novo:** copie um clipe, dê outro `id` e ponha `copyOf` com o `id` do original.
- **Texto novo:** numa trilha `video`, ponha `{ id, start, sides: [{ text, duration }, null] }`. Pede `texts` e `timeline`.
- **Recado:** `note('texto')` aparece junto do plano.

Os três exemplos que vêm no programa estão em [src/tools](../src/tools).
