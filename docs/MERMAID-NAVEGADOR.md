# Mermaid no navegador

Decisão do dono (2026): os diagramas Mermaid são renderizados **no navegador**.
Não há Kroki, backend nem serviço externo no caminho novo. O legado renderizava
via `mermaidRenderService`/Kroki; esta é a lacuna de paridade fechada aqui.

## Representação no deck

Mermaid é uma **fonte de figura**, não um tipo de bloco novo. O bloco continua
`T` = `figura` e ganha o campo opcional:

```ndjson
{"i":"diagrama","T":"figura","d":{"tipo":"imagem","imagem":"","alt":"Diagrama Mermaid","legenda":"","mermaid":"flowchart TD\n  A --> B"}}
```

- `mermaid` é string, opcional, até 50.000 caracteres. O arquivo não grava SVG,
  PNG, DOM nem medidas — a renderização é sempre refeita a partir da fonte.
- Prioridade de exibição: `edicaoFigura` (edição raster) > `figuraModelo` >
  `tikz` > `mermaid`. Um bloco pode guardar mais de uma fonte; a primeira da
  lista vence. O estúdio de Mermaid limpa `tikz`/`figuraModelo` ao aplicar.
- O schema canônico é `src/lib/deck/esquema.ts` (`ESQUEMA_REGISTROS`); os
  `deck.schema.json` dos projetos são gerados a partir dele. `nuwell.py` não
  mantém lista de campos: `alterar`/`aplicar` fazem merge e a validação final é
  o schema do editor. Ver `vite/templates/SKILL.md` para o contrato do agente.
- Retrocompatível: decks antigos não têm a chave e continuam válidos; leitores
  antigos ignoram `mermaid` porque o `d` da figura aceita campos extras.

## Arquitetura

`src/lib/mermaid/` é puro TypeScript (sem Svelte) e só carrega `mermaid` por
`import('mermaid')` dentro do renderizador:

| Arquivo           | Papel                                                                                                 |
| ----------------- | ----------------------------------------------------------------------------------------------------- |
| `renderizador.ts` | fábrica `criarRenderizadorMermaid` + instância padrão; fila serial, timeout, cache, tema, erro tipado |
| `hash.ts`         | hash FNV-1a duplo de 32 bits (16 hex) e chave de cache `[versão, tema, hash]`                         |
| `cache.ts`        | LRU de SVG sanitizado (32 entradas por padrão)                                                        |
| `sanitizar.ts`    | allowlist pura de tags/atributos/CSS (roda em Node e no navegador) + configuração do DOMPurify        |
| `tema.ts`         | lê `data-theme` e os tokens CSS (`--panel`, `--ink`, `--line`, `--accent`)                            |

Fluxo de uma renderização:

1. normaliza a fonte (vazio/limite de 50 mil → `ErroMermaid`);
2. consulta a cache por hash + tema;
3. entra na **fila serial** (o Mermaid não é reentrante);
4. carrega `mermaid` sob demanda e chama `initialize` quando o tema muda;
5. `mermaid.render` com `securityLevel: 'strict'`, `startOnLoad: false`,
   `htmlLabels: false` (global; o do flowchart está depreciado na v12) e tema
   claro/escuro do app;
6. corre contra um timeout (12 s padrão);
7. sanitiza o SVG (allowlist pura → DOMPurify → allowlist pura);
8. guarda na cache e devolve `{ svg, tema, doCache }`.

O componente `src/lib/components/MermaidFigure.svelte` é o consumidor: mostra o
SVG sanitizado, o erro de sintaxe **no bloco** (sem derrubar o slide), tem fonte
editável, debounce de digitação, retry e escuta `nuwell:preparar-figuras` para a
exportação. `DeckSlide.svelte` carrega o componente por `SobDemanda` e só pede o
módulo quando existe um bloco com `mermaid`.

A fonte também é editável no estúdio de figura
(`src/lib/block-studio/figura/mermaid/FiguraMermaidEstudio.svelte`) e pode ser
colada em **Figura → Mermaid** no painel Estrutura (`prepararMermaidColado`).

## Segurança

O SVG nunca entra cru no DOM. Duas camadas independentes:

1. **Allowlist pura** (`sanitizarSvg`): remove, com a subárvore, `script`,
   `foreignObject`, `iframe`, `object`, `embed`, `image`, `img`, `form`, etc.;
   remove tags fora da lista; remove todo atributo `on*`; aceita `href`/
   `xlink:href` só como fragmento `#...`; sanitiza o CSS de `<style>` e do
   atributo `style` (sem `@import`, `expression()`, `behavior`, `-moz-binding`,
   `javascript:`/`vbscript:`, e `url()` só para `#...`); rejeita atributos com
   entidade numérica (`&#...`).
2. **DOMPurify** (só no navegador, já vem com o Mermaid): perfil SVG, proíbe as
   mesmas tags/atributos, sem `data-*`, `KEEP_CONTENT: false`. A allowlist pura
   roda de novo depois, para o caso de o DOMPurify não estar disponível.

Além disso, `securityLevel: 'strict'` do Mermaid desliga callbacks `click` e
trata rótulos como texto; `htmlLabels: false` evita HTML em `foreignObject`.
`%%{init: {"securityLevel":"loose"}}%%` não muda a configuração do renderizador:
o `initialize` é feito por nós e a saída continua passando pela sanitização.

O teste adversarial (`scripts/mermaid.test.mjs`) cobre `script`, `foreignObject`
com `<img onerror>`, `on*`, `href="javascript:"`, `href` com entidade numérica,
`xlink:href` externo, `@import` e `url(javascript:)`. O teste de navegador
(`scripts/mermaid-browser.test.mjs`) renderiza um diagrama hostil real — com
`click` para `javascript:` e HTML no rótulo — e outro com
`%%{init: {"securityLevel": "loose", "htmlLabels": true}}%%`; confere que o SVG
final não tem script, `foreignObject`, handler nem `href` perigoso.

## Limites e comportamento

- **Sem rede em produção para renderizar**: `mermaid` é um chunk próprio,
  carregado só quando o deck tem Mermaid.
- **Fonte**: 50.000 caracteres; **SVG**: o timeout evita travar a fila.
- **Tipos cobertos no teste de navegador**: flowchart, sequenceDiagram e
  classDiagram reais. Outros tipos (state, ER, gantt, pie, mindmap, timeline)
  usam o mesmo caminho e dependem do suporte do Mermaid 12. `foreignObject` é
  removido inteiro: se um tipo insistir em rótulos HTML, o desenho aparece sem
  esses rótulos (preferimos perder o rótulo a aceitar HTML ativo).
- **Erro**: falha de sintaxe vira `ErroMermaid` (`codigo: 'sintaxe'`) com linha e
  resumo do parser, exibido em `role="alert"` no bloco. Erro em um diagrama não
  impede os outros nem remove o slide.
- **Exportação/PDF/impressão**: `prepararFigurasParaExportacao` passou a aguardar
  `[data-mermaid-pendente]` e `.mermaid-figure[data-state]`, do mesmo jeito que
  o TikZ; `beforeprint` continua sendo melhor esforço.
- **Miniatura/apresentação**: como o desenho mora no `DeckSlide`, as três
  superfícies usam o mesmo SVG e a cache evita renderizar de novo.
- O DOMPurify é resolvido por `import('dompurify')`; se o ambiente não tiver DOM
  (testes puros), ele é ignorado e a allowlist pura continua valendo.

## Testes

```bash
npm test -- scripts/mermaid.test.mjs
npm test -- scripts/mermaid-browser.test.mjs   # use TEST_CONCURRENCY=1
```

- Puro: hash/cache, erro tipado, timeout, fila serial, `initialize` strict,
  sanitização adversária, `prepararMermaidColado`, importadores Markdown/
  Jupyter/Reveal/Beamer e round-trip do Markdown do editor.
- Navegador: flowchart/sequence/class reais, hostil, erro de sintaxe isolado,
  apresentação/miniatura, `prepararFigurasParaExportacao` e a prova de que a
  página sem Mermaid **não baixa** o módulo.
