# Procedência e licenças (item 3.1)

Revisão local feita em 2026-11-29 sobre a revisão `dfe0c41` do `nuwell-frontend`;
as pendências 2, 13, 14, 16, 18 e 20 foram fechadas na revisão `ec355ab`, com
rede para conferir o upstream do `tikz-editor` e as versões dos decodificadores.
Este documento **não escolhe a licença do projeto** e **não é parecer jurídico**.
Ele registra o que foi lido nos arquivos do próprio repositório e nos pacotes já
instalados em `node_modules/`, com as lacunas marcadas como **não verificado**.

## Método e limites

- Não foram executados `npm install`, `npm ci`, testes ou build de publicação.
- Os hashes de `provenance.json` foram conferidos com `sha256sum -c`; nenhum
  arquivo de origem foi alterado para a conferência.
- Para o motor de equações, a composição do bundle foi conferida com uma
  compilação do mesmo `entry.js` **em memória** (`write: false`), sem gravar
  arquivo; o resultado é usado apenas para identificar os pacotes incluídos.
- As licenças dos pacotes npm foram lidas de `node_modules/<pacote>/package.json`
  e dos arquivos de licença existentes no pacote. O `node_modules` é o link
  simbólico já existente no workspace.
- Não existe `dist/` versionado nem presente no workspace; portanto **não foi
  verificado** se os arquivos de licença chegam ao artefato publicado.
- O commit e os `upstream_sha256` do `tikz-editor` foram conferidos em
  2026-11-29 com um clone raso de `DominikPeters/tikz-editor` no commit fixado
  (item 20); o resultado está na seção 2.
- “Origem não comprovada” significa que nenhum arquivo do repositório declara a
  origem de forma verificável; não significa que a origem seja necessariamente
  desconhecida fora do repositório.

## Resumo executivo

- `vendor/equation-engine/origem/`: **98/98** hashes conferem; o manifesto declara
  autor (`Equipe Nuwell`), licença `GPL-3.0-or-later` e
  origem detalhada (legado do mesmo autor); não há commit/tag do legado.
- `vendor/tikz-editor/origem/`: **163/163** hashes conferem; os 3 arquivos
  alterados têm `sha256` local e `upstream_sha256` registrados; os 3
  `upstream_sha256` **conferem** com o commit fixado (verificação com rede em
  2026-11-29); o `stub` local está declarado em `local_files`. Licença MIT presente.
- Itens com copyleft: **TikZJax GPL-3.0-or-later**, **30 arquivos TeX GPL-3.0-or-later**
  dentro de `public/vendor/tikzjax/tex_files`, **unkernel GPL-2.0-only** e
  **remoção de fundo AGPL-3.0**.
- Itens permissivos relevantes: `tikz-editor` (MIT), decodificadores Draco/Basis
  (Apache-2.0), three.js (MIT) e o conjunto MathJax/MathJS/KaTeX/Nerdamer/
  Plotly (Apache-2.0/MIT).
- Resolvidos neste ciclo: GSAP removido, `playwright` em `devDependencies`,
  autor/licença do motor de equações, avisos completos do bundle, versões e
  hashes de Draco/Basis, `fsevents` fora da produção e conferência do upstream
  do TikZ. Permanecem como **não verificados** apenas os itens de licença
  individual das fontes CM/Euler, os 30 TeX sem cabeçalho e a cobertura do
  `core.dump.gz`/`tex.wasm.gz`.
- **Atualização 2026-12-30:** `public/sympy-verificacao/` (Pyodide 0.27.7,
  SymPy 1.13.3, mpmath 1.3.0) foi incluído com MPL-2.0 (Pyodide), BSD-3-Clause
  (SymPy e mpmath), PSF (CPython embutido) e MIT (Emscripten). Licenças, hashes
  e origem estão em `public/sympy-verificacao/VERSAO.md`, e os avisos entraram
  no `THIRD-PARTY-NOTICES.md` gerado. CPython/PSF e Emscripten/MIT não têm
  texto local dedicado.

Modelos 3D do bloco Movimento (um deles CC BY 4.0, com crédito obrigatório): ver [MODELOS-3D.md](MODELOS-3D.md).

Imagens 2D do bloco Movimento (três com crédito obrigatório): ver [IMAGENS-MOVIMENTO.md](IMAGENS-MOVIMENTO.md).

---

## 1. `vendor/equation-engine/`

### 1.1 Origem e conferência de hashes

O `README.md` diz que o núcleo em `origem/` foi copiado de `nuwell-frontend` e que
`provenance.json` registra o SHA-256 de cada fonte. O manifesto passou a declarar
`source: "nuwell-frontend"`, `importedAt: "2026-10-26T09:19:43.882Z"`,
`autor: "Equipe Nuwell"`, `licenca: "GPL-3.0-or-later"` e
`origem_detalhe: "adaptado do nuwell-frontend legado, mesmo autor"`, além da lista
de 98 arquivos. Não há commit/tag do legado: o `nuwell-frontend` de origem não
está disponível como repositório para fixar um commit.

Conferência com `sha256sum -c`:

| conjunto | entradas | OK | divergentes | ausentes | arquivos não listados |
| --- | ---: | ---: | ---: | ---: | ---: |
| `vendor/equation-engine/origem/` | 98 | 98 | 0 | 0 | 0 |

O `docs/PROCEDENCIA-CODIGO-PORTADO.md` declara que o `meutemplate` é AGPL-3.0 e
tem o mesmo dono do nuwell; ele **não** declara a licença específica do
`nuwell-frontend` legado. Não há, no vendor, nome de autor ou aviso de copyright.

### 1.2 Componentes, dependências e licenças

| componente | origem | autor | licença | arquivo de licença presente? | compatibilidade/risco | ação |
| --- | --- | --- | --- | --- | --- | --- |
| `vendor/equation-engine/origem/` (98 arquivos) | `nuwell-frontend` legado, conforme `provenance.json` e `README.md` | Equipe Nuwell | **GPL-3.0-or-later**, declarada no manifesto e no README | não há arquivo `LICENSE` separado no vendor; o texto está no `LICENSE` da raiz | hashes 98/98 OK; autor e licença agora declarados; não há commit/tag do legado | manter autor/licença no manifesto; aviso já consta no `THIRD-PARTY-NOTICES.md` |
| `README.md` e `provenance.json` | idem | idem | GPL-3.0-or-later | não | manifesto completo quanto a autor, licença e origem detalhada; commit/tag não existe | manter os campos ao atualizar hashes |
| `engine.bundle.js` (gerado) | build do `entry.js` com esbuild | obra composta; autores das dependências abaixo | composta (MIT e Apache-2.0) | `engine.bundle.js.LEGAL.txt` contém apenas avisos de `mhchemparser` e `decimal.js` | o `.LEGAL.txt` não cobre MathJax, KaTeX, MathJS nem as demais dependências | aviso completo no `THIRD-PARTY-NOTICES.md`; o `.LEGAL.txt` permanece como está |
| `plotly.min.js` | cópia de `node_modules/plotly.js-dist-min/plotly.min.js` | Plotly, Inc. | MIT | sim: `PLOTLY.JS-DIST-MIN-LICENSE.txt` (e uma cópia idêntica em `PLOTLY-LICENSE.txt`) | permissiva; carregado sob demanda por `<script>`, não faz parte do `engine.bundle.js` | manter a licença junto do arquivo publicado |
| `mathjs` 15.2.0 | npm, `node_modules/mathjs` | Jos de Jong | Apache-2.0 | sim no pacote: `LICENSE` e `NOTICE`; o build copia os dois | permissiva; está dentro do `engine.bundle.js` | manter `MATHJS-LICENSE.txt` e `MATHJS-NOTICE.txt` |
| `nerdamer` 1.1.13 | npm, `node_modules/nerdamer` | Martin Donk | MIT | sim: `license.txt`, copiada pelo build | permissiva; está dentro do `engine.bundle.js` | manter o aviso copiado |
| `mathjax-full` 3.2.2 | npm, `node_modules/mathjax-full` | não declarado no `package.json`; projeto MathJax | Apache-2.0 | sim no pacote: `LICENSE`; o build copia para `MATHJAX-FULL-LICENSE.txt` | permissiva; entra no `engine.bundle.js` via `titleMath.js` | manter a licença copiada |
| `katex` 0.16.45 | npm, `node_modules/katex` | Khan Academy e contribuidores (texto da licença) | MIT | sim no pacote: `LICENSE`; o build copia para `KATEX-LICENSE.txt` | permissiva; entra no `engine.bundle.js` via `titleMath.js` | manter a licença copiada |
| `mhchemparser` 4.2.1 | npm, dependência transitiva de MathJax | Martin Hensel | Apache-2.0 | sim no pacote: `LICENSE.txt`; o build copia para `MHCHEMPARSER-LICENSE.txt` | permissiva; o `.LEGAL.txt` traz o cabeçalho Apache e o texto completo está copiado | manter a licença copiada |
| `complex.js`, `decimal.js`, `escape-latex`, `fraction.js`, `javascript-natural-sort`, `seedrandom`, `tiny-emitter`, `typed-function`, `@babel/runtime` | npm, dependências transitivas do bundle | vários (ver `package.json` de cada um) | MIT | maioria tem `LICENSE`; `decimal.js` tem `LICENCE.md`; `javascript-natural-sort` e `seedrandom` não têm arquivo no pacote | permissivas; algumas sem texto de licença no pacote; não há aviso completo no `.LEGAL.txt` | incluir os textos que faltam no aviso de terceiros |
| `esbuild` 0.28.2 | npm, `devDependencies` | Evan Wallace | MIT | sim: `LICENSE.md` | ferramenta de build; **não** entra no bundle do navegador | manter em `devDependencies`; não é dependência de runtime |

Composição exata do `engine.bundle.js` obtida na compilação em memória: 14 pacotes
de `node_modules` — `@babel/runtime`, `complex.js`, `decimal.js`, `escape-latex`,
`fraction.js`, `javascript-natural-sort`, `katex`, `mathjax-full`, `mathjs`,
`mhchemparser`, `nerdamer`, `seedrandom`, `tiny-emitter`, `typed-function`.
`plotly.js-dist-min` **não** está no bundle; é copiado como `plotly.min.js`.
`esbuild` **não** está no bundle; é só ferramenta de build.

O `README.md` do vendor diz que “o build também copia as licenças”. Na prática,
`scripts/build-equation-engine.mjs` copia **sete** arquivos para
`src/lib/block-studio/equacao/graficos/`: `plotly.js-dist-min/LICENSE`,
`mathjs/LICENSE`, `mathjs/NOTICE`, `nerdamer/license.txt`,
`mathjax-full/LICENSE`, `katex/LICENSE` e `mhchemparser/LICENSE.txt`. As
transitivas restantes do bundle estão no mapa do gerador de avisos e no
`THIRD-PARTY-NOTICES.md`. Os arquivos de licença existentes em
`src/lib/block-studio/equacao/graficos/` não são importados pelo código nem
referenciados pelo Vite; **não foi verificado** se eles chegam a `dist/`.

---

## 2. `vendor/tikz-editor/`

Origem declarada: `https://github.com/DominikPeters/tikz-editor`, commit
`22d0a4d92593f49db0c1840714b285671b852bf1`. O `README.md` informa que `origem/`
contém o subconjunto necessário para `tikz-core.entry.ts.txt` e que as mudanças
de coordenadas 3D estão registradas em `nuwell-eixo-z.patch`.

| componente | origem | autor | licença | arquivo de licença presente? | compatibilidade/risco | ação |
| --- | --- | --- | --- | --- | --- | --- |
| `origem/` (163 arquivos listados) | DominikPeters/tikz-editor, commit fixado | Dominik Peters (texto da licença) | MIT | sim: `TIKZ-EDITOR-LICENSE.txt` | permissiva; permite modificação e redistribuição com aviso | manter a licença e o aviso de copyright |
| 3 arquivos modificados (`axis-basis.ts`, `evaluate.ts`, `apply-kv.ts`) | upstream + patch local | Dominik Peters; modificações Nuwell | MIT | sim: licença + `nuwell-eixo-z.patch` | MIT permite o patch; é preciso marcar a modificação e manter o aviso | manter o patch e registrar a data da modificação |
| `1` arquivo local extra: `origem/stubs/tex-index.ts` | stub local Nuwell | Nuwell | não declarada separadamente | não | está em `local_files`, fora da lista `files`; não tem hash no manifesto | documentar autoria/licença do stub |
| `mockups/figuras-tikz/vendor/tikz-core.js` (gerado) | build do vendor com esbuild | obra derivada de Dominik Peters | MIT (herdada) | o build não grava arquivo de licença no destino | o destino é ignorado pelo Git; **não verificado** se a licença acompanha o artefato publicado | incluir aviso MIT junto do artefato gerado, se publicado |

Conferência:

| conjunto | entradas | OK | divergentes | ausentes | observação |
| --- | ---: | ---: | ---: | ---: | --- |
| `vendor/tikz-editor/origem/` | 163 | 163 | 0 | 0 | 164 arquivos reais: o 164º é `stubs/tex-index.ts`, declarado em `local_files` |

Os três arquivos modificados têm `upstream_sha256` no manifesto. O `hash_note`
afirma que esses valores conferem com o blob original no commit fixado. Em
2026-11-29 isso foi conferido com rede: clone raso do upstream no commit
`22d0a4d92593f49db0c1840714b285671b852bf1` e `sha256sum` dos três blobs.

| arquivo (caminho no upstream) | `upstream_sha256` do manifesto | blob no commit | resultado |
| --- | --- | --- | --- |
| `packages/core/src/semantic/coords/axis-basis.ts` | `04682175cfdfe71223fcf0c7c51aa6f62a28b469ffcf42506e0104eef74b57a5` | `04682175cfdfe71223fcf0c7c51aa6f62a28b469ffcf42506e0104eef74b57a5` | **confere** |
| `packages/core/src/semantic/coords/evaluate.ts` | `dbe907d79a0cd3affc142179e1d0ee5cafa80ef19bbc9adc524ec5c9157f8a68` | `dbe907d79a0cd3affc142179e1d0ee5cafa80ef19bbc9adc524ec5c9157f8a68` | **confere** |
| `packages/core/src/semantic/style/apply-kv.ts` | `8d65b30c2f3a1f7209bb8ac340b59f84832fee7c374ad28bf99ba97d1819cbea` | `8d65b30c2f3a1f7209bb8ac340b59f84832fee7c374ad28bf99ba97d1819cbea` | **confere** |

O `sha256` local dos três difere do `upstream_sha256` porque o patch
`nuwell-eixo-z.patch` foi aplicado; os valores locais continuam conferindo com a
cópia vendorizada.

---

## 3. Dependências de produção do `package-lock.json`

O `package-lock.json` tem 43 entradas de produção (não `dev`): 18 dependências
diretas e 25 transitivas. Todas as 43 estão instaladas em `node_modules/` e
tiveram a versão conferida contra o lock; não houve divergência.

**`fsevents` (pendência 18):** não há entrada de **produção** para `fsevents` no
lock. A única ocorrência é `node_modules/fsevents` **2.3.3**, com
`dev: true`, `optional: true`, `os: ["darwin"]`, herdada de ferramentas de
desenvolvimento (não de `playwright`, que passou a `devDependencies` no commit
`ec355ab`). Portanto ela não entra no aviso de terceiros de produção nem no
artefato publicado; a checagem anterior da entrada `playwright/node_modules/fsevents`
2.3.2 ficou obsoleta.

Contagem pelas licenças declaradas: 32 MIT, 5 Apache-2.0, 2 BSD-3-Clause, 1
`MIT AND GPL-2.0-only` e 3 sem campo `license`. Desses 3 sem campo,
`xmlhttprequest-ssl` tem um campo legado `licenses` com MIT e um `LICENSE`; os
outros dois são `hyphenation.en-us` e `hyphenation.pt`. Portanto, na prática, a
lacuna de licença fica em 2 pacotes.

### 3.1 Dependências diretas de produção (18)

| componente | origem | autor | licença | arquivo de licença presente? | compatibilidade/risco | ação |
| --- | --- | --- | --- | --- | --- | --- |
| `fflate` 0.8.3 | npm, lockfile | Arjun Barrett | MIT | sim: `LICENSE` | permissiva | manter aviso |
| `highlight.js` 11.12.0 | npm, lockfile | Josh Goebel | BSD-3-Clause | sim: `LICENSE` | permissiva | manter aviso |
| `hyphenation.en-us` 0.2.1 | npm, lockfile | Bram Stein | **ausente** | não | o comentário em `lib/en-us.js` diz que os padrões vêm do repositório `texhyphen`; a licença não está declarada | confirmar a licença dos padrões com o upstream; sem isso, não há base local para redistribuir |
| `hyphenation.pt` 0.2.1 | npm, lockfile | Bram Stein | **ausente** | não | o comentário em `lib/pt.js` cita padrões LaTeX de Pedro J. de Rezende e J. João Dias Almeida e contato de Lailson Bandeira; a licença não está declarada | confirmar a licença dos padrões e a atribuição exigida |
| `hypher` 0.2.5 | npm, lockfile | Bram Stein | BSD-3-Clause | sim: `BSD.txt` | permissiva; **correção local: o `package.json` instalado tem `license: "BSD-3-Clause"`** | manter aviso |
| `katex` 0.16.45 | npm, lockfile | Khan Academy e contribuidores (texto da licença) | MIT | sim: `LICENSE` | permissiva; também entra no bundle de equações | build do motor copia `KATEX-LICENSE.txt` |
| `mathjax-full` 3.2.2 | npm, lockfile | não declarado no `package.json`; projeto MathJax | Apache-2.0 | sim: `LICENSE` | permissiva; entra no bundle de equações | build do motor copia `MATHJAX-FULL-LICENSE.txt` |
| `mathjs` 15.2.0 | npm, lockfile | Jos de Jong | Apache-2.0 | sim: `LICENSE` e `NOTICE` | permissiva; o build do motor copia `LICENSE` e `NOTICE` | manter aviso |
| `mathlive` 0.111.1 | npm, lockfile | Arno Gourdol | MIT | sim: `LICENSE.txt` | permissiva; carregado em chunk sob demanda | manter aviso |
| `nerdamer` 1.1.13 | npm, lockfile | Martin Donk | MIT | sim: `license.txt` | permissiva; cópia feita pelo build do motor | manter aviso |
| `plotly.js-dist-min` 3.5.0 | npm, lockfile | Plotly, Inc. | MIT | sim: `LICENSE` | permissiva; carregado sob demanda como `plotly.min.js` | manter aviso |
| `socket.io-client` 4.8.4 | npm, lockfile | não declarado no `package.json` | MIT | sim: `LICENSE` | permissiva | manter aviso |
| `sortablejs` 1.15.7 | npm, lockfile | não declarado no `package.json` | MIT | sim: `LICENSE` | permissiva | manter aviso |
| `swiper` 14.2.0 | npm, lockfile | Vladimir Kharlampidi | MIT | sim: `LICENSE` | permissiva | manter aviso |
| `three` 0.186.1 | npm, lockfile | mrdoob | MIT | sim: `LICENSE` | permissiva; os decodificadores Draco/Basis são carregados à parte | manter aviso |
| `unkernel` 0.2.0-261124-75694e2 | npm, lockfile | Pooya Parsa | `MIT AND GPL-2.0-only` | sim: `LICENSE` (GPLv2) e `LICENSE-MIT` | **copyleft**; `THIRD-PARTY.md` diz `GPL-2.0-or-later`, divergindo do `package.json`; importado dinamicamente em `unkernelRuntime.ts` | esclarecer a versão da GPL com o upstream; cumprir aviso/fonte ou remover o recurso |
| `ws` 8.22.0 | npm, lockfile | Einar Otto Stangvik | MIT | sim: `LICENSE` | permissiva | manter aviso |
| `zod` 4.6.7 | npm, lockfile | Colin McDonnell | MIT | sim: `LICENSE` | permissiva | manter aviso |

### 3.2 Dependências transitivas de produção (25)

| componente | origem | autor | licença | arquivo de licença presente? | compatibilidade/risco | ação |
| --- | --- | --- | --- | --- | --- | --- |
| `@babel/runtime` 7.29.10 | npm, transitiva | The Babel Team | MIT | sim: `LICENSE` | permissiva | manter aviso |
| `@socket.io/component-emitter` 3.1.2 | npm, transitiva | não declarado | MIT | sim: `LICENSE` | permissiva | manter aviso |
| `@xmldom/xmldom` 0.9.10 | npm, transitiva | não declarado | MIT | sim: `LICENSE` | permissiva | manter aviso |
| `commander` 8.3.0 | npm, transitiva | TJ Holowaychuk | MIT | sim: `LICENSE` | permissiva | manter aviso |
| `complex.js` 2.4.3 | npm, transitiva | Robert Eisele | MIT | sim: `LICENSE` | permissiva | manter aviso |
| `debug` 4.4.3 | npm, transitiva | Josh Junon | MIT | sim: `LICENSE` | permissiva | manter aviso |
| `decimal.js` 10.6.0 | npm, transitiva | Michael Mclaughlin | MIT | sim: `LICENCE.md` | permissiva; o `.LEGAL.txt` contém o texto MIT | manter aviso |
| `engine.io-client` 6.6.8 | npm, transitiva | não declarado | MIT | sim: `LICENSE` | permissiva | manter aviso |
| `engine.io-client/node_modules/ws` 8.21.3 | npm, transitiva | Einar Otto Stangvik | MIT | sim: `LICENSE` | permissiva | manter aviso |
| `engine.io-parser` 5.2.3 | npm, transitiva | não declarado | MIT | sim: `LICENSE` | permissiva | manter aviso |
| `escape-latex` 1.2.0 | npm, transitiva | Dang Mai | MIT | sim: `LICENSE.md` | permissiva | manter aviso |
| `esm` 3.2.25 | npm, transitiva | John-David Dalton | MIT | sim: `LICENSE` | permissiva | manter aviso |
| `fraction.js` 5.3.4 | npm, transitiva | Robert Eisele | MIT | sim: `LICENSE` | permissiva | manter aviso |
| `javascript-natural-sort` 0.7.1 | npm, transitiva | Jim Palmer | MIT | não há arquivo de licença no pacote | permissiva; falta o texto no pacote | incluir o texto MIT no aviso de terceiros |
| `mhchemparser` 4.2.1 | npm, transitiva | Martin Hensel | Apache-2.0 | sim: `LICENSE.txt` | permissiva; entra no bundle de equações | build do motor copia `MHCHEMPARSER-LICENSE.txt` |
| `mj-context-menu` 0.6.1 | npm, transitiva | não declarado | Apache-2.0 | não há arquivo de licença no pacote | permissiva; falta o texto no pacote | incluir o texto Apache-2.0 no aviso de terceiros |
| `ms` 2.1.3 | npm, transitiva | não declarado | MIT | sim: `license.md` | permissiva | manter aviso |
| `seedrandom` 3.0.5 | npm, transitiva | David Bau | MIT | não há arquivo de licença no pacote | permissiva; falta o texto no pacote | incluir o texto MIT no aviso de terceiros |
| `socket.io-parser` 4.2.7 | npm, transitiva | não declarado | MIT | sim: `LICENSE` | permissiva | manter aviso |
| `speech-rule-engine` 4.1.4 | npm, transitiva | não declarado | Apache-2.0 | sim: `LICENSE` | permissiva | manter aviso |
| `speech-rule-engine/node_modules/commander` 13.1.0 | npm, transitiva | TJ Holowaychuk | MIT | sim: `LICENSE` | permissiva | manter aviso |
| `tiny-emitter` 2.1.0 | npm, transitiva | Scott Corgan | MIT | sim: `LICENSE` | permissiva | manter aviso |
| `typed-function` 4.2.2 | npm, transitiva | Jos de Jong | MIT | sim: `LICENSE` | permissiva | manter aviso |
| `wicked-good-xpath` 1.3.0 | npm, transitiva | Google Inc. | MIT | sim: `LICENSE` | permissiva | manter aviso |
| `xmlhttprequest-ssl` 2.1.2 | npm, transitiva | Michael de Wit | MIT, em campo legado `licenses` (URL `http://creativecommons.org/licenses/MIT/`) | sim: `LICENSE` | permissiva; o `package.json` não tem campo SPDX `license` | normalizar o metadado quando o upstream permitir |

Notas:

- `playwright` e `playwright-core` servem a testes e ao PDF do modo local
  (`vite/pdf.ts`); não há uso em `src/`. Foram movidos para `devDependencies`
  no commit `ec355ab`, portanto não estão nas 43 entradas de produção acima.
- `unkernel` é **GPL-2.0-only** no `package.json`, mas o `THIRD-PARTY.md` diz
  **GPL-2.0-or-later**; a divergência precisa ser resolvida com o upstream antes
  de escolher a licença do projeto.
- `gsap` foi **removido** das dependências no commit `2082e5d`; não há mais
  entrada de produção e o `THIRD-PARTY-NOTICES.md` foi regenerado sem ele.
- `hyphenation.en-us` e `hyphenation.pt` não têm campo `license` nem arquivo de
  licença. O `hypher` declara BSD-3-Clause e traz `BSD.txt`; os dois pacotes de
  padrões têm aviso no mapa explícito do gerador (ver seção 6).

---

## 4. `public/`

Nesta seção, os diretórios inventariados somam 455 arquivos: 12 em `decoders/`,
27 em `figure-studio/` e 416 em `vendor/` (todos em `vendor/tikzjax/`). A
pasta `sympy-verificacao/` tem 13 arquivos (ver 4.5).

### 4.1 `public/decoders/` (12 arquivos)

| componente | origem | autor | licença | arquivo de licença presente? | compatibilidade/risco | ação |
| --- | --- | --- | --- | --- | --- | --- |
| `draco/draco_decoder.js`, `draco_decoder.wasm`, `draco_wasm_wrapper.js` | google/draco, build **glTF**; cópia de `three@0.186.1` (`examples/jsm/libs/draco/gltf`) | Google | Apache-2.0 | sim: `draco/LICENSE` | permissiva; versão **1.5.6** e hashes fixados | registrado em `draco/VERSAO.md`; manter a cópia exata |
| `basis/basis_transcoder.js`, `basis_transcoder.wasm` | BinomialLLC/basis_universal; cópia de `three@0.186.1` (`examples/jsm/libs/basis`) | Binomial LLC | Apache-2.0 | sim: `basis/LICENSE` | permissiva; versão **Basis Universal v1.50** e hashes fixados | registrado em `basis/VERSAO.md`; manter a cópia exata |
| `draco/VERSAO.md`, `basis/VERSAO.md` | inventário local | Nuwell | — | — | registram versão, origem e SHA-256 dos cinco binários | manter ao atualizar os decodificadores |
| `LICENSE-THREE` | three.js | three.js authors | MIT | sim | permissiva; cobre o three.js, não o Draco/Basis | manter junto do three.js |
| `README.md` de Draco e Basis | upstream | Google / Binomial LLC | — | — | documentam a origem, mas não a versão | complementados por `VERSAO.md` |

Os decodificadores são carregados sob demanda por `src/lib/blocos/objeto3d/carregador.ts`
(`DRACOLoader` e `KTX2Loader`), somente para modelos comprimidos. Não estão no
bundle principal.

### 4.2 `public/figure-studio/` (27 arquivos)

| componente | origem | autor | licença | arquivo de licença presente? | compatibilidade/risco | ação |
| --- | --- | --- | --- | --- | --- | --- |
| `comum/` (9 arquivos: CSS, i18n, catálogo, cores, ícones, navegação) | não declarada em arquivo | não declarado | não declarada | não | sem licença/origem registrada; não é possível afirmar que seja código próprio | o dono precisa declarar a origem e a licença |
| `figura/` raiz (3 arquivos), `figura/motores/` (4), `figura/anotacoes/` (2), `figura/perspectiva/` (2) | comentários em `motorImagem.js`, `motores/*`, `anotacoes/editor.js` e `perspectiva/editor.js` citam “nuwell-frontend” e “mockup/corretor-perspectiva” | não declarado | não declarada | não | há origem declarada em comentários, mas nenhuma licença; se o legado for AGPL, o risco de copyleft se estende | documentar a licença do legado e destes arquivos |
| `figura/remocao-fundo/` (adaptadores, editor, CSS, `ia.js`) | “frontend antigo”, conforme comentário de `adaptadores.js` | não declarado | não declarada separadamente; a pasta tem `LICENSE.md` AGPL-3.0 | sim: `LICENSE.md` | o `LICENSE.md` é AGPL-3.0, mas não há linha de copyright do titular da pasta; a cobertura de cada arquivo não é declarada | declarar a titularidade e a cobertura; cumprir AGPL |
| `figura/remocao-fundo/vendor/background-removal.mjs` | `@imgly/background-removal` 1.7.0; metadados embutidos | IMG.LY GmbH | AGPL-3.0, conforme `LICENSE.md`; o metadado diz “SEE LICENSE IN LICENSE.md” | sim: `LICENSE.md` + `ThirdPartyLicenses.json` | **copyleft forte**; o metadado embutido declara dependências `lodash-es`, `ndarray` e `zod`; o rodapé de avisos de terceiros cita apenas `is-buffer` MIT | cumprir AGPL; verificar os avisos de terceiros |
| `figura/remocao-fundo/ThirdPartyLicenses.json` | manifesto do upstream | IMG.LY GmbH | lista `onnxruntime-web` MIT, `ISNET` MIT, `lodash-es` MIT, `ndarray` MIT, `zod` MIT | sim (JSON) | o modelo `isnet_fp16` **não está em public/**; é baixado de `https://staticimgly.com/@imgly/background-removal-data/1.7.0/dist/` em runtime | confirmar a licença do modelo e a política de rede; o JSON é a única evidência local |

O runtime de `figure-studio` é carregado por `<script>` a partir de
`FiguraImagemEstudio.svelte` e só quando o estúdio abre. A remoção de fundo é
carregada por `import()` em `estudioFigura.js` e depois por
`import("./ia.js")`; é um recurso opcional, mas os arquivos são distribuídos
junto com o site. O `background-removal.mjs` tem 884.441 bytes e é um bundle
próprio, não o bundle principal.

### 4.3 `public/vendor/tikzjax/` (416 arquivos)

| subpasta/arquivo | arquivos | conteúdo | licença na subpasta? | risco/ação |
| --- | ---: | --- | --- | --- |
| raiz | 11 | `LICENSE`, `NUWELL-PATCH.md`, `run-tex.js` e `.min.js`, `run-tex.js.LICENSE.txt`, `tikzjax.js` e `.min.js`, `core.dump.gz`, `tex.wasm.gz`, `fonts.css`, `fonts.min.css` | sim: `LICENSE` GPL-3.0; `run-tex.js.LICENSE.txt` com avisos MIT/BSD | GPL-3.0-or-later segundo `NUWELL-PATCH.md`; o patch local é declarado; o runtime é carregado sob demanda |
| `assets/` | 8 | 8 SVGs de “broken image” (degrade, emoji, épuré, esquisse, materielle, minimaliste, moderne, padrão) | **não** | origem não comprovada; não há copyright nem licença nos SVGs |
| `fonts/` | 152 | 152 arquivos `.woff2` (cm*, ms*, eur*, lasy*, etc.) | **não** | vêm do pacote `@rod2ik/tikzjax` 1.6.0 (GPL-3.0-or-later), mas a licença individual de CM/AMS/Euler não está nos binários; ver seção TeX/fontes |
| `tex_files/` | 245 | 245 arquivos `.gz` (`.sty`, `.tex`, `.tfm`, defs, etc.) | **não** há arquivo de licença na subpasta; há cabeçalhos dentro dos `.gz` | 180 LPPL (2 duais LPPL/GPL), 30 GPL-3.0-or-later, 1 domínio público/Unlicense, 4 avisos AMS e 30 sem cabeçalho reconhecido |
| **total** | **416** | — | licença na raiz, mas não em cada subpasta | inventário e avisos gerados na seção TeX/fontes do `THIRD-PARTY-NOTICES.md` |

Detalhes do `tex_files/` (classificação pelo texto descomprimido dos primeiros
milhares de bytes):

- **180 LPPL** (LaTeX Project Public License). Desses, 35 declaram
  explicitamente 1.3c ou posterior nos primeiros bytes; os outros 145 citam LPPL
  sem a versão nesse trecho. Dois deles (`pgflibraryfpu.code.tex` e
  `tikzlibraryfpu.code.tex`) são duais LPPL/GPL sem versão. Exemplos: `amsbsy.sty`,
  `amsmath.sty`, `pgfcalendar.sty`, `chemfig.tex`, `circuitikz.sty`.
- **30 GPL-3.0-or-later**. Exemplos: `pgfplots.sty` e os demais
  `pgfplots*.code.tex`, `tikz-feynhand.sty`, `tikzfeynhand.keys.code.tex` e
  `tikzlibraryfeynhand.code.tex`. Os cabeçalhos dizem “GNU General Public
  License ... either version 3 ... or (at your option) any later version”.
- **1 domínio público/Unlicense**: `cancel.sty`.
- **4 com aviso AMS** (`amsfonts.sty`, `amssymb.sty`, `umsa.fd`, `umsb.fd`):
  permitem cópia e redistribuição sem modificação; versões modificadas precisam
  ser renomeadas. Não é uma licença SPDX padrão.
- **30 sem cabeçalho de licença reconhecido**: 8 `.tfm` binários
  (`cmbx10.tfm`, `cmex7.tfm`, `msam*.tfm`, `msbm*.tfm`) e 22 `.tex`/`.sty` como
  `chemfig.sty`, `kinematikz.sty`, `listofitems.sty`, `pgf-spectra*`,
  `yquant-*.tex`, entre outros. Ficam marcados como **não verificado**.

O gerador de avisos produz a seção **“TeX/fontes do TikZJax”** no
`THIRD-PARTY-NOTICES.md` com a contagem por licença, as famílias de fontes
(Computer Modern 93 `.woff2`, AMS 12, AMS Euler 40, LaTeX symbols 7), o aviso
LPPL resumido com link para https://www.latex-project.org/lppl/ e o aviso AMS
real transcrito (“Unlimited copying... only if the resulting file is renamed”).
As licenças individuais de CM/Euler e dos `.tfm` sem cabeçalho permanecem
**não verificadas**.

O `NUWELL-PATCH.md` informa que o runtime é `@rod2ik/tikzjax` 1.6.0,
GPL-3.0-or-later, e que o patch local está em `run-tex.js`/`run-tex.min.js`
(evita descompressão dupla quando o servidor envia `Content-Encoding`). O
`run-tex.js.LICENSE.txt` cobre apenas `buffer` (MIT), `ieee754` (BSD-3-Clause) e
`safe-buffer` (MIT). O autor do runtime não é declarado nos arquivos; o nome do
pacote npm é a única referência.

### 4.4 Modelos, fontes e imagens em `public/`

| item | origem | autor | licença | arquivo de licença presente? | compatibilidade/risco | ação |
| --- | --- | --- | --- | --- | --- | --- |
| modelo `isnet_fp16` | não armazenado em `public/`; baixado de `staticimgly.com` em runtime; `ThirdPartyLicenses.json` aponta `ISNET` para `github.com/xuebinqin/DIS` | IMG.LY GmbH / autores do ISNET | MIT, conforme `ThirdPartyLicenses.json` | não há arquivo do modelo nem licença local | a licença do modelo não foi verificada na fonte; o download remoto não tem checksum local | confirmar a licença do modelo e fixar URL/checksum, ou hospedar o modelo com aviso |
| 152 fontes `.woff2` em `public/vendor/tikzjax/fonts/` | pacote `@rod2ik/tikzjax` 1.6.0 | não declarado individualmente | GPL-3.0-or-later para o pacote; licença por família **não verificada** | não | a origem no pacote é conhecida, mas os `.woff2` não têm cabeçalho; CM/AMS/Euler precisam de confirmação | classificação por família e avisos na seção TeX/fontes do `THIRD-PARTY-NOTICES.md` |
| 8 SVGs em `public/vendor/tikzjax/assets/` | não declarada | não declarado | **não declarada** | não | origem não comprovada; parecem variantes locais, mas não há metadado | registrar a origem ou substituir por assets com licença |

Não há outros modelos, fontes ou imagens em `public/` além dos itens acima e dos
decodificadores `.wasm` (que não são modelos).

### 4.5 `public/sympy-verificacao/` (13 arquivos)

| componente | origem | autor | licença | arquivo de licença presente? | compatibilidade/risco | ação |
| --- | --- | --- | --- | --- | --- | --- |
| `pyodide.js`, `pyodide.asm.js`, `pyodide.asm.wasm`, `python_stdlib.zip`, `pyodide-lock.json` | Pyodide 0.27.7 (release oficial); CPython 3.12.7, ABI 2024_0, Emscripten 3.1.58 | Projeto Pyodide / CPython / Emscripten | MPL-2.0 (Pyodide), PSF (CPython embutido), MIT (Emscripten) | sim para Pyodide: `LICENSE-PYODIDE.txt`; PSF e Emscripten/MIT sem texto local dedicado | MPL-2.0 é copyleft fraco por arquivo; PSF e MIT são permissivas | manter avisos e o fonte dos arquivos MPL; conferir os hashes |
| `sympy-1.13.3-py3-none-any.whl` | SymPy 1.13.3, pacote fixado no repositório do Pyodide; SHA-256 no `pyodide-lock.json` | SymPy Development Team e outros | BSD-3-Clause | sim: `LICENSE-SYMPY.txt`, extraído de `sympy-1.13.3.dist-info/LICENSE` | permissiva; o texto inclui avisos adicionais (Diofant, PyDy, latex2sympy, multipledispatch) | manter o texto integral e o hash |
| `mpmath-1.3.0-py3-none-any.whl` | mpmath 1.3.0, pacote fixado no repositório do Pyodide; SHA-256 no `pyodide-lock.json` | Fredrik Johansson e colaboradores | BSD-3-Clause | sim: `LICENSE-MPMATH.txt`, extraído de `mpmath-1.3.0.dist-info/LICENSE` | permissiva | manter o texto e o hash |
| `worker.js`, `motor.py` | código do projeto | Nuwell | AGPL-3.0-or-later (licença do projeto) | não se aplica | carregam o Pyodide localmente e executam a conferência restrita; não são terceiros | manter os hashes em `VERSAO.md` |
| `LICENSE-PYODIDE.txt`, `LICENSE-SYMPY.txt`, `LICENSE-MPMATH.txt` | textos de licença | — | MPL-2.0 / BSD-3-Clause | sim | — | manter junto dos arquivos |
| `VERSAO.md` | inventário local | Nuwell | — | — | registra versões, origem, licenças e SHA-256 | manter ao atualizar |

Os nove arquivos de execução (os cinco do Pyodide, os dois wheels, `worker.js` e
`motor.py`) somam 18.393.876 bytes (≈ 17,5 MiB). `pyodide-lock.json` fixa
Pyodide 0.27.7, CPython 3.12.7, ABI 2024_0, plataforma `emscripten_3_1_58` e o
SHA-256 de SymPy e mpmath; os hashes locais dos wheels conferem (2026-12-30).
`VERSAO.md` registra origem, data da cópia, consumo local e os SHA-256 dos nove
arquivos de execução e dos três textos de licença.

Os arquivos são servidos localmente em `/sympy-verificacao/` e não há CDN em
tempo de execução. `src/lib/harness/conferenciaSympy.ts` cria
`new Worker('/sympy-verificacao/worker.js')` quando a conferência é pedida; o
worker usa `importScripts` no `pyodide.js` local, `loadPyodide({ indexURL: base })`,
`loadPackage('sympy')` e busca `motor.py` na própria pasta, lendo os wheels e a
biblioteca padrão dali. O `python_stdlib.zip` tem 554 entradas e **não** contém
`LICENSE`, `COPYING` ou `NOTICE`.

O gerador `scripts/build/gerar-avisos-terceiros.mjs` passou a incluir a pasta no
`THIRD-PARTY-NOTICES.md` (textos `MPL-2.0`, `BSD-3-Clause-4` e
`BSD-3-Clause-5`), com as URLs oficiais de CPython/PSF e Emscripten/MIT. Como
não há texto local dessas duas licenças embutidas, a pendência fica registrada
aqui: obter e guardar `LICENSE-PSF.txt` e `LICENSE-EMSCRIPTEN.txt`, ou declarar
que as URLs oficiais bastam para a política do projeto.

Ação: manter os três `LICENSE-*.txt`, `VERSAO.md` e os avisos; ao atualizar o
Pyodide, repetir a extração dos textos dos wheels, conferir os SHA-256 contra o
lockfile e regenerar o `THIRD-PARTY-NOTICES.md`.

---

## 5. Implicações para a licença do projeto (4.2)

> Esta seção não escolhe a licença. Ela lista os efeitos que os componentes
> encontrados impõem à decisão do dono.

### 5.1 Inventário de copyleft

| item | licença | como é carregado | o que a licença exige ou pode exigir |
| --- | --- | --- | --- |
| `public/vendor/tikzjax/` (runtime) | GPL-3.0-or-later, conforme `NUWELL-PATCH.md`; `LICENSE` com texto GPLv3 | `<script>` sob demanda em `src/lib/tikz/compiler.ts`, mais worker `run-tex.js`; não está no bundle principal | distribuição do código-fonte correspondente, avisos e licença; se o runtime for considerado parte do mesmo programa, o conjunto pode precisar ser GPL-3.0 |
| 30 arquivos `tex_files/` (pgfplots, tikz-feynhand) | GPL-3.0-or-later | carregados pelo TikZJax dentro do worker | mesmas obrigações de fonte/aviso; são código GPL executado no runtime |
| `unkernel` | `MIT AND GPL-2.0-only` no `package.json`; `THIRD-PARTY.md` diz `GPL-2.0-or-later` | `import('unkernel/web')` sob demanda em `src/lib/blocos/codigo/execucao/unkernelRuntime.ts`; o wasm inclui Linux e BusyBox GPL | fonte correspondente e avisos; a divergência “only/or-later” precisa ser resolvida; há incompatibilidade conhecida entre GPL-2.0-only e Apache-2.0 no mesmo trabalho combinado, o que exige análise da fronteira |
| `public/figure-studio/figura/remocao-fundo/` | AGPL-3.0 | `<script>` sob demanda quando o estúdio abre; `import()` do bundle `background-removal.mjs` quando a ferramenta de IA é usada | se o código for modificado e usado por rede, oferecer a fonte correspondente aos usuários; distribuir avisos e licença; em regra, o conjunto não pode ser distribuído como proprietário sem cumprir a AGPL |
| `figure-studio/comum` e `figure-studio/figura` (demais arquivos) | não declarada | `<script>` sob demanda | se forem derivados de legado AGPL, o copyleft pode alcançar esses arquivos; a origem citada nos comentários é `nuwell-frontend`, mas a licença do legado não está nos arquivos |
| `public/sympy-verificacao/` (Pyodide 0.27.7) | MPL-2.0 (copyleft fraco, por arquivo) | worker `worker.js` carregado sob demanda em `src/lib/harness/conferenciaSympy.ts`; Pyodide/SymPy/mpmath locais, sem CDN | manter avisos e oferecer o código-fonte dos arquivos MPL; a MPL-2.0 pode ser combinada como obra maior sob AGPL-3.0-or-later, com as obrigações da MPL restritas aos arquivos cobertos |

### 5.2 Itens permissivos ou de atenção

- **MIT/BSD/Apache-2.0** (`tikz-editor`, decodificadores, MathJax, MathJS,
  KaTeX, Nerdamer, Plotly, a maior parte do npm): compatíveis com projetos
  permissivos e com GPLv3/AGPL, desde que os avisos e textos de licença sejam
  preservados. Apache-2.0 exige também o `NOTICE` quando existir; é
  incompatível com GPL-2.0-only sem exceção.
- **GSAP**: foi removido das dependências no commit `2082e5d`; não há mais item
  com licença própria não OSI no `package-lock.json` de produção.
- **`hyphenation.en-us` e `hyphenation.pt`**: sem licença declarada. Não há base
  local para afirmar que a redistribuição é permitida.
- **LPPL/AMS**: os arquivos TeX têm obrigações próprias de aviso e, no caso de
  modificação, de renomeação. O `LICENSE` GPL da raiz do TikZJax não substitui
  as licenças individuais desses arquivos.

### 5.3 O que está no bundle principal e o que é sob demanda

- **Import estático (provável bundle principal)**: depois da remoção do `gsap`
  (`2082e5d`), não foi identificado item não permissivo com esse tipo de carga.
  **Não verificado** no `dist` (não há `dist` no workspace).
- **Sob demanda, em chunk separado**: `engine.bundle.js` (MathJax, MathJS,
  KaTeX, Nerdamer e transitivas), `plotly.min.js`, `unkernel`, `mathlive`.
- **Script/worker isolado, carregado sob demanda**: TikZJax e seus arquivos TeX
  e fontes; `figure-studio` e o bundle AGPL de remoção de fundo.
- **Wasm carregado sob demanda**: decodificadores Draco/Basis.
- **Worker isolado, carregado sob demanda**: `public/sympy-verificacao/`
  (Pyodide, SymPy, mpmath) por `new Worker('/sympy-verificacao/worker.js')`
  em `src/lib/harness/conferenciaSympy.ts`.
- Estar “sob demanda” reduz o acoplamento técnico, mas **não elimina** as
  obrigações de licença de um arquivo que é distribuído ao usuário.

### 5.4 Decisões que o dono precisa tomar

> Atualização 2026-11-29 (22h): a licença passou a **AGPL-3.0-or-later**; ver
> "Troca para AGPL-3.0-or-later" mais abaixo.
>
> Atualização 2026-11-29: a licença do projeto foi decidida (GPL-3.0-or-later),
> o GSAP foi removido, `playwright` foi para `dev`, os avisos do motor e os
> checksums dos decodificadores foram fechados. A lista abaixo fica como
> registro histórico; o status atual está na seção 6.

1. Qual licença o projeto terá (não decidida neste documento) e se a
   distribuição será proprietária, source-available ou copyleft.
2. Manter, substituir ou tornar opcional o TikZJax GPL-3.0-or-later, incluindo
   os 30 arquivos TeX GPL e os 180 LPPL.
3. Manter, substituir ou tornar opcional a remoção de fundo AGPL-3.0, com a
   forma de oferta de fonte correspondente.
4. Manter, remover ou isolar o `unkernel` GPL-2.0-only e esclarecer a
   divergência `only`/`or-later`.
5. Manter o GSAP (e sob quais termos) ou trocar por biblioteca permissiva.
6. Resolver a licença dos padrões `hyphenation.en-us` e `hyphenation.pt`.
7. Mover `playwright` para `devDependencies` e definir que testes não fazem
   parte do artefato de produção.
8. Completar os avisos de terceiros do motor de equações (MathJax, KaTeX,
   mhchemparser, `mathjs/NOTICE`, transitivas) e dos arquivos TeX/fontes.
9. Declarar a origem e a licença de `figure-studio/comum` e
   `figure-studio/figura` (e confirmar se o legado é AGPL).
10. Fixar versões/checksums dos decodificadores e registrar a origem dos SVGs e
    das 152 fontes do TikZJax.

---

## 6. Pendências

A tabela mantém o histórico das 20 pendências e o status em 2026-11-29. A ordem
é de risco decrescente. “Não verificado” significa que a evidência continua
insuficiente, não que a licença seja inexistente.

| # | pendência | evidência local | o que falta | status (2026-11-29) |
| ---: | --- | --- | --- | --- |
| 1 | Licença do projeto não definida | `LICENSE` GPL-3.0 na raiz; `package.json` com `license: "GPL-3.0-or-later"` | — | **Resolvido** (decisão do dono) |
| 2 | `vendor/equation-engine` sem licença e sem commit de origem | 98/98 hashes OK; `provenance.json` agora tem `autor`, `licenca` e `origem_detalhe`; README registra GPL-3.0-or-later | commit/tag do legado não existe como repositório | **Resolvido** quanto a autor/licença; commit/tag indisponível |
| 3 | Avisos de terceiros incompletos no motor de equações | build copia Plotly, MathJS (+NOTICE), Nerdamer, MathJax, KaTeX e mhchemparser; avisos no `THIRD-PARTY-NOTICES.md` | — | **Resolvido** |
| 4 | Licenças do motor não comprovadamente no `dist` | arquivos de licença estão no diretório versionado de saída e o build os copia; não há `dist` no workspace | verificar o artefato de publicação | **Parcial** (só falta conferir `dist`) |
| 5 | GSAP com licença própria não OSI | `gsap` removido no commit `2082e5d`; não há entrada no lock de produção | — | **Resolvido** (removido) |
| 6 | `hyphenation.en-us` e `hyphenation.pt` sem licença | ambos no mapa explícito do gerador, com BSD-3-Clause/aviso Kuiken e textos completos | — | **Resolvido** |
| 7 | `unkernel` com licença divergente | `package.json`: `MIT AND GPL-2.0-only`; `THIRD-PARTY.md`: `GPL-2.0-or-later` | acompanhar o upstream se houver atualização | **Resolvido por decisão** (agregação; fonte/aviso) |
| 8 | `figure-studio/comum` e `figure-studio/figura` sem licença | código autoral adaptado do legado do mesmo autor; GPL-3.0-or-later registrada no aviso | — | **Resolvido** |
| 9 | `remocao-fundo` sem titularidade explícita | `LICENSE.md` AGPL; `THIRD-PARTY-NOTICES.md` registra © IMG.LY GmbH | — | **Resolvido** |
| 10 | Modelo `isnet_fp16` remoto e sem verificação local | `ia.js` baixa de `staticimgly.com`; aviso ISNET MIT no gerador | — | **Resolvido por decisão** (download remoto mantido) |
| 11 | 152 fontes do TikZJax sem licença | origem no pacote `@rod2ik/tikzjax` 1.6.0; famílias classificadas na seção TeX/fontes | licença individual de CM/Euler nos binários | **Resolvido com ressalva** (não verificado por família) |
| 12 | 8 SVGs de `assets/` sem origem | originários do pacote `@rod2ik/tikzjax` 1.6.0, cobertos pelo `LICENSE` da pasta | — | **Resolvido** |
| 13 | 30 arquivos TeX GPL e 180 LPPL sem cópia de licença na subpasta | inventário e avisos LPPL/GPL na seção TeX/fontes do `THIRD-PARTY-NOTICES.md` | — | **Resolvido** (aviso centralizado, sem copiar para `tex_files/`) |
| 14 | 4 arquivos AMS com aviso customizado e 30 sem cabeçalho reconhecido | aviso AMS transcrito; 8 `.tfm` e 22 `.sty`/`.tex` listados e marcados como não verificados | classificação individual dos 30 | **Resolvido com ressalva** (30 não verificados) |
| 15 | `core.dump.gz` e `tex.wasm.gz` sem licença separada | pacote `@rod2ik/tikzjax` 1.6.0, coberto pelo `LICENSE` GPL da pasta | — | **Resolvido por decisão** |
| 16 | Decodificadores sem versão fixada | Draco 1.5.6 (glTF) e Basis Universal v1.50; 5 SHA-256 em `public/decoders/*/VERSAO.md` | — | **Resolvido** |
| 17 | Pacotes sem arquivo de licença no npm | `javascript-natural-sort`, `seedrandom`, `mj-context-menu`, `hyphenation.*` e `fsevents` têm texto no mapa explícito | — | **Resolvido** |
| 18 | `fsevents` não instalado e sem licença verificada | o lock só tem `node_modules/fsevents` 2.3.3, `dev: true`/`optional: true`; **nenhuma entrada de produção** | — | **Resolvido** (fora do artefato de produção) |
| 19 | `xmlhttprequest-ssl` sem campo SPDX `license` | usa `licenses: [{type: MIT}]`; o gerador normaliza para MIT com o `LICENSE` | — | **Resolvido** |
| 20 | `provenance.json` do TikZ sem verificação do upstream | 163/163 hashes locais OK; os 3 `upstream_sha256` **conferem** no commit `22d0a4d` | — | **Resolvido** (clone raso com rede) |

---

## 7. Arquivos consultados (principais)

- `vendor/equation-engine/README.md`, `provenance.json`, `entry.js`,
  `engineMath.js`, `engineRuntime.js`, `plotRenderer.js`, `titleMath.js` e
  `scripts/build-equation-engine.mjs`.
- `vendor/tikz-editor/README.md`, `provenance.json`,
  `TIKZ-EDITOR-LICENSE.txt`, `nuwell-eixo-z.patch`,
  `tikz-core.entry.ts.txt` e `scripts/build-tikz-core.mjs`.
- `package.json`, `package-lock.json`, `scripts/build/gerar-avisos-terceiros.mjs`,
  `vendor/equation-engine/README.md` e `node_modules/<pacote>/package.json`
  (e arquivos de licença dos pacotes citados).
- `public/decoders/` (READMEs, `LICENSE`, `LICENSE-THREE`, `draco/VERSAO.md` e
  `basis/VERSAO.md`; blobs de `three@0.186.1` e commits do `mrdoob/three.js`),
  `public/figure-studio/` (incluindo `LICENSE.md`,
  `ThirdPartyLicenses.json` e `background-removal.mjs`) e
  `public/vendor/tikzjax/` (incluindo `LICENSE`, `NUWELL-PATCH.md`,
  `run-tex.js.LICENSE.txt` e os `.gz` de `tex_files/`) e
  `public/sympy-verificacao/` (incluindo `VERSAO.md`, os três `LICENSE-*.txt`,
  os wheels, `pyodide-lock.json`, `python_stdlib.zip`, `worker.js` e `motor.py`).
- `src/lib/harness/conferenciaSympy.ts` e
  `scripts/build/gerar-avisos-terceiros.mjs`.
- `docs/PROCEDENCIA-CODIGO-PORTADO.md`, `docs/AUDITORIA-CONTEUDO.md`,
  `PLANO-PUBLICACAO.md` e `src/lib/blocos/objeto3d/carregador.ts`,
  `src/lib/block-studio/figura/FiguraImagemEstudio.svelte`,
  `src/lib/block-studio/equacao/graficos/index.ts`,
  `src/lib/tikz/compiler.ts`, `src/lib/blocos/codigo/execucao/unkernelRuntime.ts`.

## Troca para AGPL-3.0-or-later (2026-11-29, 22h, dono do projeto)

> **Esta seção substitui a escolha da GPL registrada logo abaixo.** As menções a
> "GPL-3.0-or-later" como licença **do projeto** neste documento ficam como
> histórico; as licenças de **terceiros** (TikZJax, TeX, `unkernel` etc.) não mudam.

- **Decisão:** frontend e backend passam a **AGPL-3.0-or-later**. `LICENSE` de cada
  repositório trocado pelo texto oficial da FSF (`agpl-3.0.txt`, SHA-256
  `0d96a4ff68ad6d4b6f1f30f713b18d5184912ba8dd389f86aa7710db079abcb0`); `license` nos
  `package.json`/`package-lock.json`; `vendor/equation-engine` e `figure-studio`
  (código autoral) acompanham.
- **Por quê:** o modelo de sustentação é patrocínio no site oficial e, no futuro,
  licença comercial. A GPL deixaria alguém hospedar um backend modificado e fechado
  (a GPL só obriga quem *distribui*); a seção 13 da AGPL obriga a oferecer a fonte a
  quem usa pela rede. O dono é o titular, então a troca antes da publicação não
  precisa de consentimento de terceiros.
- **Junto com a troca:** `CLA.md` (licença ampla ao mantenedor, inclusive para
  relicenciar; o contribuidor mantém o direito autoral) e `TRADEMARKS.md` (nome e
  logotipo fora da licença; forks precisam de nome próprio; marcas de patrocinadores
  não entram no código) nos dois repositórios, referenciados no `CONTRIBUTING.md`.
- **Compatibilidade:** nada piora. MIT/BSD/Apache-2.0, TikZJax e TeX GPL-3.0 (a
  seção 13 da GPL-3.0 permite combinar com AGPL-3.0) e a remoção de fundo, que já era
  AGPL. A pendência do `unkernel` (`GPL-2.0-only` vs. `or-later`) continua igual: o
  argumento de agregação vale do mesmo jeito.
- **Pendências novas:** (1) **link "Código-fonte"** na interface do site oficial —
  como titular o dono não é obrigado, mas a remoção de fundo e o código portado do
  `meutemplate` são AGPL, e o link deixa o exemplo certo para forks; (2) ativar o
  **CLA Assistant** quando os repositórios existirem no GitHub; (3) preencher no
  `CLA.md` o nome civil do mantenedor se for exigido pelo advogado; (4) depositar a
  marca no INPI.

## Decisão de licença (2026-11-29, dono do projeto) — substituída pela seção acima

O projeto (frontend e backend) será publicado sob **GPL-3.0-or-later** (`LICENSE` na raiz de cada repositório; campo `license` nos `package.json`). Consequências a tratar nos itens 4.2/4.3:

- **Compatível:** `tikzjax` (GPL-3.0), `remocao-fundo` (AGPL-3.0, mesmo dono), MIT, BSD, Apache-2.0.
- **Decidido manter, com pendência antes da publicação do site — `unkernel` (`GPL-2.0-only`):** o Linux/BusyBox rodam como programa separado dentro do WebAssembly (agregação), então a leitura é que não há conflito, desde que se ofereça o código-fonte correspondente. Antes de publicar, perguntar ao autor (`pithings/unkernel`) qual licença vale (`only` ou `or-later`) e registrar a resposta. Contexto original: GPL-2.0-only **não** pode ser combinada com GPL-3.0 num mesmo programa. O `THIRD-PARTY.md` do pacote diz `GPL-2.0-or-later` (compatível), mas o `package.json` diz `only`. Confirmar com o autor, ou carregá-lo como componente separado, ou remover o recurso de execução de código.
- **`gsap`:** removido no commit `2082e5d`; a pendência de licença própria deixou de existir.
- **`hyphenation.pt` / `hyphenation.en-us`:** licenças confirmadas (BSD-3-Clause e aviso Kuiken) e avisos incluídos no gerador.
- **Feito:** avisos de MIT/Apache/BSD mantidos, `NOTICE`/licenças ausentes do bundle de equações copiados e oferta de fonte correspondente registrada no `THIRD-PARTY-NOTICES.md`.

### Resultado da consulta às licenças pendentes (2026-11-29)

- **`hyphenation.pt`:** os padrões vêm de `hyph-pt.tex` (tex-hyphen, v1.4): © Pedro J. de Rezende, J. João Dias Almeida, Leonardo Araujo e Aline Benevides, licença **BSD-3-Clause** (texto no cabeçalho do arquivo). Compatível com GPL-3.0; incluir o aviso no arquivo de terceiros.
- **`hyphenation.en-us`:** padrões de `hyph-en-us.tex` (© Gerard D.C. Kuiken, 1990–2005): aviso permissivo ("cópia e distribuição permitidas, com ou sem modificação, sem royalties, preservando o aviso"). Compatível; incluir o aviso. Fonte: https://github.com/hyphenation/tex-hyphen.
- **`gsap`:** licença "Standard No Charge" da Webflow (vigente desde 30/04/2025): uso gratuito, inclusive comercial, **exceto** em ferramentas que permitam criar animações visuais sem código e concorram com a Webflow; Webflow pode rescindir e alterar os termos a qualquer momento; a licença não prevê redistribuição. É uma restrição de uso que a GPL-3.0 (seção 10) não aceita em código redistribuído, e a aba de animações do Nuwell cai numa zona cinzenta da cláusula "Prohibited Uses". **Recomendação: substituir o GSAP** (usado em `src/App.svelte` e `src/lib/slides/engine/{particles,core,preset-types,motion}.ts`). O GSAP foi removido no commit `2082e5d`, encerrando a pendência.

## Decisões de publicação (2026-11-29, dono do projeto)

- Repositórios no GitHub: **`nuwell`** (frontend/editor) e **`nuwell-backend`**, na **conta pessoal** do dono; começam **privados**.
- CI: **só `check` e `build`** (frontend) e lint/format (backend); testes seguem locais pelo limitador de memória.
- `gsap`: removido das dependências no commit `2082e5d`.

### Resolução das pendências 7–12 (2026-11-29, dono do projeto)

- **7 `unkernel`:** assumido sem problema; segue instalado. Se um dia for preciso, remove-se a dependência (`runCodeLanguages.ts`, `unkernelRuntime.ts`).
- **8 `figure-studio/comum` e `figure-studio/figura`:** código **autoral**, adaptado do `nuwell-frontend` legado do próprio dono (os cabeçalhos dos arquivos dizem "Adaptado/Portado de nuwell-frontend/src/lib/…"; autor dos commits: Equipe Nuwell). Não há cópia no `meutemplate` (conferido por nome e por hash). Licença: GPL-3.0-or-later, como o resto do projeto.
- **9 `remocao-fundo`:** o arquivo `vendor/background-removal.mjs` é o pacote **@imgly/background-removal** (IMG.LY GmbH), licenciado AGPL-3.0 (compatível com a GPL-3.0 do projeto). Ação: registrar o aviso de copyright da IMG.LY no `THIRD-PARTY-NOTICES.md` e manter o `LICENSE.md` AGPL da pasta.
- **10 modelo `isnet_fp16`:** mantido o download em tempo de execução de `staticimgly.com` (decisão do dono); o aviso (ISNET, MIT) fica no `THIRD-PARTY-NOTICES.md`.
- **11, 12, 15 fontes, SVGs `broken-image-*` e binários do TikZJax:** vêm todos do pacote npm **@rod2ik/tikzjax 1.6.0** (GPL-3.0-or-later), vendorizado sem mudança além do patch descrito em `public/vendor/tikzjax/NUWELL-PATCH.md`; a cobertura é a do `LICENSE` da pasta. As fontes/arquivos TeX derivados do TeX Live seguem as licenças próprias (GPL/LPPL) e entram no aviso de terceiros.

## Avisos gerados (item 4.2)

Em 2026-11-29 foi criado `THIRD-PARTY-NOTICES.md` na raiz, gerado por
`scripts/build/gerar-avisos-terceiros.mjs` a partir do `package-lock.json`
(entradas de produção, não `dev`), dos arquivos de licença em `node_modules/`
e dos componentes não-npm. O arquivo cobre as **43 entradas de produção**, os
componentes vendorizados e a seção **“TeX/fontes do TikZJax”** (245 `.gz` e 152
`.woff2`). O script tem modo `--check` (exit 1 se o arquivo estiver
desatualizado), e `scripts/gerar-avisos-terceiros.test.mjs` verifica a geração,
a cobertura de todos os pacotes de produção e o `--check`.

**Resolvido:**

- **3 — avisos incompletos do motor de equações:** o aviso agora cobre MathJax,
  KaTeX, mhchemparser, `mathjs/NOTICE` e as transitivas; `scripts/build-equation-engine.mjs`
  copia `mathjax-full/LICENSE`, `katex/LICENSE`, `mhchemparser/LICENSE.txt` e
  `mathjs/NOTICE` para `src/lib/block-studio/equacao/graficos/`.
- **4 — licenças do motor no artefato:** os arquivos faltantes foram copiados
  para o diretório versionado de saída (`MATHJAX-FULL-LICENSE.txt`,
  `KATEX-LICENSE.txt`, `MHCHEMPARSER-LICENSE.txt`, `MATHJS-NOTICE.txt`) e o
  build passa a copiá-los; a presença em um `dist/` gerado não foi verificada
  porque não há `dist/` no workspace.
- **6 — hyphenation.en-us/pt:** o mapa explícito do gerador registra
  `hyphenation.pt` como BSD-3-Clause (© Pedro J. de Rezende, J. João Dias
  Almeida, Leonardo Araujo, Aline Benevides) e `hyphenation.en-us` com o aviso
  permissivo de Gerard D.C. Kuiken (© 1990, 2004, 2005), com os textos completos.
- **9 — remoção de fundo sem titularidade explícita:** `THIRD-PARTY-NOTICES.md`
  registra `@imgly/background-removal` 1.7.0, © IMG.LY GmbH, AGPL-3.0, e mantém
  o `LICENSE.md` da pasta.
- **10 — modelo isnet_fp16:** o modelo é listado como ISNET MIT, com a URL de
  download em `staticimgly.com` e a observação de que não há cópia local; o
  `ThirdPartyLicenses.json` é a base da lista de componentes.
- **17 — pacotes npm sem arquivo de licença:** `javascript-natural-sort`,
  `seedrandom`, `mj-context-menu`, `hyphenation.pt` e `hyphenation.en-us`
  têm licença e texto no mapa explícito; os demais pacotes usam o arquivo do
  próprio tarball. O texto de `fsevents` 2.3.2 permanece no mapa, mas não é
  aplicado porque não há entrada de produção.
- **19 — `xmlhttprequest-ssl` sem campo SPDX:** o gerador lê o campo legado
  `licenses` e normaliza para MIT, usando o `LICENSE` do pacote.
- **2 — autor/licença do motor de equações:** `provenance.json` passou a ter
  `autor`, `licenca` e `origem_detalhe`; o README lista exatamente as 7
  licenças/avisos copiados pelo build.
- **13 — TeX GPL/LPPL:** o gerador inventaria os 245 `.gz` por cabeçalho e a
  seção TeX/fontes transcreve o aviso LPPL resumido (com link oficial), o GPL e
  os textos integrais referenciados. Os textos completos ficam centralizados no
  `THIRD-PARTY-NOTICES.md`, não em `tex_files/`.
- **14 — AMS e sem cabeçalho:** o aviso AMS real foi transcrito; os 8 `.tfm` e
  22 `.sty`/`.tex` sem cabeçalho estão listados e marcados como não verificados.
- **16 — decodificadores:** Draco **1.5.6** (build glTF) e Basis Universal
  **v1.50**, com os 5 SHA-256 em `public/decoders/draco/VERSAO.md` e
  `public/decoders/basis/VERSAO.md`; conferidos contra `three@0.186.1`.
- **18 — `fsevents`:** o lock não tem entrada de produção; só
  `node_modules/fsevents` 2.3.3, `dev`/`optional`.
- **20 — `provenance.json` do TikZ:** os 3 `upstream_sha256` **conferem** com o
  commit `22d0a4d92593f49db0c1840714b285671b852bf1` (clone raso com rede).

**Permanece não verificado:**

- **4 —** a presença dos arquivos de licença em um `dist/` gerado; não há `dist/`
  no workspace.
- **11 —** a licença individual das fontes Computer Modern e AMS/Euler nos
  binários `.woff2`/`.tfm`; a origem no pacote `@rod2ik/tikzjax` 1.6.0 está
  registrada.
- **14 —** a classificação de licença dos 30 arquivos TeX sem cabeçalho.
- **2 —** um commit/tag do `nuwell-frontend` legado; o repositório de origem não
  está disponível para fixar um commit.
