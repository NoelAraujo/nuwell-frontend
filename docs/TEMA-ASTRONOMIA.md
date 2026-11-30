# Tema dos exemplos: astronomia (decisão do dono, 2026-11-29)

Todos os decks de exemplo (demo do app, `aula-exemplo/` do backend e fixtures do frontend) contam **uma história só**, para que um parser, uma fixture e a demo falem do mesmo assunto e os dados batam entre formatos.

**Série: "Do Sistema Solar às Leis de Kepler"** — aulas curtas de astronomia introdutória (ensino médio/início da graduação).

## Regras

1. **Texto 100 % autoral** em pt-BR, escrito para este projeto. Fatos astronômicos (raios, períodos, massas) não têm direito autoral; frases, tabelas e figuras de outras obras **não** entram.
2. **Imagens: só domínio público da NASA** (lista abaixo), com crédito. Nada de imagens de outras agências ou de bancos de imagens. Mídia de teste que não precise ser uma foto real pode ser gerada por script (retângulo, estrelas aleatórias).
3. Reduzir imagens (≤ 1280 px, JPEG qualidade ~80) e manter o **menor caso útil** por fixture.
4. Nomes de arquivo pelo comportamento/assunto: `kepler`, `orbitas`, `planetas`, etc.; sem nomes de pessoas, marcas ou personagens.
5. Cada deck/fixture cita a origem das figuras em `CREDITOS.md` da pasta.

## Dados compartilhados (usar os mesmos números em todos os formatos)

| Planeta | a (UA) | Período (anos) | Excentricidade | Raio (km) | Massa (10²⁴ kg) |
| --- | ---: | ---: | ---: | ---: | ---: |
| Mercúrio | 0,387 | 0,241 | 0,206 | 2440 | 0,330 |
| Vênus | 0,723 | 0,615 | 0,007 | 6052 | 4,87 |
| Terra | 1,000 | 1,000 | 0,017 | 6371 | 5,97 |
| Marte | 1,524 | 1,881 | 0,093 | 3390 | 0,642 |
| Júpiter | 5,203 | 11,86 | 0,049 | 69911 | 1898 |
| Saturno | 9,537 | 29,45 | 0,057 | 58232 | 568 |

Constantes: 1 UA = 1,496·10⁸ km; G = 6,674·10⁻¹¹ N·m²/kg²; massa do Sol = 1,989·10³⁰ kg.
Equações recorrentes: 3ª lei de Kepler `T² = a³` (T em anos, a em UA); equação de Kepler `M = E − e·sin E`; gravitação `F = G·m₁·m₂/r²`; velocidade vis-viva `v² = GM(2/r − 1/a)`.

## Mapa formato → conteúdo

Estrutura de pastas do backend `aula-exemplo/` mantida (os testes e goldens dependem dos caminhos); só o conteúdo muda.

| Pasta / arquivo atual | Novo conteúdo |
| --- | --- |
| `aula-01-hello-world/` (julia, python, cpp, sql, go) | "Olá, Universo": cada linguagem calcula/mostra o período de um planeta por Kepler (`T = a**1.5`) ou lista os 6 planetas (SQL: `SELECT` na tabela de planetas) |
| `aula-02-divisao-de-slides/` | divisão de slides com `---`/`--`: "Estrutura do Sistema Solar" (Sol → planetas → pequenos corpos); imagem: `sol.jpg` |
| `aula-03-quiz-interativo/` | quiz: constelações, ordem dos planetas, 3ª lei de Kepler |
| `aula-04-resposta-aberta/` | resposta aberta: "Por que a Lua parece maior perto do horizonte?" |
| `aula-05-powerpoint/` (`.pptx`) | PPTX sintético mínimo gerado por script: capa, tabela de planetas, imagem `marte.jpg` |
| `aula-06-reveal/` | reveal.js: ciclo de vida das estrelas; relatório de uma missão fictícia sem marcas |
| `aula-08-beamer-latex/arquivo simples/` | Beamer: "Leis de Kepler" (equações, 2 figuras `terra.jpg`/`marte.jpg`, bib com 2 referências autorais/de domínio público) |
| `aula-08-beamer-latex/arquivo composto/` | Beamer composto (capítulos + imagens `jupiter.jpg`, `saturno.jpg`, `orion.jpg`) com `\input`, tabela, timeline, TikZ de órbita elíptica, código, referências |
| `aula-09-jupyter-notebook/` | notebook que plota órbitas elípticas (matplotlib → imagem em output) e lê `planetas.csv`; asset `coracao.png` vira `orbita.png` gerada pelo próprio notebook |
| `aula-10-figuras-com-legenda/` (beamer, markdown, reveal) | figuras com legenda numerada e `\cite`: `terra.jpg`, `lua.jpg` |
| `aula-11-matrizes-operacoes/` | matrizes de rotação (mudança de referencial celeste), determinante, eliminação gaussiana (sistema de 3 incógnitas de uma órbita), Simplex (plano de observação) |
| `aula-12-edos-varias/` | EDOs: movimento orbital (2 corpos), pêndulo/oscilador; campo de fase |
| `aula-13-tabelas/` | tabelas de planetas (`planetas.csv`), velocidade de queda livre em cada planeta (`g` por planeta) |
| `aula-14-newton-raphson/` | Newton-Raphson para resolver a equação de Kepler `M = E − e sin E` |
| `aula-15-exercicios-fisica-passo-a-passo/` | exercícios resolvidos: 3ª lei, velocidade orbital, força gravitacional, velocidade de escape |
| `aula-16-clock-cronometro/` | relógio/cronômetro: contagem para um eclipse fictício, tempo de órbita da ISS |
| `aula-17-mermaid/` | diagramas: ciclo de vida de uma estrela, hierarquia do Sistema Solar |
| `aula-99-vf-teste/` | campo vetorial gravitacional de duas massas |
| `aula-pgfplots-test/` | pgfplots: órbita e curva `T² × a³` |

Frontend: `test-fixtures/corpus-importacao/*` segue o mesmo tema (beamer-simples = "Leis de Kepler"; figuras-legenda-* = Terra/Lua; tabelas = planetas; fisica-passo-a-passo = exercícios de gravitação). `test-fixtures/beamer/composto-zips.zip` fica como está (sintético). A demo `examples/tour-nuwell/` é refeita como **"Tour do Nuwell: Sistema Solar"**, mantendo os mesmos tipos de bloco (dinâmico, lista, texto, caixa, equação, citação, tabela+gráfico, indicador, timeline, código, quiz) e usando as imagens abaixo.

## Imagens (domínio público, NASA) — staging em `.ws/astro-assets/`

| arquivo | NASA ID | título | crédito | data | página |
| --- | --- | --- | --- | --- | --- |
| `terra.jpg` | PIA18033 | Earth | NASA | 2012-01-30 | https://images.nasa.gov/details/PIA18033 |
| `lua.jpg` | KSC-20240819-PH-JBS01_0022 | Full Blue Moon | NASA/Ben Smegelsky | 2024-08-19 | https://images.nasa.gov/details/KSC-20240819-PH-JBS01_0022 |
| `marte.jpg` | PIA24173 | Curiosity's Selfie at 'Mary Anning' | NASA/JPL-Caltech/MSSS | 2020-11-12 | https://images.nasa.gov/details/PIA24173 |
| `jupiter.jpg` | PIA21772 | Close-up of Jupiter's Great Red Spot | NASA/JPL-Caltech/SwRI/MSSS (conferir) | 2017-07-12 | https://images.nasa.gov/details/PIA21772 |
| `saturno.jpg` | PIA06193 | The Greatest Saturn Portrait...Yet | NASA/JPL/Space Science Institute | 2005-02-24 | https://images.nasa.gov/details/PIA06193 |
| `orion.jpg` | PIA04227 | Orion Nebula and Bow Shock | NASA and the Hubble Heritage Team (STScI/AURA) | 1999-12-02 | https://images.nasa.gov/details/PIA04227 |
| `andromeda.jpg` | PIA04921 | Andromeda Galaxy | NASA/JPL-Caltech | 2003-12-10 | https://images.nasa.gov/details/PIA04921 |
| `sol.jpg` | PIA26681 | Image of Sun from SDO | NASA/GSFC/SDO | 2025-09-15 | https://images.nasa.gov/details/PIA26681 |

Termos: material produzido pela NASA em geral não tem copyright; **não** pode sugerir endosso da NASA nem usar logotipo/insígnia. Conferir em cada página se há crédito de terceiros (ex.: Hubble Heritage/STScI e MSSS são parceiros operacionais; a política de mídia da NASA os trata como material NASA). Registrar a conferência em `CREDITOS.md`.

## Critérios de aceite

- Backend: `npx vitest run` verde; contagens "anti-suíte-vazia" dos `parser-snapshots*.spec.js` atualizadas para os novos números e goldens regenerados pelo script existente (`golden-fixtures.mjs`), revisados por diff.
- Frontend: `npm test` dos grupos de importação/Beamer verde; `repro:parse-to-editor:sweep` quando houver fixtures de cada tipo.
- Demo: `examples/tour-nuwell/deck.ndjson` validado pelo `nuwell.py conferir`, abre no app e carrega no build.
- Varredura: nenhum nome de pessoa, marca, personagem ou caminho local nos arquivos; todo asset tem linha em `CREDITOS.md`.
