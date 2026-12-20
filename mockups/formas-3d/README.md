# Estúdio de formas 3D

Abra [index.html](index.html) em um navegador com WebGL 2. Mantenha os arquivos da pasta juntos. O editor funciona offline e salva uma cena no armazenamento local do navegador. Ao abrir um exemplo, a cena atual é substituída. Use Desfazer para recuperá-la antes de fechar a página.

## Aula de lançamento oblíquo

1. Abra **Cenas → Lançamento**. Escolha **Ápice** na linha do tempo. O eixo Z é vertical e o plano XY é horizontal.
2. Na aba **Física**, arraste o controle de tempo. A seta verde representa a velocidade e a vermelha representa a aceleração. Os vetores têm escalas visuais independentes. Confira as componentes numéricas em r, v e a.
3. Use **Simular** para percorrer a trajetória no ritmo físico escolhido. **Reproduzir** apresenta as etapas com o tempo de transição do editor, que pode ser diferente do tempo da simulação.
4. Adicione uma etapa com **+**, gire a câmera e use **Gravar tempo nesta etapa**. O editor guarda a fração da duração em cada camada.
5. Em **Cenas → Hélice**, alterne as projeções XY, XZ e YZ. Em **Camada → Plano**, incline o referencial inteiro.

Em uma trajetória definida por equações, use multiplicação explícita, como `15*t`, e funções com ângulos em radianos. O editor usa 401 amostras e diferenças finitas para estimar as derivadas. No lançamento sem resistência do ar, `x=15*t`, `y=0`, `z=20*t-4.9*t^2`. O ápice ocorre em aproximadamente 2,041 s e a altura máxima é 20,408 m.

## Importar e editar

- **Importar → TikZ 3D**. Cole o código, use **Ler TikZ**, escolha a curva e, se necessário, abra **Editar pontos XYZ**. Aplique à camada. O compilador local recupera pontos, caminhos, esferas e rótulos simples. O estilo é aproximado. Rótulos são texto simples. Pacotes que exigem TeX, como tikz-3dplot e PGFPlots, não são interpretados. Editar os pontos altera a geometria convertida e preserva o código original.
- **Importar → Tabela de posições**. Informe t, x, y, z em ordem de tempo crescente, com ponto decimal. A interpolação entre medidas é linear. Velocidade e aceleração são estimativas, sensíveis ao ruído. Use de 2 a 6000 amostras.
- **Física → Desenho livre**. Use antes a caneta no modo 2D. O movimento em caminhos desenhados ou TikZ tem velocidade escalar constante ao longo da polilinha. Um caminho por si só não contém informação temporal. O editor ajusta a escala da trajetória ao espaço disponível.
- **Corpo**. Escolha um sólido da camada e aplique a trajetória. Para liberar o arraste, troque o corpo para Esfera guia ou remova a trajetória. Há uma trajetória por camada.
- **Importar → Modelo GLB**. Use um arquivo autocontido, sem compressão, de até 2,4 MB. Arquivos grandes ou várias imagens podem exceder o espaço local. O rodapé esquerdo avisa se o salvamento falhar.
- **Importar → Fundo SVG ou imagem**. O arquivo é rasterizado como fundo. Para editar caminhos vetoriais use TikZ.

## Aparência

Em **Cenas → Nuvem**, selecione o sólido e ajuste desfoque, opacidade e amorfismo. Grave duas aparências em etapas distintas para interpolá-las. A deformação animada também pode permanecer contínua. O desfoque 3D é aplicado à silhueta renderizada em tela. Os sólidos nativos são deformáveis. Modelos GLB conservam seus próprios materiais.

## Desenvolvimento

O ponto de entrada é [src/main.js](src/main.js). Ele inicializa os controles, cria a cena e restaura a sessão salva. O objeto `Formas3D` reúne os acessos usados pelos testes de navegador.

| Pasta | Responsabilidade |
| --- | --- |
| `src/core` | Estado compartilhado, referências ao DOM, histórico e atualização da interface |
| `src/viewport` | Cena Three.js, câmera, gestos e desfoque |
| `src/layers` e `src/drawing` | Camadas, fundos, ferramentas 2D e efeitos |
| `src/objects` | Sólidos, peças importadas, bancada e anotações |
| `src/flows` | Configuração e desenho de fluxos |
| `src/motion` e `src/timeline` | Trajetórias, simulação e etapas |
| `src/plots` | Exemplos, leitura, visualização e armazenamento de gráficos |
| `styles` | Estilos carregados diretamente pelo HTML |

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
./scripts/teste-memoria-limitada.sh node mockups/formas-3d/verificar-orbita.mjs
./scripts/teste-memoria-limitada.sh node mockups/formas-3d/verificar-graficos.mjs
```

## Composição e bancada de óptica

Em **Cenas → Bancada óptica**, a fonte, a lente, o espelho e o anteparo são componentes separados. Escolha **Montar** para acrescentar outros componentes ou importar um modelo GLB.

1. Selecione um objeto e clique em **Apoiar na superfície**. Clique no ponto da bancada onde quer colocar sua base. A posição é calculada na camada do objeto, mantendo sua orientação. O apoio não cria uma ligação mecânica com a mesa.
2. Em **Montar → + Feixe**, clique nos pontos de passagem na ordem desejada e pressione Enter. Use P1, P2 etc. para reposicionar cada ponto. O pulso mostra o sentido. É possível inverter, pausar e criar vários feixes.
3. Em **+ Anotação**, clique na superfície e escreva o texto. Arraste o rótulo para afastá-lo da peça. Clique no texto para voltar ao campo de edição.
4. Selecione o modelo em **Objetos**. A lista **Peça** permite selecionar malhas do GLB, alterar a cor, deslocar, girar, redimensionar, ocultar e restaurar cada uma. As transformações de peça usam os eixos locais do arquivo. A edição fica na cena e não reescreve o GLB. Uma malha única não é dividida automaticamente.

Pontos em malhas rígidas seguem o objeto. O feixe ilustra um percurso definido pelo autor. Ele não calcula a óptica da lente nem a direção de reflexão. Uma anotação ou feixe fica oculto quando a peça a que está preso é ocultada.

## Gráficos científicos a partir de código

Em **Cenas → Átomos e laser**, use **Editar código e dados**. Para começar em qualquer cena, use **Importar → GLMakie ou Matplotlib**. **Aplicar à camada** troca apenas o gráfico daquela camada. **Nova camada** cria outra com um gráfico independente. A edição e os controles das séries ficam em **Editar gráfico 3D**.

O importador offline lê um subconjunto declarativo. Não executa programas Julia/Python, pacotes, macros, funções de usuário ou simulações. O arquivo exemplo-atomos.jl reproduz a estrutura do exemplo fornecido. A opção de demonstração gera uma nuvem uniforme ilustrativa na esfera, um anel geométrico e um perfil gaussiano ilustrativo. Eles não são resultados de CoupledDipoles. Desmarque essa opção para exigir dados externos. A geometria do hiperboloide vem das expressões paramétricas.

### Coordenadas de pontos

Cada coluna da matriz abaixo representa um ponto. Há três linhas, na ordem X, Y, Z.

```julia
R = [1 4 7 10; 2 5 8 11; 3 6 9 12]
scatter!(ax, R[1,:], R[2,:], R[3,:], color=R[3,:], markersize=18)
```

Também é possível fornecer somente a chamada no campo de código e escrever no campo de dados:

```json
{"R":[[1,4,7,10],[2,5,8,11],[3,6,9,12]]}
```

O CSV de posições tem **um ponto por linha**, três colunas x,y,z e cabeçalho opcional. Fornece R e atoms.r. O campo JSON aceita matrizes nomeadas. Para o exemplo completo use as chaves **atoms.r**, **sensors** (ambas 3 × N) e **vol** (valores aninhados na ordem [x][y][z], com dimensões iguais aos três LinRange). Os cortes usam índices Julia, a partir de 1. Use ponto decimal e valores finitos. O texto externo aceita até 24 milhões de caracteres. Dados acima de um milhão de caracteres usam IndexedDB local, separados do histórico de desfazer. Mantenha os arquivos originais.

### Subconjunto disponível

- Julia / GLMakie — scatter!, lines!, surface!, wireframe!, volumeslices!, LinRange, fatiamento de linhas e colunas, matrizes numéricas, compreensões paramétricas em duas variáveis e cores RGBf.
- Python / Matplotlib — ax.scatter, ax.plot, ax.plot_surface, ax.plot_wireframe, listas numéricas, np.linspace, np.meshgrid e expressões vetoriais simples.
- Os exemplos do diálogo mostram a sintaxe suportada. Câmera, escala dos marcadores, materiais, limites e mapas de cor são adaptações ao Three.js. Comandos e estilos fora do subconjunto podem ser ignorados ou exigir dados externos. O editor não é um compilador geral dessas linguagens.
- Verificação específica a partir da raiz: `./scripts/teste-memoria-limitada.sh node mockups/formas-3d/verificar-graficos.mjs`.

## Girar a cena

Arraste o fundo com o botão esquerdo ou use o botão direito sobre a cena, inclusive sobre um objeto. Alt + arraste também gira a vista. A rotação segue os eixos da tela e permite uma volta completa. O botão esquerdo sobre um sólido continua movendo a peça. Para realinhar a vista, escolha Frontal, Perspectiva ou Lateral. Os ângulos também podem ser ajustados na aba Câmera.

### Atalhos do mouse em 3D

- Shift + arrastar desloca a vista. Dois cliques no botão da roda centralizam a cena preservando ângulos e zoom.
- Shift + roda regula o zoom em passos menores.
- Shift + clique adiciona ou remove sólidos na cena ou na lista de objetos.
- Ctrl + arrastar gira os selecionados em torno dos próprios centros. Ctrl + roda redimensiona os selecionados. Esc reduz a seleção ao objeto ativo.
- O deslocamento é salvo por etapa. A ajuda **Atalhos do mouse** fica abaixo da lista de objetos.
