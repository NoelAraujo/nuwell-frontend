# Estúdio de formas 3D

Abra [index.html](index.html) em um navegador com WebGL 2. Mantenha os arquivos da pasta juntos. O editor funciona offline e salva uma cena no armazenamento local do navegador. Ao abrir um exemplo, a cena atual é substituída. Use Desfazer para recuperá-la antes de fechar a página.

Arraste o cabeçalho para mover a janela ou o canto inferior direito para ajustar o tamanho. Um clique duplo no cabeçalho maximiza ou restaura. Tudo abre dentro dessa janela, inclusive cenas prontas, código e atalhos.

## Dentro do site

Configurar um bloco de cena 3D abre este mesmo editor, servido em `formas3d/` por [vite/formas3d.ts](../../vite/formas3d.ts) (sem cópia: o `editor.js` é empacotado de `src/` na hora). Em um iframe (`?embutido`), a cena vem do bloco, o rascunho do navegador não é usado e **Concluir** grava no deck ([embed.js](src/core/embed.js) e [estudio.ts](../../src/lib/blocos/cena3d/estudio.ts)). O que o motor do slide não desenha (camadas, desenhos, gráficos, trajetórias, GLB, sólidos, efeitos, modo diagrama) é gravado inteiro no bloco e mostrado pelo próprio mockup (`?palco`); miniaturas e PDF usam a versão simplificada. O editor guarda um rascunho automático por bloco.

## Como a janela se organiza

| Região                     | Para que serve                                                                                                                                                                                |
| -------------------------- | --------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| **Na cena** (esquerda)     | Lista camadas, objetos, feixes, anotações, trajetórias, gráficos e fluxos. Clique para selecionar, clique duas vezes no nome para renomear, use o cadeado para bloquear e o olho para ocultar |
| **Adicionar**              | Cinco categorias: Objetos, Camadas, Marcações, Movimento e Gráficos                                                                                                                           |
| Cena (centro)              | Clique para selecionar, arraste um objeto para mover e arraste o fundo para girar                                                                                                             |
| **Propriedades** (direita) | Mostra só o que está selecionado. Os ajustes menos usados ficam em grupos recolhidos                                                                                                          |
| Etapas (embaixo)           | Vistas gravadas e **Reproduzir**. Clique duas vezes em uma etapa para renomeá-la                                                                                                              |

- O que está sob o cursor ganha um contorno leve e o nome. A seleção fica com contorno forte.
- Se um item estiver atrás de outro, clique com o **botão direito**: o menu lista tudo que está naquele ponto, da frente para trás.
- **Esc** volta um passo por vez (menu, marcação, desenho, seleção) e não fecha a janela.
- Para ajustar a câmera, selecione **Câmera e vista** ou clique no fundo.

### Bloquear, ocultar e organizar

- **Bloquear (L)** impede mover, girar, redimensionar, trocar de camada e excluir. O objeto continua selecionável, e arrastar sobre ele gira a vista. Cor e material seguem editáveis. Bloquear uma camada vale para todos os objetos dela. Excluir uma camada desbloqueada exclui também os objetos bloqueados que estão nela.
- A mesa da **Bancada óptica** já começa bloqueada.
- **Ocultar (H)** esconde um objeto sem excluí-lo. Feixes e anotações presos a ele também somem.
- **Setas** movem o objeto na direção vista na tela. Com Shift, o passo é 10. **Page Up** e **Page Down** mudam a altura. Com um objeto selecionado, ← e → não trocam de etapa.
- **Posição → Encaixar na grade** faz o arraste e as setas andarem de 25 em 25.
- **Ctrl + C** e **Ctrl + V** copiam objetos, inclusive para outra camada. **Ctrl + A** seleciona os objetos livres da camada.
- Com dois ou mais objetos selecionados, as propriedades mostram **Alinhar** e, a partir de três, **Espaços iguais**.
- **F** centraliza a vista no objeto.

O estúdio fica sempre aberto e o salvamento é automático; **Concluir** só aparece dentro do site.

## Linha de comando

Tudo o que o painel de propriedades ajusta em uma peça também pode ser ajustado por comando: parâmetros (frequência, tensão, ângulo...), posição, tamanho, rotação, cor, bloqueio, visibilidade, animação e as etapas. A CLI usa as mesmas definições e validações do editor e mostra os resultados calculados após cada mudança. Rode a partir da raiz do repositório:

```sh
F="node mockups/formas-3d/formas3d.mjs"
$F catalogo eletrica                      # peças e cenas prontas
$F peca ele-rlc                           # parâmetros, faixas e resultados
$F nova aulas/rlc --cena ele-cena-ressonancia
$F listar aulas/rlc                       # objetos numerados e etapas
$F alterar aulas/rlc 1 U=15               # vale para o objeto e todas as etapas
$F alterar aulas/rlc 1 f=900 --etapa 2    # só na etapa 2; a transição interpola
$F etapa aulas/rlc adicionar "Vista de cima" --inclinacao 20 --zoom 140
$F renderizar aulas/rlc --saida saida --video
```

- Cada comando grava `ARQUIVO.json` e `ARQUIVO.js`. Para abrir no editor, use `index.html?cena=CAMINHO/ARQUIVO`, com o caminho relativo ao `index.html`. O comando `nova` imprime o endereço. A cena entra como um passo novo, e Desfazer volta à anterior.
- No editor, **Cenas prontas → Salvar a cena atual em arquivo** baixa o `.json`. **Abrir arquivo .json** carrega um arquivo da CLI.
- `renderizar` grava um PNG por etapa e, com `--video`, um MP4 que percorre as etapas com as peças animando. O relógio é controlado quadro a quadro, então o vídeo não depende da velocidade da máquina. O navegador roda no limitador de memória do projeto, e o vídeo usa o `ffmpeg` do sistema. Opções: `--etapa N`, `--segundos S` parado em cada etapa, `--fps`, `--largura` e `--altura`.
- Números aceitam vírgula. Valores fora da faixa são recusados com a faixa permitida e nada é gravado. `formas3d.mjs ajuda` lista tudo.

## Aula de lançamento oblíquo

1. Abra **Cenas prontas → Lançamento**. Escolha **Ápice** na linha do tempo. O eixo Z é vertical e o plano XY é horizontal.
2. Com a **Trajetória** selecionada, arraste o controle de tempo. A seta verde representa a velocidade e a vermelha representa a aceleração. Os vetores têm escalas visuais independentes. Confira as componentes numéricas em r, v e a.
3. Use **Simular** para percorrer a trajetória no ritmo físico escolhido. **Reproduzir** apresenta as etapas com o tempo de transição do editor, que pode ser diferente do tempo da simulação.
4. Adicione uma etapa com **+ Etapa**, gire a câmera e use **Gravar tempo nesta etapa**. O editor guarda a fração da duração em cada camada.
5. Em **Cenas prontas → Hélice**, alterne as projeções XY, XZ e YZ. Na camada, em **Posição e inclinação → Plano**, incline o referencial inteiro.

Em uma trajetória definida por equações, use multiplicação explícita, como `15*t`, e funções com ângulos em radianos. O editor usa 401 amostras e diferenças finitas para estimar as derivadas. No lançamento sem resistência do ar, `x=15*t`, `y=0`, `z=20*t-4.9*t^2`. O ápice ocorre em aproximadamente 2,041 s e a altura máxima é 20,408 m.

## Importar e editar

- **Adicionar → Movimento → Curva TikZ 3D**. Cole o código, use **Ler TikZ**, escolha a curva e, se necessário, abra **Editar pontos XYZ**. Aplique à camada. O compilador local recupera pontos, caminhos, esferas e rótulos simples. O estilo é aproximado. Rótulos são texto simples. Pacotes que exigem TeX, como tikz-3dplot e PGFPlots, não são interpretados. Editar os pontos altera a geometria convertida e preserva o código original.
- **Adicionar → Movimento → Tabela de posições**. Informe t, x, y, z em ordem de tempo crescente, com ponto decimal. A interpolação entre medidas é linear. Velocidade e aceleração são estimativas, sensíveis ao ruído. Use de 2 a 6000 amostras.
- **Trajetória → Equação ou dados → Desenho livre**. Use antes a caneta em **Desenhar nesta camada**. O movimento em caminhos desenhados ou TikZ tem velocidade escalar constante ao longo da polilinha. Um caminho por si só não contém informação temporal. O editor ajusta a escala da trajetória ao espaço disponível.
- **Corpo**. Escolha um sólido da camada e aplique a trajetória. Para liberar o arraste, troque o corpo para Esfera guia ou exclua a trajetória. Há uma trajetória por camada.
- **Adicionar → Objetos → Modelo GLB**. Use um arquivo autocontido, sem compressão, de até 2,4 MB. Arquivos grandes ou várias imagens podem exceder o espaço local. O cabeçalho avisa se o salvamento falhar.
- **Adicionar → Camadas → Fundo com imagem ou SVG**. O arquivo é rasterizado como fundo. Para editar caminhos vetoriais use TikZ.

## Aparência

Em **Cenas prontas → Nuvem**, selecione o sólido e ajuste desfoque, opacidade e amorfismo em **Efeitos**. Grave duas aparências em etapas distintas para interpolá-las. A deformação animada também pode permanecer contínua. O desfoque 3D é aplicado à silhueta renderizada em tela. Os sólidos nativos são deformáveis. Modelos GLB conservam seus próprios materiais.

## Desenvolvimento

O ponto de entrada é [src/main.js](src/main.js). Ele inicializa os controles, cria a cena e restaura a sessão salva. O objeto `Formas3D` reúne os acessos usados pelos testes de navegador.

| Pasta                         | Responsabilidade                                                                         |
| ----------------------------- | ---------------------------------------------------------------------------------------- |
| `src/core`                    | Estado, seleção, comandos, janela, folhas internas, histórico e atualização da interface |
| `src/viewport`                | Cena Three.js, câmera, gestos e desfoque                                                 |
| `src/layers` e `src/drawing`  | Camadas, fundos, ferramentas 2D e efeitos                                                |
| `src/catalog` e `src/optics`  | Painéis do editor. Peças, cenas e traçador ficam em [src/lib/cenas3d](../../src/lib/cenas3d/catalog/LEIA.md), compartilhados com o site |
| `src/objects`                 | Árvore da cena, propriedades, sólidos, peças importadas, bancada e anotações             |
| `src/flows`                   | Configuração e desenho de fluxos                                                         |
| `src/motion` e `src/timeline` | Trajetórias, simulação e etapas                                                          |
| `src/plots`                   | Exemplos, leitura, visualização e armazenamento de gráficos                              |
| `styles`                      | Estilos carregados diretamente pelo HTML                                                 |

Após editar o JavaScript em `src/`, gere novamente `dist/editor.js` a partir da raiz do repositório. O arquivo gerado já acompanha o mockup para uso offline.

```sh
node mockups/formas-3d/build.mjs
```

Para atualizar as bibliotecas ou o compilador TikZ incluídos em `vendor/offline.js`, use o comando abaixo.

```sh
./node_modules/.bin/esbuild mockups/formas-3d/dependencies.mjs --bundle --minify --outfile=mockups/formas-3d/vendor/offline.js
```

Execute as verificações de navegador em sequência a partir da raiz do repositório.

```sh
./scripts/teste-memoria-limitada.sh node mockups/formas-3d/verificar.mjs
./scripts/teste-memoria-limitada.sh node mockups/formas-3d/verificar-selecao.mjs
./scripts/teste-memoria-limitada.sh node mockups/formas-3d/verificar-orbita.mjs
./scripts/teste-memoria-limitada.sh node mockups/formas-3d/verificar-graficos.mjs
./scripts/teste-memoria-limitada.sh node mockups/formas-3d/verificar-catalogo.mjs fisica   # uma disciplina por vez
```

## Matemática e mapas

Em **Adicionar → Matemática e mapas**, cinco peças comuns ao mockup e ao site (`src/lib/cenas3d/catalog/matematica/`):

- **Terreno** (`mat-terreno`): cinco relevos, curvas de nível, nível da água e camadas do subsolo.
- **Fluxo** (`mat-fluxo`): queda de água, chuva, bolhas, brasas, redemoinho, espiral, pulsos, partículas e setas. É ilustrativo.
- **Trajetória** (`mat-trajetoria`): por fórmulas, x(t), y(t) e z(t), que aceitam `2t`, `sen(t)` e vírgula decimal; ou por um desenho em TikZ, percorrido com rapidez constante. Mostra setas de velocidade e aceleração.
  No TikZ, cada `\draw` é uma curva e o campo **Curva a seguir** escolhe qual. No site, o compilador só é baixado quando a cena usa TikZ, e o HTML exportado leva a curva já lida (`src/lib/cenas3d/tikz.js`).
- **Superfície z = f(x, y)** (`mat-superficie`): plano tangente, gradiente e cortes.
- **Gráfico por código** (`mat-grafico`): lê um subconjunto de Matplotlib e Makie, sem executar o código.

As fórmulas (`expressao.js`) e o leitor de código (`leitorGrafico.js`) são os mesmos do editor de trajetórias e do painel de gráficos do mockup. Só existem no mockup: volumes a partir de matrizes JSON ou CSV, trajetórias desenhadas à mão ou por tabela de posições e o sistema planetário.

## Laboratório de eletrônica 3D

Em **Adicionar → Eletrônica** e **Cenas prontas → Eletrônica**, o circuito é montado entre as peças e simulado em tempo real (`src/lib/cenas3d/circuits/`, contrato em [CONTRATO.md](../../src/lib/cenas3d/circuits/CONTRATO.md)). Terminais de peças diferentes a até 6 mm se ligam.

- **Ligar fio** (barra da simulação ou topo da aba Eletrônica): clique em um terminal e depois em outro; a peça `elx-fio` é criada entre eles. Esc encerra.
- **Arrastar**: o terminal encaixa no terminal próximo (ou na grade de 25 mm) e os fios presos à peça acompanham. Alt solta. Se uma ligação se desfizer, um aviso aparece e Desfazer a recupera.
- **Terminais**: anel laranja = solto; ponto de solda = ligado. Bolinhas amarelas nos fios mostram o sentido convencional da corrente.
- **Simulação**: Pausar, Reiniciar (descarrega capacitores e troca componentes queimados) e velocidade. A velocidade automática mostra um período da fonte alternada mais rápida por segundo. Editar valores ou ligações não reinicia o estado.
- **Linha de comando**: `node mockups/formas-3d/formas3d.mjs circuito ARQUIVO [--etapa N] [--tempo S]`. Na CLI, o campo `y` do objeto cresce para a frente, ao contrário de `dy` do fio (eixo da peça, para o fundo).

## Laboratório de óptica 3D

Em **Adicionar → Óptica** e **Cenas prontas → Bancada óptica** (ou nas cenas da aba Óptica), a luz é traçada fisicamente em tempo real entre as peças da bancada (`src/lib/cenas3d/optics/`). O motor calcula raios, reflexão, refração com dispersão de Cauchy e Fresnel, polarização por matrizes de Jones, interferência coerente, difração de Fraunhofer (fendas, anéis de Airy em abertura circular e fio de Babinet), fibras ópticas (abertura numérica e atenuação em dB/km) e birrefringência (raios ordinário e extraordinário na calcita).

- **Grupos de peças**: Fontes (`opt-laser`, `opt-luz-branca`, `opt-objeto`), Lentes e espelhos (`opt-lente`, `opt-lente-espessa`, `opt-espelho`, `opt-espelho-curvo`, `opt-divisor`), Prismas e blocos (`opt-prisma`, `opt-bloco`), Bancada (`opt-mesa`, `opt-trilho`), Detectores (`opt-anteparo`, `opt-medidor`), Ondas e difração (`opt-fenda` com fenda simples/dupla/múltipla/circular/fio, `opt-rede`, `opt-iris`, `opt-espelho-micro`), Polarização e filtros (`opt-polarizador`, `opt-lamina`, `opt-filtro`), Instrumentos (`opt-prisma-reto`, `opt-cubeta`, `opt-expansor`, `opt-lupa`, `opt-olho`, `opt-microscopio`, `opt-camera`) e Espectroscopia e óptica moderna (`opt-lampada`, `opt-espectroscopio`, `opt-fibra`, `opt-calcita`, `opt-fotodiodo`).
- **Cenas prontas (17 cenas)**: reflexão, lei de Snell e reflexão total, imagem real, prisma e espectro, telescópio de Kepler, lei de Malus, dupla fenda de Young, rede de difração, interferômetro de Michelson, associação de lentes, olho humano e correção, ângulo de Brewster, interferômetro de Mach-Zehnder, desvio mínimo do prisma, espectro de lâmpadas, fibra óptica e anéis de Airy/Babinet.
- **Uso interativo**: peças novas entram automaticamente no feixe (espelhos e divisores a 45°); arraste uma peça perto do feixe para encaixá-la (segure Alt para soltar), use **Colocar no feixe** ou **Mandar a luz para…** no painel **Caminho da luz**, e `[` / `]` para girar 1° (com Shift, 0,1°).
- **CLI**: `node mockups/formas-3d/formas3d.mjs feixe ARQUIVO [--etapa N]` imprime o caminho da luz e as leituras dos detectores usando o mesmo traçador puro.
- **Verificações**: `verificar-optica.mjs`, `verificar-aim.mjs`, `verificar-cenas-optica.mjs`, `verificar-luz.mjs`, `verificar-bancada.mjs` e `verificar-catalogo.mjs optica` (sempre pelo limitador de memória).

### Composição manual e modelos GLB

1. Selecione um objeto e, em **Posição**, clique em **Apoiar em uma superfície**. Clique no ponto da bancada onde quer colocar sua base. A posição é calculada na camada do objeto, mantendo sua orientação. O apoio não cria uma ligação mecânica com a mesa.
2. Em **Adicionar → Marcações → Feixe**, clique nos pontos de passagem na ordem desejada e pressione Enter ou **Concluir**. Esse feixe ilustra um percurso manual definido pelo autor e não calcula a óptica das peças.
3. Em **Adicionar → Marcações → Anotação**, clique na superfície e escreva o texto. Arraste o rótulo para afastá-lo da peça. Clique no texto para voltar ao campo de edição.
4. Selecione o modelo. O grupo **Peças do modelo** permite selecionar malhas do GLB, alterar a cor, deslocar, girar, redimensionar, ocultar e restaurar cada uma. As transformações de peça usam os eixos locais do arquivo. A edição fica na cena e não reescreve o GLB. Uma malha única não é dividida automaticamente.

## Gráficos científicos a partir de código

Em **Cenas prontas → Átomos e laser**, use **Editar código e dados**. Para começar em qualquer cena, use **Adicionar → Gráficos → Gráfico 3D por código**. **Aplicar à camada** troca apenas o gráfico daquela camada. **Nova camada** cria outra com um gráfico independente. A edição e os controles das séries ficam nas propriedades do **Gráfico 3D**.

O importador offline lê um subconjunto declarativo. Não executa programas Julia/Python, pacotes, macros, funções de usuário ou simulações. O arquivo exemplo-atomos.jl reproduz a estrutura do exemplo fornecido. A opção de demonstração gera uma nuvem uniforme ilustrativa na esfera, um anel geométrico e um perfil gaussiano ilustrativo. Eles não são resultados de CoupledDipoles. Desmarque essa opção para exigir dados externos. A geometria do hiperboloide vem das expressões paramétricas.

### Coordenadas de pontos

Cada coluna da matriz abaixo representa um ponto. Há três linhas, na ordem X, Y, Z.

```julia
R = [1 4 7 10; 2 5 8 11; 3 6 9 12]
scatter!(ax, R[1,:], R[2,:], R[3,:], color=R[3,:], markersize=18)
```

Também é possível fornecer somente a chamada no campo de código e escrever no campo de dados:

```json
{
  "R": [
    [1, 4, 7, 10],
    [2, 5, 8, 11],
    [3, 6, 9, 12]
  ]
}
```

O CSV de posições tem **um ponto por linha**, três colunas x,y,z e cabeçalho opcional. Fornece R e atoms.r. O campo JSON aceita matrizes nomeadas. Para o exemplo completo use as chaves **atoms.r**, **sensors** (ambas 3 × N) e **vol** (valores aninhados na ordem [x][y][z], com dimensões iguais aos três LinRange). Os cortes usam índices Julia, a partir de 1. Use ponto decimal e valores finitos. O texto externo aceita até 24 milhões de caracteres. Dados acima de um milhão de caracteres usam IndexedDB local, separados do histórico de desfazer. Mantenha os arquivos originais.

### Subconjunto disponível

- Julia / GLMakie — scatter!, lines!, surface!, wireframe!, volumeslices!, LinRange, fatiamento de linhas e colunas, matrizes numéricas, compreensões paramétricas em duas variáveis e cores RGBf.
- Python / Matplotlib — ax.scatter, ax.plot, ax.plot_surface, ax.plot_wireframe, listas numéricas, np.linspace, np.meshgrid e expressões vetoriais simples.
- Os exemplos do diálogo mostram a sintaxe suportada. Câmera, escala dos marcadores, materiais, limites e mapas de cor são adaptações ao Three.js. Comandos e estilos fora do subconjunto podem ser ignorados ou exigir dados externos. O editor não é um compilador geral dessas linguagens.
- Verificação específica a partir da raiz: `./scripts/teste-memoria-limitada.sh node mockups/formas-3d/verificar-graficos.mjs`.

## Girar a cena

Arraste o fundo com o botão esquerdo ou use o botão direito sobre a cena, inclusive sobre um objeto. Alt + arraste também gira a vista. A rotação segue os eixos da tela e permite uma volta completa. O botão esquerdo sobre um sólido continua movendo a peça. Para realinhar a vista, escolha Frontal, Perspectiva ou Lateral. Os ângulos também podem ser ajustados em **Câmera e vista → Ângulos exatos**.

### Atalhos do mouse em 3D

- Shift + arrastar desloca a vista. Dois cliques no botão da roda centralizam a cena preservando ângulos e zoom.
- Shift + roda regula o zoom em passos menores.
- Shift + clique adiciona ou remove sólidos na cena ou na lista.
- Ctrl + arrastar gira os selecionados em torno dos próprios centros. Ctrl + roda redimensiona os selecionados. Esc reduz a seleção ao objeto ativo. Delete exclui e Ctrl + D duplica.
- O deslocamento é salvo por etapa. O botão **?** no cabeçalho mostra todos os atalhos.
