# Encaixe do conteúdo no bloco

Regra de produto (definida pelo mantenedor em 2026-11-29): **quando o conteúdo é grande demais
para o bloco que o contém, ele satura**, isto é, encolhe até o máximo que consegue para caber.

Isso depende da opção global **"altura acompanha o conteúdo"** (`contentScale.alturaAcompanha`,
em Configurações):

| Opção | O que acontece com texto longo |
|---|---|
| **Desligada** (altura fixa) | o bloco satura: o texto encolhe (CSS `zoom` aplicado por `limitarConteudo`) até caber no slide |
| **Ligada** (padrão atual) | o slide cresce ou rola; o texto mantém o tamanho |

Implementação: `src/lib/actions/limitarConteudo.ts` e `src/lib/actions/encaixe/`.
Prova: `scripts/tipografia-browser.test.mjs` verifica as duas metades da regra (sem encolher com a
opção ligada; encolhe e cabe no slide com a opção desligada).
