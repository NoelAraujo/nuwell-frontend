# Catálogo de peças e cenas para ensino

Cada disciplina é um arquivo desta pasta, registrado em [index.js](index.js). As ferramentas de construção ficam em [kit.js](kit.js). A disciplina só descreve peças e cenas: menu, busca, painel de parâmetros, animação, etapas, desfazer e salvamento já vêm prontos.

```js
export default {
  id,
  name,
  icon, // icon: atributo d de um path SVG 24×24, traço sem preenchimento
  groups: [{ name, parts: [peça] }], // grupos curtos, de 3 a 7 peças
  scenes: [cena],
};
```

## Peça

| Campo                   | Uso                                                                                    |
| ----------------------- | -------------------------------------------------------------------------------------- |
| `id`                    | Único e permanente, com prefixo da disciplina. Fica salvo nas cenas                    |
| `name`, `words`, `icon` | Nome curto no menu, sinônimos para a busca e ícone próprio, que lembre a peça          |
| `params`                | Controles, descritos abaixo                                                            |
| `readings(v)`           | `[[rótulo, valor com unidade]]`, no máximo 5 resultados calculados                     |
| `model`                 | Texto ou `(v) => texto`: equação usada e hipóteses, em até duas frases                 |
| `build(k, v, o)`        | Monta a peça com o kit `k` e os valores `v`. Pode devolver `(t, dt) => {}` para animar |
| `color`                 | Só se a pessoa puder trocar a cor da peça. Leia a cor atual em `o.color`               |
| `size`                  | Tamanho inicial. 80 é escala 1:1 com as unidades do kit                                |
| `still`                 | Instante mostrado para quem pediu menos movimento. Padrão 0                            |
| `locked`                | Começa bloqueada, para bases e bancadas                                                |

Parâmetros:

```js
{ key, label, unit, min, max, step, value }        // número; step: 1 mantém inteiros
{ key, label, options: [['id', 'Texto']], value }  // escolha; os ids são texto
{ key, label, value: true }                        // liga e desliga
{ key, label, value: 'texto', max: 20 }            // texto curto
{ key, label, value: 'código', max: 4000, lines: 12 } // texto em várias linhas
{ key, label, value: '\\draw …', lines: 8, linguagem: 'tikz' } // desenho lido antes; use leituraTikz(texto) no build
// Em qualquer um: when: (v) => boolean mostra o campo só quando ele faz diferença.
```

`build` é chamado de novo a cada mudança de parâmetro e, nas transições entre etapas, a cada quadro. Ele deve ser rápido (menos de 30 ms) e não guardar estado fora da função. `t` está em segundos e pode começar acima de zero. `dt` vai de 0 a 0,05. Na animação, use os métodos `.place()`, `.plot()`, `.redraw()`, `.write()`, `position`, `rotation` e `scale`; não crie malhas a cada quadro. Atualize `chart`, `panel` e `label` só quando o conteúdo mudar e, se for contínuo, no máximo umas 12 vezes por segundo.

## Espaço

Z aponta para cima, X para a direita e Y para o fundo. A vista padrão olha de frente e um pouco de cima, do lado de -Y. A base fica em z = 0 e a peça fica centrada em x = y = 0. Uma peça comum mede de 60 a 160 unidades, e uma montagem completa, até 300.

## Cena

```js
{
  id, name, hint,                       // hint: até 6 palavras
  build({ part, pin, beam, step }) {
    const a = part('id-da-peca', { x, y, lift, size, turn, params, name, locked });
    pin('Texto', a, [x, y, z], [dx, dy]);          // ponto em unidades da peça; deslocamento do rótulo em px
    beam([[a, [x, y, z]], [b, [x, y, z]]], cor);   // raio de luz entre pontos
    flow(a, b, { efeito, largura, densidade, velocidade, idaEVolta, cor }); // movimento de a para b; cada ponta é a peça ou [peça, [x, y, z]]
    step('Nome', { turn, tilt, zoom }, [[a, { parametro: valor }]]); // pelo menos uma etapa
  },
}
```

`part` também aceita `desenho` (itens de `ItemDesenho`, em uma folha de 400 × 400) e `imagem` (endereço de uma imagem já preparada), usados pelas camadas. Os pontos de `pin`, `beam` e `flow` ficam presos à peça: uma peça que se move por dentro do próprio `build` (como o `elevacao` da camada) não leva as marcas junto. `x` e `y` vão de -450 a 450. `tilt` 0 olha de cima e 90 olha de frente; de 60 a 80 costuma funcionar. `turn` gira em torno de Z. `zoom` vai de 40 a 180. As mudanças de uma etapa partem dos valores iniciais da peça e são interpoladas na transição. Três etapas com uma ideia cada contam melhor a história do que seis vistas.

## Qualidade

- Os números mostrados precisam estar certos. Informe em `model` a equação e o que foi desprezado. Se a figura não estiver em escala, diga.
- Textos em português do Brasil, com unidades do SI. Formate com `num()`.
- A peça deve ser reconhecível sem rótulos. Use as cores de `palette` com significado constante: verde para peso e velocidade, azul para reação e tração, vermelho para aceleração e calor.
- Evite rótulos em excesso: `label` só para identificar grandezas.

## Verificar

```sh
./scripts/teste-memoria-limitada.sh node mockups/formas-3d/verificar-catalogo.mjs fisica --fotos /caminho/da/pasta
```

Testa cada peça no valor padrão, nos extremos e em cada opção, abre cada cena, percorre as etapas e recarrega.

## Formas e camadas (`formas.js`)

A disciplina `formas` serve para criar do zero, sem catálogo de assunto: `for-cubo`, `for-esfera`, `for-cilindro`, `for-cone`, `for-piramide`, `for-cristal`, `for-toro`, `for-seta`, `for-texto` e `for-camada`.

- **Sólidos**: todos têm `color`, a base em z = 0 e os parâmetros de `formas/comuns.js`: `material` (`matte`, `metal`, `glow`, `glass`), `opacidade` (5 a 100) e `organico` (0 a 100, o mesmo ondulado do mockup). `respirar` anima o contorno e só aparece com `organico` > 0. Com o contorno orgânico ligado, as `readings` de volume e área ficam vazias. Seta e texto não têm contorno orgânico.
- **Camada** (`for-camada`): folha com `largura` e `comprimento` (40 a 600), `espessura` (0 a 40), `fundo` (`transparente`, `cor`, `imagem`, `relevo`, `agua`, `rocha`), `encaixe` (`cobrir`, `conter`, `esticar`, só com fundo `imagem`), `opacidade` e `elevacao` (0 a 400, "Afastar das outras camadas").
  - `color` da peça é a cor lisa e também o fundo de uma imagem que não abriu.
  - `desenho` (lista de itens `retangulo`, `elipse`, `triangulo`, `traco`, `texto`, em uma folha de 400 × 400 com y para baixo) é pintado sobre o fundo. Folhas que não são quadradas esticam o desenho.
  - `imagem` guarda o arquivo de `imagens/` do projeto. O bloco troca o nome pelo endereço e decodifica a imagem antes de montar (`blocos/cena3d/imagens.ts`, `prepararImagens`); quem monta a cena por outro caminho precisa chamar a mesma função.
  - A face é pintada uma vez em canvas e fica em cache enquanto fundo, cor, desenho e imagem não mudam: mudar só `elevacao` (a cada quadro de uma transição) não repinta.
  - Camadas translúcidas não escrevem profundidade e se ordenam pela distância: empilhadas, aparecem na ordem certa dos dois lados. Elas continuam clicáveis.
  - `elevacao` interpola entre etapas (`step('Afastadas', vista, [[sup, { elevacao: 190 }]])`) e dá a vista explodida. Como as marcas ficam presas à peça, escreva o nome de cada camada no `desenho`, não em `pin`.

## Montar uma cena do zero pelo `nuwell.py`

A montagem é um JSON com `pecas`, `marcas` e `etapas` (os campos estão em `src/lib/cenas3d/tipos.ts`, `MontagemCena`). Eixos: x para a direita, y para o fundo, `altura` para cima. `params` só leva o que foge do padrão; `cor`, `nome`, `x`, `y`, `altura`, `giro`, `tamanho` e `desenho` ficam na peça. Cada etapa guarda só as mudanças: `params` por id da peça, e `foco` com os ids que ficam em destaque.

```json montagem
{
  "pecas": [
    {
      "id": "fundo",
      "peca": "for-camada",
      "nome": "Fundo",
      "cor": "#dfe8f7",
      "x": 0,
      "y": 0,
      "params": { "largura": 300, "comprimento": 240, "espessura": 3 }
    },
    {
      "id": "bola",
      "peca": "for-esfera",
      "nome": "Bola",
      "cor": "#e0433f",
      "x": -60,
      "y": 0,
      "params": { "raio": 30 }
    },
    {
      "id": "caixa",
      "peca": "for-cubo",
      "nome": "Caixa",
      "cor": "#3659d6",
      "x": 60,
      "y": 0,
      "params": { "largura": 50, "profundidade": 50, "altura": 50, "material": "metal" }
    },
    { "id": "titulo", "peca": "for-texto", "x": 0, "y": -90, "params": { "texto": "Bola e caixa", "altura": 22 } },
    {
      "id": "folha",
      "peca": "for-camada",
      "nome": "Folha",
      "cor": "#ffffff",
      "x": 0,
      "y": 0,
      "altura": 90,
      "params": { "largura": 140, "comprimento": 100, "espessura": 0, "opacidade": 70 },
      "desenho": [
        { "tipo": "elipse", "x": 40, "y": 40, "w": 120, "h": 120, "cor": "#e0433f" },
        { "tipo": "texto", "x": 20, "y": 300, "w": 360, "h": 60, "cor": "#172338", "texto": "Desenho" }
      ]
    }
  ],
  "marcas": [
    {
      "tipo": "fluxo",
      "ancoras": [
        { "peca": "bola", "ponto": [0, 0, 30] },
        { "peca": "caixa", "ponto": [0, 0, 25] }
      ],
      "cor": "#4053bb",
      "efeito": "particulas",
      "largura": 40,
      "densidade": 60,
      "velocidade": 4,
      "idaEVolta": false
    }
  ],
  "etapas": [
    {
      "nome": "Montagem",
      "vista": { "giro": -25, "inclinacao": 58, "zoom": 120 },
      "nota": "A bola e a caixa sobre o fundo."
    },
    {
      "nome": "A caixa em foco",
      "vista": { "giro": -25, "inclinacao": 58, "zoom": 160 },
      "params": { "folha": { "elevacao": 60 } },
      "foco": ["caixa"]
    }
  ]
}
```

```sh
python3 nuwell.py cena3d --slide s0000001 --bloco cena --arquivo montagem.json --base REVISAO --simular
```

Uma imagem do projeto entra como `"imagem": "foto.png"` numa `for-camada` com `"fundo": "imagem"`. `scripts/cena3d-formas.test.mjs` executa o exemplo acima.
