# Bloco de código: lógica reaproveitada

## Atividades

`atividades/studentTypingEngine.ts` e `atividades/codeReconstructionEngine.ts`
são cópias dos arquivos de mesmo nome de `nuwell-frontend/src/lib`, sem mudança
de lógica. Não importam o projeto irmão nem React/Zustand. Os casos originais
foram portados para `scripts/codigo-motores.test.mjs` usando `node:test`.
Isso prepara a integração; copiar motores não conecta uma atividade ao backend.

## Edição livre (rascunho colaborativo)

`draft/controladorDraftCodigo.svelte.ts` concentra o estado do rascunho usado
pelo aluno (`aluno/FreeCodeActivityView.svelte`) e pelo professor
(`TeacherDraftPanel.svelte`, dentro do `CodeActivityMonitor`). Ele agrupa a
digitação em debounce curto, mantém no máximo um PATCH em voo, usa a revisão
devolvida pelo servidor e, em conflito, recarrega a versão remota sem apagar o
texto local. A persistência é sempre do backend (`/draft` e evento
`code:draft:changed`); não há armazenamento local simulando o servidor.

A UI entra em cena quando a atividade tem `mode: 'free'` (ou `kind:
'code.free'`). O menu do bloco de código, no palco e na apresentação, oferece
“Iniciar edição livre”: o pedido leva `mode: 'free'`, usa o código do bloco como
`sourceCode` inicial e conta `totalLines` pelas linhas da fonte, sem passar pelo
motor de digitação guiada. Ao abrir, o aluno reporta apenas presença (progresso
zerado), para o monitor listar quem entrou sem simular avanço guiado.

### Autoria visual (fundo suave)

`draft/autoriaCodigo.ts` calcula autoria por token e `draft/EditorCodigoAutoria.svelte`
desenha um `pre` espelhado, `aria-hidden` e sem eventos de ponteiro, atrás do
`textarea` editável. O `textarea` continua sendo a fonte da verdade: foco, caret,
seleção, fonte, `tab-size` e rolagem são dele; o `pre` só acompanha
`scrollLeft`/`scrollTop`. O texto entra como texto DOM (nunca `{@html}`). A
legenda compacta `LegendaAutoria.svelte` identifica **Professor** (azul suave,
`#294c9a`/`#eaf0ff`) e **Aluno** (verde suave, `#08654f`/`#e1f5ec`).

Estados suportados nesta sessão:

- GET inicial: documento aberto **sem marca** — o servidor não envia histórico.
- Aluno ou professor altera tokens: os tokens alterados recebem a cor do autor;
  tokens inalterados preservam a marca anterior.
- `assumir`/`devolver`/entrega sem mudança de código: as marcas não mudam.
- Troca de aluno: o estado de autoria é resetado antes de carregar o novo
  documento; nenhuma marca do aluno anterior é herdada.
- A digitação local também mantém o overlay alinhado durante o debounce; o
  documento confirmado e os eventos realtime reconciliam as marcas.

Limitação conhecida: a autoria **não é persistida pelo servidor**. Ao recarregar
ou reabrir um documento cujo texto mudou fora dos eventos observados nesta
sessão, as marcas são reiniciadas em vez de atribuir as diferenças a um autor.
Reconexão que só reenvia o mesmo texto preserva as marcas; uma versão remota
diferente carregada pelo GET começa sem marca. Não há promessa de histórico
entre abas, recarregamentos ou participantes.

Verificação pura: `npm test -- scripts/autoria-codigo.test.mjs`.

O backend aceita `free` em `CodeActivityModeSchema` e
`StartCodeActivitySchema`, e o contrato do frontend foi sincronizado a partir
dele. Nos modos guiados, o painel do professor fica recolhido e a digitação
continua usando `TypingActivityView`.

## Execução local

A pasta `execucao` reaproveita do frontend antigo os modelos de saída, detector
de stdin, linguagens, Worker JavaScript e runtime C/picoc. Adaptações locais:

- Supervisor comum com timeout de 3 segundos, AbortSignal e Worker novo por execução.
- Saída limitada a 65.536 caracteres e encerramento do Worker após qualquer resultado.
- JavaScript permite `await` e captura stdout/erros; não avalia código na thread da UI.
- C usa o interpretador picoc e seu bundle com factory exposto (ver `execucao/vendor/README.md`).
- O dispatcher não importa provedores remotos e não fornece fallback remoto aos runtimes.
- TypeScript não é tratado como JavaScript: o runtime não remove tipos.
- Python permanece indisponível até portar Pyodide para Worker supervisionado.
  A referência antiga executava Python na thread principal, sem cancelamento.
- Código dependente de stdin continua recusado. Não há terminal interativo.

`src/lib/block-studio/executarCodigo.ts` carrega o dispatcher sob demanda;
`executarCodigoDoBloco` devolve o resultado estruturado e `avaliarCodigo`
formata os blocos para a saída textual do estúdio. Um programa sem stdout
mostra “Execução concluída sem saída”; expressões isoladas não imprimem seu
valor automaticamente. Use `console.log` em JavaScript ou `printf` em C.

Worker separa execução da UI e permite interromper laços infinitos, mas não
constitui uma sandbox de segurança para código hostil. Não expor execução
remota ou declarar isolamento de origem sem infraestrutura própria.

Verificação: `npm test -- scripts/codigo-motores.test.mjs scripts/executarCodigo.test.mjs`.
Os testes de execução usam o programa real do Worker JavaScript em threads Node
com adaptação de transporte; o carregamento dos Workers/assets pelo navegador
precisa também da validação de integração no navegador.

## Extensões e inserção em lote

`codigoExtensoes.ts` é o mapa canônico de extensões de código (inclui `.jl`,
`.tsx`, `.cts`, `.lua`, `.kt` e `.swift`). O bloco de código, o importador do
navegador e o dashboard leem esse mapa; não duplique listas de extensões nesses
módulos. `.txt` continua sendo texto simples (`linguagem: ''`).

`loteCodigo.ts` gera slides a partir dos arquivos já lidos: um slide por
arquivo, divisão por marcadores (`# --- Título`, `// --- Título`,
`-- --- Título`) ou dois arquivos lado a lado numa grade de duas colunas.
`temas.ts` centraliza as paletas de código usadas pelo estúdio e pelo lote.

A janela `ImportarCodigoLoteDialog.svelte` lê arquivos, `.zip` (fflate) e pastas
(`webkitdirectory`), mantém a fila editável e chama `gerarSlidesCodigo`. No
editor, a inserção é uma única transação (`insert-slide`) e portanto um único
passo de desfazer; no dashboard, o callback `oncriar` grava a apresentação.
Verificação: `npm test -- scripts/codigo-lote.test.mjs`.
