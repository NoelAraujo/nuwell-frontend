# Segurança XSS — deck, importação e apresentação (5.1)

Teste adversarial de XSS no site público (frontend estático). O objetivo é provar
que um `.ndjson`, um arquivo importado (Markdown, Jupyter, Reveal, Beamer, PPTX,
ODP) ou um link compartilhado por um estranho **não executa JavaScript** no
navegador de quem abre o editor ou a apresentação. O efeito dos payloads é
sempre `window.__xss = (window.__xss || 0) + 1`; nunca `alert`.

## Como o teste funciona

`scripts/grupos/exportacao-casos-xss-adversarial.mjs` gera um projeto temporário
(`NUWELL_PROJECT_ROOT`), sobe o Vite, abre o editor e a apresentação no Chrome
headless e percorre todos os slides. Para cada slide ele verifica:

- `window.__xss === undefined`;
- nenhum `on*` inline, `<script>`/`<style>` ativo, `<iframe srcdoc>`,
  `<object>`, `<embed>`, `href`/`xlink:href` com `javascript:`, `data:` ou
  `vbscript:`, ou CSS com `url(javascript:)`, `expression()` ou `@import`;
- `page.on('dialog')` e `context.on('page')` vazios (nenhum diálogo/pop-up).

O deck cobre texto, título rich runs, lista, caixa, citação, tabela, código,
atividade/quiz, timeline, comparação, dispositivo, vazado, figura, legendas,
notas, categoria/rodapé/metadados, LaTeX e TikZ. Depois ele importa Markdown,
Jupyter e Reveal pelo `src/lib/importacao/clienteNavegador.ts`, grava o deck
resultante e repete editor + apresentação. Por fim exercita diretamente os
sanitizadores e componentes de borda (`sanitizarSvgTikz`,
`sanitizarEnunciadoHtml`, `sanitizarLatexEnunciado`, `controlesHtml`,
`renderizarRotulo`, MathJax/MathLive).

Reprodução (sempre pelo limitador):

```sh
node scripts/build-tikz-core.mjs   # artefato do motor TikZ próprio
TEST_CONCURRENCY=1 npm test -- scripts/grupos/exportacao.test.mjs
./scripts/teste-memoria-limitada.sh npm run check:ci
```

## Resultados

| Vetor | Componente | Antes | Correção | Depois |
|---|---|---|---|---|
| `<img onerror>`, `<svg onload>`, `<script>`, `<iframe srcdoc>`, `javascript:` em href, `data:` HTML, `<noscript>`, mXSS, CSS malicioso em campos de texto | `titulo` (rich runs), `texto`, `lista`, `caixa`, `citacao`, `tabela`, `codigo`, `atividade`, `timeline`, `comparacao`, `dispositivo`, `figura` (alt/legenda/fonte), categoria/rodapé/notas/metadados | Svelte interpola como texto (`{@render}`/`{text}`) e o NDJSON normaliza as marcas; sem execução | Nenhuma | Passa |
| Mesmos payloads em título rico / editor de título | `RenderTitulo` / `EditorTitulo` (`{@html}` do markup estático) | Texto sai por `esc(run.text)`; cores/highlight vêm do schema hexadecimal | Nenhuma | Passa (deck + sonda de `controlesHtml`; estúdio interativo não aberto) |
| `\href{javascript:…}`, `\href{data:…}`, `\url{javascript:…}`, `\includegraphics{javascript:…}` | `LatexMath` / `MathText` → `mathLive.ts` | O MathLive lançava `Invalid URL` ao converter; a exceção subia como erro de página no editor, miniatura e apresentação (falha de robustez/DoS), sem executar JS | `sanitizarComandosPerigosos` remove `\href`/`\url` não `http(s)` e `\includegraphics`; mantém `https://` e o conteúdo entre chaves | Passa; `\href{https://example.com}` continua renderizando o link |
| `\htmlData{href=javascript:…}`, `\htmlStyle{background:url(javascript:…)}`, `\htmlClass`/`\htmlId` com aspas, `\includegraphics` | `LatexMath` / `MathText` → MathLive | MathLive escapava aspas e prefixava `data-*`; `href` inseguro lançava; CSS com `url(javascript:)` ficava inerte no Chrome | Comandos de href executável e CSS remoto/expressão são removidos; atributos comuns continuam escapados pelo MathLive | Passa |
| `javascript:`/`data:text/html` em `href` do SVG, `<image onerror>`, `<foreignObject>`, `<style>@import`, `<set>/<animate>` mudando `href`, `on*` na raiz do SVG | `TikzFigure` e `FiguraTikzEstudio` (`{@html}` do SVG compilado) | O sanitizador removia `script`, `foreignObject`, `iframe`, `object`, `embed`, `on*` dos descendentes e `javascript:` em href; deixava `on*` na raiz, `<style>`, `<set>/<animate>`, `data:`/`file:`/`blob:` e CSS ativo | `sanitizarSvgTikz` remove os elementos ativos, aplica allowlist de URL (`http(s)`, `#`, `data:image/*` e caminho relativo de imagem) e rejeita CSS com `url(javascript:…)`, `expression`, `@import`, `behavior`; a raiz também é limpa | Passa; link `https://example.com` do SVG é preservado |
| Rótulos e `svg2d.markup` do TikZ próprio | `FiguraTikzPropria` | Geometria/cores validadas e `esc`; rótulos com KaTeX `trust:false`; sem execução | Nenhuma | Passa (bloco real renderizado no editor) |
| HTML do enunciado (`questionHtml`/`promptHtml`) | `EnunciadoAluno` (`{@html}`) | Allowlist de tags/atributos/URLs, remove `svg`, `math`, `script`, `iframe`, `on*`, `javascript:` e comandos LaTeX perigosos | Nenhuma | Passa (sanitizador exercitado no navegador) |
| Valores textuais dos controles do estúdio | `BlockStudioDialog` (`{@html htmlControles}`) | `esc()` em rótulo, chave, valor e texto de opção | Nenhuma | Passa (helpers `campoTexto`/`campoAreaTexto`/`nota` no navegador) |
| HTML/LaTeX hostil em Markdown, Jupyter e Reveal | `clienteNavegador.ts` → conversores | Conversores tratam HTML como texto/limpam tags; o deck resultante é renderizado como texto | Nenhuma | Passa (importação real + editor + apresentação) |
| `\href{javascript:…}` no MathJax do Vazado | `Vazado` (`{@html formula.innerSvg}`) | `SafeHandler` do MathJax remove `href`/`src`/`style` inseguros; `javascript:` não sobrevive | Nenhuma | Passa (conversor direto + deck) |

## Não coberto

- **TikZJax (motor TeX) de ponta a ponta**: no ambiente deste worktree o
  compilador TeX não produziu SVG nem para um bloco válido (`TikZ não
  compilou`), então o caminho `TikzFigure` com TeX não foi exercitado. O
  sanitizador foi exercitado diretamente com um SVG hostil, e o motor próprio
  (mesmo `{@html}`) renderizou no editor. O bloco TeX hostil continua no deck e
  não executa nada.
- **Estúdio de título interativo**: o `EditorTitulo` não foi aberto pela UI;
  seu `{@html}` é o `editor.html` estático e o texto dos runs passa por `esc`.
  O caminho de renderização do título no deck foi exercitado.
- **BlockStudioDialog aberto**: os helpers que montam `htmlControles` foram
  testados, mas o diálogo completo não foi aberto.
- **PPTX, ODP, Beamer e HTML de terceiros** não entraram na importação
  adversarial desta rodada (Markdown, Jupyter e Reveal entraram).
- **CSP/Trusted Types**: a defesa é sanitização/escape na entrada e no ponto de
  `{@html}`; não há CSP publicada nem Trusted Types. Uma CSP restritiva continua
  recomendada como camada extra no site estático.
- **CSS de exfiltração por URL externa**: o sanitizador bloqueia esquemas
  executáveis e `url(javascript:)`, mas não impede `url(https://…)` em CSS de
  figura (rastreamento, não execução de JS).
- **Vídeo/iframe de provedores externos**: o iframe fixo de YouTube/Vimeo/
  Dailymotion não faz parte deste teste.
