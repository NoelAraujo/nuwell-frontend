# Catálogo de peças e cenas para ensino

Cada disciplina é um arquivo desta pasta, registrado em [index.js](index.js). As ferramentas de construção ficam em [kit.js](kit.js). A disciplina só descreve peças e cenas: menu, busca, painel de parâmetros, animação, etapas, desfazer e salvamento já vêm prontos.

```js
export default {
  id, name, icon,                       // icon: atributo d de um path SVG 24×24, traço sem preenchimento
  groups: [{ name, parts: [peça] }],    // grupos curtos, de 3 a 7 peças
  scenes: [cena],
};
```

## Peça

| Campo | Uso |
| --- | --- |
| `id` | Único e permanente, com prefixo da disciplina. Fica salvo nas cenas |
| `name`, `words`, `icon` | Nome curto no menu, sinônimos para a busca e ícone próprio, que lembre a peça |
| `params` | Controles, descritos abaixo |
| `readings(v)` | `[[rótulo, valor com unidade]]`, no máximo 5 resultados calculados |
| `model` | Texto ou `(v) => texto`: equação usada e hipóteses, em até duas frases |
| `build(k, v, o)` | Monta a peça com o kit `k` e os valores `v`. Pode devolver `(t, dt) => {}` para animar |
| `color` | Só se a pessoa puder trocar a cor da peça. Leia a cor atual em `o.color` |
| `size` | Tamanho inicial. 80 é escala 1:1 com as unidades do kit |
| `still` | Instante mostrado para quem pediu menos movimento. Padrão 0 |
| `locked` | Começa bloqueada, para bases e bancadas |

Parâmetros:

```js
{ key, label, unit, min, max, step, value }        // número; step: 1 mantém inteiros
{ key, label, options: [['id', 'Texto']], value }  // escolha; os ids são texto
{ key, label, value: true }                        // liga e desliga
{ key, label, value: 'texto', max: 20 }            // texto curto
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
    step('Nome', { turn, tilt, zoom }, [[a, { parametro: valor }]]); // pelo menos uma etapa
  },
}
```

`x` e `y` vão de -450 a 450. `tilt` 0 olha de cima e 90 olha de frente; de 60 a 80 costuma funcionar. `turn` gira em torno de Z. `zoom` vai de 40 a 180. As mudanças de uma etapa partem dos valores iniciais da peça e são interpoladas na transição. Três etapas com uma ideia cada contam melhor a história do que seis vistas.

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
