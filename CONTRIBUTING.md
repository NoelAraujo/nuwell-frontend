# Como contribuir

> Antes de propor uma mudança, leia a [visão do projeto](docs/guias/VISAO.md): ela é o critério para decidir o que entra. Ao abrir uma issue ou PR, diga a qual princípio a mudança serve.

Obrigado por querer ajudar. Este projeto é licenciado sob **AGPL-3.0-or-later** ([LICENSE](LICENSE)). Antes do primeiro pull request, leia e aceite o [Acordo de Licença de Contribuição (CLA)](docs/legal/CLA.md): você continua dono do que escreveu e dá ao mantenedor permissão para também licenciar o código sob outros termos. O nome e o logotipo do Nuwell seguem a [política de marca](docs/legal/TRADEMARKS.md).

## Antes de começar

- Node ≥ 24 (`.nvmrc`), instalação pelo lockfile: `npm ci`.
- Leia o [README](README.md), o [padrão de código](docs/guias/PADRAO-DE-CODIGO.md) e [docs/guias/TESTES-E-MEMORIA.md](docs/guias/TESTES-E-MEMORIA.md).

## Testes: limite de memória obrigatório

Rode **sempre** pelo limitador: `npm test -- scripts/testes/arquivo.test.mjs` ou `./scripts/teste-memoria-limitada.sh <comando>`. Nunca use `node --test` direto nem aumente o teto de 4 GiB. A suíte inteira ainda não cabe no teto: rode por grupos, um de cada vez.

## Fluxo

1. Abra uma issue descrevendo o problema ou a ideia antes de mudanças grandes.
2. Um PR, um objetivo. Comportamento, refatoração e formatação em massa vão em PRs separados. **Não reformate o legado.**
3. Antes de abrir o PR: `npm run check` e os testes do escopo; `npx eslint <arquivos>` e `npx prettier --check <arquivos>` nos arquivos que você tocou. Código novo não acrescenta erros de lint.
4. Bug corrigido ganha teste de regressão. Fixtures pequenas, sintéticas e sem dados pessoais (veja [test-fixtures/README.md](test-fixtures/README.md)).
5. Mensagens de commit em português, no formato `tipo(escopo): resumo`.

## Decks e conteúdo

Edite `deck.ndjson` sempre pelo `nuwell.py` (veja `examples/tour-nuwell/`). Não envie mídia ou texto de terceiros sem licença compatível com a AGPL-3.0; registre a origem.

## Contratos

`deck.ndjson`, a API e o motor de equações são contratos públicos: mudança incompatível exige versão, plano de migração e fixtures de compatibilidade.

## Segurança

Vulnerabilidades: veja [SECURITY.md](SECURITY.md); não use issues públicas.
