# Bloco de código: lógica reaproveitada

## Atividades

`atividades/studentTypingEngine.ts` e `atividades/codeReconstructionEngine.ts`
são cópias dos arquivos de mesmo nome de `nuwell-frontend/src/lib`, sem mudança
de lógica. Não importam o projeto irmão nem React/Zustand. Os casos originais
foram portados para `scripts/codigo-motores.test.mjs` usando `node:test`.
Isso prepara a integração; copiar motores não conecta uma atividade ao backend.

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
