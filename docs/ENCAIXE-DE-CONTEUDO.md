# Encaixe do conteúdo no bloco

Regra de produto (definida pelo mantenedor em 2026-11-29): **quando o conteúdo é grande demais
para o bloco que o contém, ele satura**, isto é, encolhe até o máximo que consegue para caber.

Isso depende da opção global **"altura acompanha o conteúdo"** (`contentScale.alturaAcompanha`,
em Configurações):

| Opção | O que acontece com texto longo |
|---|---|
| **Desligada** (altura fixa) | o bloco satura: o texto encolhe (CSS `zoom` aplicado por `limitarConteudo`) até caber no slide |
| **Ligada** (padrão atual) | o slide cresce ou rola; o texto mantém o tamanho |

**Blocos de posição livre** (`pos`) são exceção: ficam fora da grade, então crescer não empurra ninguém, só cobre o
vizinho. Por padrão a caixa desenhada nunca muda, com a rolagem ligada ou desligada, e o texto satura dentro dela.

**Blocos com altura própria** (fundo dinâmico, relógio, vídeo, vazado, linha do tempo, cena e objeto 3D, grafos) também
saturam, em qualquer regime de altura. O texto usa `limitarConteudo` dentro do componente, a geometria do próprio
bloco (vazado, linha do tempo) ou um teto em `cqmin`/`cqh` (cenas 3D, dispositivo, grafos).

A opção global **"Texto pode passar do tamanho do bloco"** (`contentScale.conteudoPodePassar`, gravada em
`cfg.conteudoPodePassar`, desligada por padrão) devolve o crescimento, menos onde o teto é em `cqmin`/`cqh`.
Provas: `scripts/grupos/palco-casos-livres-zoom.mjs` (roda em `scripts/grupos/palco.test.mjs`) e `scripts/blocos-texto-satura-browser.test.mjs`.

Implementação: `src/lib/actions/limitarConteudo.ts` e `src/lib/actions/encaixe/`.
Prova: `scripts/tipografia-browser.test.mjs` verifica as duas metades da regra (sem encolher com a
opção ligada; encolhe e cabe no slide com a opção desligada).
