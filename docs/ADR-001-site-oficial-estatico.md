# ADR-001 — Site oficial: estático, projetos no navegador

Status: aceita em 2026-11-29 (decisão do usuário). Item 1.8 do plano.

## Contexto
`npm run serve:local` (`scripts/servir.mts`) monta `vite/projetos.ts`, `workspace.ts`, `servico.ts`, `importacao.ts`, `pdf.ts`, `arquivos-agente.ts` e `instrucoes-agente.ts`. Esses módulos gravam projetos em disco, abrem o seletor de pastas do SO, rodam Chrome headless para PDF e não têm autenticação nem isolamento por usuário. Não podem ficar públicos.

## Decisão
1. **Projetos:** ficam no navegador do usuário (IndexedDB/OPFS), com exportar/importar arquivo como backup e portabilidade. O backend não guarda projetos.
2. **Endpoints:** nenhum de `servico.ts`/`projetos.ts`/`workspace.ts` existe no site público. Ficam restritos ao uso local (`serve:local`, dev, agentes via `/api/sincronizar`).
3. **Execução:** o site é **estático** (build com `.br`), servido no Railway por um servidor de arquivos estáticos com cabeçalhos COOP/COEP/CORP, SPA fallback e kill-switch do service worker legado.
4. **Importação e PDF:** rodam no navegador (importador Beamer em módulo do cliente; PDF por impressão do navegador ou exportação equivalente). O backend segue só com atividades ao vivo e autenticação do professor.

## Consequências
- Sem sincronização entre dispositivos e sem recuperação server-side; backup é responsabilidade do usuário (UI de exportação com aviso).
- Superfície de ataque do frontend público reduzida a arquivos estáticos; auditoria de rotas do 5.x passa a ser só do backend.
- Trabalho novo antes do corte: (a) camada de armazenamento no navegador substituindo `/api/projetos*`, (b) importador Beamer sem `vite/importacao.ts`, (c) PDF no cliente, (d) migração de `projetos/` locais para o navegador (exportar/importar). Entram nas etapas 4.x/5.x e em 1.9 (paridade).
- `vite/*.ts` de serviço ficam fora do corte público (lista de inclusão 4.3) e documentados como ferramenta local no README (2.6).
- Dados: com a troca de origem para nuwell.studio, localStorage/IndexedDB do domínio antigo não migram sozinhos; ver 5.3/5.6.
