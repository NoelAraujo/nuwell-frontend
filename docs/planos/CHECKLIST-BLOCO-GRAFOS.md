# Integração do bloco Grafos no Nuwell

**Objetivo de aula.** Inserir um grafo no slide, editá-lo no estúdio ou pelo terminal e comparar BFS com Dijkstra durante a apresentação. Fechar o projeto e reabri-lo deve preservar a rede, o enquadramento e o ponto inicial da demonstração.

**Decisão de arquitetura.** Grafos será um bloco nativo independente, com identificador proposto `grafos`. A integração pode avançar antes do Formas 3D. O núcleo de dados e algoritmos deve poder alimentar tanto o bloco quanto um componente de uma cena futura. Manter Three.js e as dependências existentes.

## Estado da implementação

O bloco nativo `grafos` foi ampliado com paridade funcional em relação ao protótipo independente e integração completa ao editor Nuwell:

- **Núcleo puro reutilizável (`src/lib/grafos/`)**: `tipos.ts`, `algoritmos.ts`, `geradores.ts`, `layouts.ts` e `texto.ts` rodam em Node sem DOM ou WebGL, preparados para reuso futuro pelo Formas 3D (Etapa 10).
- **Motor Three.js (`src/lib/blocos/grafos/motor3d.ts`)**: usa o Three.js existente compartilhando o único `WebGLRenderer` do app (`obterRenderizadorTikz`), copiando para canvas 2D local sem abrir contextos extras em slides ocultos ou miniaturas. Suporta alternância instantânea 2D/3D preservando Z e câmera 3D, órbita, zoom, deslocamento, enquadramento, seleção simples/múltipla/por caixa, arraste, conexão direta e menu contextual. Também exporta `construirGrupoGrafo` em coordenadas locais para composição futura.
- **Fallback estático (`src/lib/blocos/grafos/svg.ts`)**: usado automaticamente em miniaturas, slides ocultos, impressão/PDF, exportação HTML estática e ambientes sem WebGL, com escape seguro de HTML/Unicode e sinais visuais adicionais à cor para origem/destino.
- **Estúdio visual em 3 modos (`src/lib/block-studio/grafos/` + `GrafosEstudio.svelte`)**: palco Three.js interativo (`GrafosPalco.svelte`) e painel contextual com **Construir** (Grafo, Matriz de adjacência, Lista de adjacência, Código DSL/JSON/NDJSON v1 e 11 Geradores parametrizados + 6 layouts espaciais), **Explorar** (profundidade, ocultar/atenuar exterior, distâncias, separação de grupos, níveis BFS, histograma de graus) e **Demonstrar** (reproduzir/pausar/avançar/retroceder/reiniciar, velocidade, linha do tempo, explicação, fronteira, pseudocódigo destacado, tabela de distâncias/predecessores e comparação entre algoritmos). Desfazer/refazer e atalhos (`F`, `Delete`, `Ctrl+D`, `Ctrl+Z`, `Ctrl+Y`/`Ctrl+Shift+Z`, `Esc`) integrados.
- **Apresentação (`src/lib/blocos/grafos/Grafos.svelte`)**: barra didática transitória na apresentação (não suja o deck salvo), para ao sair do slide, suporta múltiplos grafos independentes no mesmo slide e avanço opcional por clique (`porEtapas`).
- **CLI offline e paridade (`vite/templates/nuwell.py` + `SKILL.md`)**: `nuwell.py grafo` cobre importação/exportação v1, inspeção, geração dos 11 modelos parametrizados offline, layouts espaciais, adição/edição/remoção/renomeação de vértices e arestas, estilos, câmera 2D/3D, demonstração e `--simular`, preservando revisão, trava, backup e gravação atômica.

**Verificação** — `npm run check` (0 erros, 0 avisos; `check:layers`, `check:skeleton`, `check:content-scale`, `check:janelas`) e `TEST_CONCURRENCY=1 npm test -- scripts/grafos.test.mjs scripts/grafos-browser.test.mjs scripts/nuwell-offline.test.mjs` (17/17 testes passando, incluindo 15.227 variantes de mutação do corpus).

## Ordem de entrega

| Marco | Resultado observável | Etapas |
| --- | --- | --- |
| Primeira entrega de ponta a ponta | Criar pelo terminal, abrir um slide com a rede, salvar e reabrir sem perdas | 1 a 4 |
| Edição visual | Inserir pelo menu e editar no estúdio sem depender do protótipo | 5 e 6 |
| Aula interativa | Explorar a rede e controlar a demonstração dentro do slide | 7 |
| Publicação | Reabrir, compartilhar e exportar a aula com resultado previsível | 8 e 9 |
| Composição futura | Reutilizar um grafo dentro do Formas 3D | 10, independente do lançamento |

## 1. Delimitar o núcleo e proteger o comportamento atual

- [ ] Conferir a disponibilidade do código do protótipo antes de migrar. Na criação deste plano, o Git não rastreava arquivos em `mockups/formas-3d/grafos/`. Levar o código necessário e os exemplos de teste para caminhos versionados. Garantir que uma cópia limpa do repositório funcione.
- [ ] Registrar como referência os resultados de `verificar.mjs`, `verificar-cli.mjs` e `exemplo.ndjson`. Preservar o protótipo utilizável durante a migração.
- [x] Portar os módulos por responsabilidade para TypeScript. Usar exportações explícitas, dados de entrada validados e instâncias independentes. Eliminar dependências de `window.lib3`, IDs globais de DOM e scripts do mockup no código de produção.
- [x] Separar os dados persistentes, os cálculos puros, a reprodução transitória, a renderização e o estúdio. O modelo e os algoritmos precisam rodar em Node sem DOM ou WebGL.
- [x] Definir a fronteira entre `src/lib/grafos/` para funções reutilizáveis e `src/lib/blocos/grafos/` para contrato e integração com o Nuwell, respeitando as regras de importação do projeto.

| Referência local do protótipo | Responsabilidade a migrar |
| --- | --- |
| `document.js`, `graph-text.js` | Formato avulso, validação e leitura de texto |
| `generators.js`, `examples.js`, `layout.js` | Modelos, exemplos e posições |
| `algorithms.js`, `lesson-steps.js` | Algoritmos e sequência de passos reversíveis |
| `scene.js` | Desenho, seleção, câmeras, projeções e descarte de recursos |
| `app.js`, `data.js`, `lesson.js` | Comandos de edição, inspeção, matriz e controles da aula |
| `grafos.mjs`, `files.js`, `preview.mjs` | Referência de comandos e intercâmbio. No deck, usar a gravação e o monitoramento do Nuwell |

## 2. Contrato persistente e codec do deck

- [x] Definir `DadosGrafos`, valores iniciais, normalização, remoção de padrões e validação em `src/lib/blocos/grafos/modelo.ts` e `esquema.ts`. Criar objetos independentes a cada inserção. Aceitar rede vazia.
- [x] Separar ID estável e rótulo editável. Definir IDs locais ao bloco e migrar os nomes usados como identificadores no formato avulso v1. Preservar referências ao renomear, excluir, duplicar e reordenar.
- [x] Persistir vértices com coordenadas XYZ, grupos, forma, tamanho, cor, rótulo e fixação. Persistir arestas com extremos, peso, cor e rótulo. Registrar direção da rede e visibilidade dos pesos.
- [x] Persistir projeção, câmera, enquadramento, modo inicial, origem, destino, algoritmo, passo, velocidade e opções de exploração. Decidir quais escolhas de apresentação pertencem ao bloco e quais são preferências do editor.
- [x] Salvar posições finais inclusive em geradores aleatórios. Reabrir sem sortear a rede. Excluir do arquivo malhas, índices de vizinhança, filas, distâncias calculadas, temporizadores, foco e histórico de desfazer.
- [x] Preservar inicialmente o limite de 64 vértices do protótipo. Validar números finitos, IDs únicos, extremos existentes, laços, duplicatas, direções opostas e limites de propriedades. Distinguir custo zero de ausência de ligação. Permitir peso negativo no modelo e explicar a restrição ao executar Dijkstra.
- [x] Registrar o tipo e a associação de dados em `src/lib/types.ts`. Adicionar fábrica, nome, descrição, traduções e capacidade de sangria em `src/lib/deck/catalogo.ts`. Controlar a exposição no menu até existir edição funcional.
- [x] Integrar `src/lib/deck/ndjson.ts` e `src/lib/deck/esquema.ts`. Usar uma linha de bloco com `i`, `T` igual a `grafos`, `d` e `aparencia` opcional. Conferir a limpeza de campos comuns, em especial `animacao`, na leitura.
- [x] Converter o NDJSON avulso de várias linhas para os dados de um único bloco e vice-versa. Definir como tratar campos incompatíveis, versões desconhecidas e perdas. O deck precisa funcionar sem o arquivo avulso original.
- [x] Testar ida e volta, dados inválidos com localização do erro, repetição de salvamento sem diferenças e leitura de decks antigos sem grafos.

## 3. CLI, validação offline e atualização da prévia

- [x] Definir a interface de comandos de grafos em `vite/templates/nuwell.py`. Endereçar slide e bloco por ID e demonstrar dois grafos no mesmo slide. Reusar comandos existentes do deck quando bastarem.
- [x] Cobrir criação, inspeção, edição de vértices e arestas, renomeação, remoção, disposição, estilos, câmera 2D/3D e configuração do algoritmo. Incluir importação e exportação do formato avulso.
- [x] Garantir que as operações documentadas como offline funcionem no pacote distribuído com o projeto. Identificar explicitamente qualquer cálculo que ainda precise do editor ou de Node.
- [x] Integrar o esquema gerado em `deck.schema.json` e conferir as regras semânticas nas funções `erro_*` do Python. Comparar o aceite e a rejeição do mesmo documento em TypeScript e Python em `scripts/nuwell-offline.test.mjs`.
- [ ] Criar e editar `deck.ndjson` sempre via `nuwell.py`. Preservar revisão de base, trava, backup, gravação atômica e erros sem gravação. Validar também o caminho com `--servidor`.
- [ ] Testar o monitor existente em `vite/monitorFonte.ts`. Alterar um peso no terminal com a apresentação aberta. Preservar o slide ativo e tratar conflito com edição local pendente sem sobrescrever trabalho.
- [x] Documentar exemplos reais de comandos no pacote do projeto, em `vite/templates/SKILL.md` e nas instruções pertinentes de `vite/instrucoes-agente.ts`.

## 4. Primeiro grafo renderizado no slide

- [x] Implementar `Grafos.svelte` e conectá-lo a `src/lib/components/DeckSlide.svelte`. Conferir `SlideStage.svelte`, `deckSlideClasses.ts` e `src/lib/deck/grade.ts` para encaixe, redimensionamento e comportamento em grades.
- [x] Carregar o renderizador sob demanda com o Three.js já usado pelo projeto. Não carregar outra cópia de Three.js ou o pacote `vendor/offline.js` do mockup.
- [x] Garantir isolamento entre blocos, inclusive com IDs internos repetidos em grafos distintos. Remover ouvintes, observadores, animações, geometrias e materiais ao desmontar.
- [x] Exibir vértices, nomes, conexões, setas, custos e destaques nas duas projeções. Conferir arestas em sentidos opostos e rótulos sobrepostos.
- [x] Verificar tema claro e escuro, projeção em tela cheia, slide com rolagem, miniatura e ausência de WebGL. Oferecer representação estática e descrição textual quando a interação não estiver disponível.

**Aceite da primeira entrega.** Criar pelo terminal um slide com texto e grafo. Reabrir no editor sem o mockup. Mudar apenas um peso pelo terminal, conferir a atualização visual e comparar os itens do deck. O outro bloco precisa permanecer idêntico.

## 5. Inserção e estúdio visual

- [x] Integrar o menu de inserção, ícone, duplicação, cópia, remoção e ferramentas rápidas. Conferir `src/lib/estrutura/{insercao.ts,estrutura.ts,IconeBloco.svelte}` e `src/lib/components/BlockTools.svelte`.
- [x] Registrar o estúdio em `src/lib/block-studio/{catalogo.ts,i18n.ts,sessao.svelte.ts,BlockStudioDialog.svelte}`. Seguir a janela sobreposta de Formas 2D, com painel contextual à direita, seções recolhíveis e os modos Construir, Explorar e Demonstrar.
- [x] Isolar o rascunho do bloco. Confirmar, cancelar, desfazer e refazer sem perder a seleção do slide. Um arraste ou uma reorganização deve gerar uma operação lógica no histórico.
- [x] Reutilizar os estilos do Nuwell. Conferir alinhamento dos botões de menu e dimensionamento de SVG dentro de `.titulo-editor`. Testar foco, teclado, Esc, toque e restauração de foco ao fechar.
- [x] Garantir que arrastar, usar a roda ou excluir dentro do estúdio não mova, navegue ou apague o slide por engano.

## 6. Paridade de construção e exploração

- [x] Migrar os 11 modelos com parâmetros e validação. Cobrir árvore, bipartido, rede neural, pequeno mundo, aleatório, hipercubo, grade 3D, comunidades, completo, anel e estrela.
- [x] Sincronizar grafo, matriz de adjacência, lista e código. Uma entrada inválida deve manter a última cena válida. Mudar um custo deve preservar posições e estilos.
- [x] Migrar criação, arraste, seleção múltipla e por caixa, conexão, inversão, duplicação de subgrafo, menu contextual e edição em lote. Remapear origem e destino após exclusão.
- [x] Alternar 2D e 3D sem perder Z, rotação ou zoom. No plano, arrastar o fundo desloca a vista. No espaço, gira a câmera. Novos vértices no plano começam com Z zero.
- [x] Migrar forças, círculo, esfera ou grade, camadas, espiral, grupos e níveis de busca. Preservar vértices fixos e respeitar redução de movimento.
- [x] Migrar profundidade da vizinhança, destaque e isolamento, exibição de distâncias, separação dos grupos e histograma de graus. Restaurar a rede sem modificar a topologia.

## 7. Demonstrações durante a apresentação

- [x] Migrar BFS, DFS com retrocesso, Dijkstra, Prim, Kruskal e propagação por saltos. Cobrir destino inalcançável, origem igual ao destino, grafo desconectado e custo zero.
- [x] Sincronizar arestas e vértices destacados, explicação textual, pseudocódigo, fila ou pilha, tabela e passo. Permitir iniciar, pausar, avançar, retroceder, reiniciar e escolher velocidade.
- [x] Definir o comportamento de avanço por clique em `src/lib/slides/slideFragments.ts` e `DeckSlide.svelte`. Separar navegação interna do grafo e avanço do slide. Testar dois blocos interativos no mesmo slide e retorno ao slide anterior.
- [x] Parar a reprodução ao sair do slide. Mudar de passo manualmente deve pausar a reprodução. Recalcular ao alterar os dados. A interação do apresentador não deve sujar o deck.
- [x] Oferecer leitura por teclado e texto da rota, custo e estado. Usar sinais visuais adicionais à cor para distinguir origem, destino e caminho.

## 8. Persistência, Markdown, colaboração e exportação

- [ ] Conferir autosave, histórico e reabertura em `src/lib/projetos/autossave.svelte.ts`. Validar edição concorrente e sincronização em sessões compartilhadas. Verificar referências a ativos apenas quando existirem.
- [ ] Cobrir serialização, reconciliação e importação em `src/lib/markdown/` e `src/lib/importacao/`. Preservar os dados do bloco ao editar texto de outro bloco pelo Markdown. Documentar a representação suportada.
- [ ] Revisar os tratamentos por tipo em `src/lib/deck/entropia/`, ferramentas de apresentação e geração de miniaturas. Impedir que o grafo seja omitido ou vire texto genérico.
- [ ] Integrar `HtmlExport.svelte`, `src/lib/exportacao/gerarHtmlApresentacao.ts`, `midiaHtml.ts` e o player offline. Avaliar o reaproveitamento do carregamento de `vite/player3d.ts`. Abrir o HTML exportado sem internet nem servidor local.
- [ ] Validar imagem estática para miniaturas, impressão e PDF com câmera, cores, pesos e passo inicial corretos. Documentar quais controles ficam disponíveis no HTML interativo.
- [x] Verificar rótulos com aspas, Unicode e caracteres de HTML em todas as saídas. Tratar rótulos como texto e rejeitar comandos ou dados incompatíveis sem executar código do usuário.

## 9. Roteiro de aceite e lançamento

- [x] Ler [Testes e memória](TESTES-E-MEMORIA.md) e [instruções dos scripts](../scripts/AGENTS.md) antes de criar ou executar verificações. Usar o limitador compartilhado em série. Manter o portão de memória e o aviso obrigatório em novos testes.
- [x] Criar testes de contrato, algoritmos, codec e integração no navegador. Rodar com `npm test -- scripts/arquivo.test.mjs`, usar `npm run check` e, para comandos avulsos, `./scripts/teste-memoria-limitada.sh node scripts/exemplo.mjs`. Registrar o bloqueio se faltar systemd/cgroup.
- [ ] Selecionar regressões existentes em `scripts/ndjson.test.mjs`, `nuwell-offline.test.mjs`, `estudio-aba.test.mjs`, `markdown-projecao.test.mjs` e `exportacao-midia-offline-browser.test.mjs`. Executar grupos de navegador separadamente, com concorrência 1.
- [ ] Criar a aula de referência via `nuwell.py`. Consultar `python3 nuwell.py monitor` para a resolução e usar coluna com rolagem nos slides de coluna única. Não editar o deck manualmente.
- [ ] Executar o cenário abaixo no editor, na apresentação e na exportação interativa. Anotar versão, comandos, resultados e eventuais diferenças.
- [ ] Medir abertura e descarte com vários slides e um grafo denso no limite suportado. Conferir que decks sem grafos não carregam o motor desnecessariamente.
- [ ] Documentar o bloco para professores e para a CLI, atualizar o changelog e conferir o funcionamento em uma cópia limpa sem a pasta de mockups.

| Cenário de referência | Resultado esperado |
| --- | --- |
| Rede dirigida A → D com custo 9, A → B com 2, B → C com 0 e C → D com 3 | A matriz mantém o zero como ligação existente |
| BFS de A a D | Uma aresta, A → D |
| Dijkstra de A a D | A → B → C → D, custo 5 |
| Alterar A → D para 1 pela CLI | A prévia mostra a rota direta de custo 1 sem deslocar os vértices |
| Enviar edição com revisão vencida ou vértice inexistente | A operação falha e o deck fica intacto |
| Duplicar o bloco e editar a cópia | A rede original e seus controles permanecem independentes |
| Ir a 2D, mover B, voltar a 3D, salvar e reabrir | X e Y atualizados, Z preservado e câmera restaurada |
| Cancelar uma edição e avançar a aula | O rascunho descartado não reaparece nem altera o arquivo |

## 10. Composição futura com Formas 3D

- [ ] Depois de validar o bloco, identificar responsabilidades realmente compartilhadas de câmera, seleção e desenho. Extrair somente o que tiver dois consumidores reais.
- [ ] Permitir que o Formas 3D receba o grafo como um grupo em coordenadas locais, com câmera externa, transformação da camada e identificação própria. Testar dois grafos compostos na mesma cena.
- [ ] Manter o bloco independente e o contrato do deck compatíveis. Novos algoritmos, redes temporais e hipergrafos têm escopo próprio e não bloqueiam a primeira versão.
