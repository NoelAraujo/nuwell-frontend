# Plano: circuito em TikZ → laboratório de eletrônica 3D

A pessoa escreve o circuito em `circuitikz`; o editor desenha o esquema e monta o mesmo circuito em 3D, na
protoboard ou na bancada, com as peças `elx-` e a simulação que já existem.

**Situação:** o leitor está pronto como protótipo (`src/lib/cenas3d/circuits/tikz.js`, testes em
`scripts/circuitos-tikz.test.mjs`). A colocação foi ensaiada fora do projeto (ver "Colocação"). Interface e CLI não
foram começadas.

## O que o projeto já tem

| Parte | Situação |
| --- | --- |
| Desenhar `circuitikz` | Já funciona: o TikZJax embarcado traz o circuitikz 1.8.5 e `lib/tikz/source.ts` acrescenta o pacote ao ver `\begin{circuitikz}`. `scripts/grupos/tikz.test.mjs` compila um circuito no navegador. |
| Compilador TikZ próprio | Recusa circuitikz (`proprio/cobertura.ts`) e só devolve traços. Não serve de base: no desenho pronto já não se sabe o que é resistor nem o que está ligado. |
| Circuito → simulação | `netlist.js`, `solver.js` e `sim.js`, com as peças de `catalog/eletronica/`. |
| Protoboard | `elx-protoboard` e `boardLayout()` em `look.js`, com `links` por tira. |

Por isso o caminho é ler o código-fonte, e não a imagem. O TeX continua responsável só pelo desenho.

## Etapas da conversão

```
código ─► lerCircuitikz() ─► { pecas, nos, componentes, fios, erros, avisos } ─► colocar ─► cena com part()
             tikz.js (pronto)                                                    colocacao.js (a fazer)
                                          └──► pecasSemPosicao() ─► createSim: simula o esquema e confere a montagem
```

`pecas` diz, para cada peça do catálogo, os parâmetros e em que nó está cada terminal. É tudo o que a colocação
precisa saber; `componentes` e `fios` levam também a posição no desenho, para a bancada imitar o esquema.

## Como a ligação é decidida

O leitor calcula as coordenadas como o TikZ e junta o que se encosta (até 0,02 cm):

- Ponta de fio, canto, terminal ou bolinha sobre um condutor liga, inclusive no meio dele (T).
- Dois fios que só se cruzam **não** ligam. Com `node[circ]` no cruzamento, ligam.
- Entre a ponta e o símbolo de um `to[...]` há fio, e encostar nele liga. Encostar no símbolo não liga e gera aviso.
- Todos os `ground` são um nó só. `vcc`/`vee` com o mesmo texto também.
- Setas, linhas tracejadas e retângulos são anotações.

As âncoras (`Q1.C`, `U1.out`, `pin 3`…) foram medidas com `\pgfpointanchor` no circuitikz 1.8.5 do sistema, cujos
arquivos são idênticos aos embarcados. Giro, espelho, `scale`, `anchor=` e `bipoles/length` seguem a ordem do TikZ. As
polaridades foram conferidas em uma folha renderizada. **Ao atualizar o circuitikz embarcado, meça de novo.**

## Subconjunto aceito

| Grupo | Aceito |
| --- | --- |
| Comandos | `\draw`, `\path`, `\node`, `\coordinate`, `scope`, `\ctikzset{bipoles/length}`, `\def`/`\newcommand` numéricos |
| Coordenadas | `(x,y)` com unidade e conta, polar, `++`, `+`, nomes e âncoras, `(A \|- B)`, `$(A)+(1,0)$`, `$(A)!0.5!(B)$`, `cycle` |
| Trechos | `--`, `\|-`, `-\|`, `to[...]`, `..controls..`, nós no meio do trecho |
| Passivos | `R`, `vR`, `pR` (com `wiper`), `ldR`, `thRn`, `C`, `eC`, `cC`, `pC`, `L`, `fuse` |
| Semicondutores | `D`, `sD`, `zD`, `leD`, `pD`; `npn`, `pnp`, `nmos`, `pmos`, `nfet`, `pfet`, `nigfete`, `pigfete` |
| Fontes | `V`, `battery`, `battery1`, `battery2`, `sV`, `sqV`, `tV`, `vcc`/`vdd`/`vee`/`vss` com valor |
| Controle e saída | chaves e botões, `spdt`, `lamp`, `bulb`, `loudspeaker`, `buzzer`, `elmech` (motor), `voltmeter`, `ammeter` |
| Integrados | `op amp` (741; LM358 ou LM393 pelo texto), portas de 2 entradas e `not`, `dipchip` com o nome do CI (555, 741, LM358, LM393, 7400/02/04/08/32/86, 7474, 4027) |
| Valores | `1k`, `4k7`, `10\,k\Omega`, `\SI{}{}`, `1<\kilo\ohm>`, `100n`, em `R=`, `l=` ou `a=` |

**Fora desta versão, com erro que diz o motivo:** `\foreach`, `\tikzset` com estilos de componente, `right=of`,
fontes de corrente e controladas (não há peça), transformador, JFET, tiristores, portas de 3 entradas ou XNOR,
`flipflop`, transistor em `to[Tnpn]`, vetores `x=`/`y=`.

O que o TikZ não diz vai em um comentário, que o TeX ignora: `% nuwell: R1 peca=elx-ldr luz=30`.

### O que o leitor completa sozinho (sempre com aviso)

- Valor ausente: um padrão da peça (resistor 1 kΩ, por exemplo).
- Amp-op sem alimentação desenhada: fonte de ±12 V. Porta lógica: 5 V. Exige um `ground`.
- `node[vcc]{5V}` sem fonte: uma fonte de 5 V entre o trilho e o terra. `+12V` e `-12V` juntos: fonte dupla.
- Valor que a peça não tem: a mais próxima (zener, fusível, NTC) ou outra que sirva (4,7 Ω → resistor de potência).

## Colocação

### Protoboard (padrão)

Geometria de `boardLayout()`: tiras de 5 furos em cada metade, trilhas em y = ±93,75 e ±106,25. O estado é um mapa
**tira → nó**, e a regra que garante a correção é uma só: *uma tira nunca recebe dois nós*.

1. **Trilhas.** Terra nas duas −; a alimentação com mais terminais na + de cima; a segunda (V− ou outra tensão) na
   + de baixo, com o aviso de que ali o "+" impresso não vale.
2. **Fora da placa**, atrás dela: fontes, geradores, instrumentos, motor, lâmpada e o que não cabe em furos.
3. **Ordem:** primeiro os CIs, a cavalo no canal; depois, sempre a peça com mais nós já presentes na placa.
4. **Cada peça:** testa todas as colunas, linhas e giros de 90°. Vale a posição cujos furos existem e estão livres,
   cujas tiras estão vazias ou já são do nó certo, e cujo corpo não invade outro. Escolhe a mais barata:
   10 por tira nova de um nó que já existe (será um jumper), mais a distância até ele, mais um peso pequeno por se
   afastar do centro. Reaproveitar uma tira custa zero, e é isso que dispensa fios.
5. **Jumpers:** cada tira com nó de alimentação vai à trilha; as outras tiras do mesmo nó são ligadas em cadeia da
   esquerda para a direita. Nenhuma tira passa de 5 furos: reservam-se 2 para jumpers.
6. **Cores:** vermelho no positivo, preto no terra, e uma cor fixa por nó no resto.
7. **Não coube:** tenta a placa grande; depois, a bancada.
8. **Conferência obrigatória:** monta a cena, refaz as ligações com `connect()` e compara com `pecas`. Diferença é
   defeito da colocação e impede gravar.

RESULTADO_DO_ENSAIO

Falta para ficar com cara de montagem feita à mão: larguras reais de cada peça (o ensaio usa uma só), uma passada de
melhoria (mover uma peça por vez enquanto o custo cair) e jumpers que desviem das peças.

### Bancada

Para circuitos pequenos ou peças grandes: posição do desenho × 50 mm por cm, arredondada para 25 mm; bipolos com
terminais em ±50 mm no sentido do desenho; cada fio vira `elx-fio`. A bancada vai de −450 a 450 mm; se passar, usa-se a protoboard.

## Erros e avisos

Todos trazem `codigo`, `mensagem`, `linha` e `coluna`. Erro impede montar; aviso, não. O leitor continua depois do
primeiro erro. Exemplos: "Componente desconhecido: to[Resistr]; quis dizer "resistor"?", "Os fios se cruzam em (2; 1)
sem ligação. Se ligam, ponha node[circ]{} ali.", "Pontas a 0,08 cm em (2; 0): não se encostam, então não liguei."

## Etapas de implementação

1. **Leitor** — protótipo pronto. Falta `tikz.d.ts` para uso em TypeScript.
2. **`circuits/colocacao.js`** (puro) com a conferência e testes de ligação e de tensão, depois que a protoboard estabilizar.
3. **CLI:** `formas3d.mjs circuito-tikz ARQUIVO.tex CENA [--bancada]`, com erros no formato `arquivo:linha:coluna`.
4. **Editor:** em Adicionar → Eletrônica, "Do TikZ": código à esquerda com erros na linha, esquema desenhado pelo
   TikZJax e "Montar". A leitura leva milissegundos e responde a cada tecla; o desenho do TeX chega depois.
5. **Fonte guardada na cena**, para editar e remontar. Remontar troca só as peças que mudaram e mantém as que a
   pessoa moveu.
6. **Ampliações** por demanda: `\foreach`, transformador (há peça), dois amp-ops no mesmo LM358.

## Decisões do usuário

1. **Montagem padrão:** protoboard sempre (proposta) ou perguntar a cada vez?
2. **Bateria desenhada:** bateria real, com resistência interna (proposta; 9 V nova dá cerca de 9,5 V), ou fonte de
   valor exato, que bate com a conta do caderno?
3. **Alimentação omitida:** completar com aviso (proposta) ou exigir que esteja no desenho?
4. **Cruzamento sem bolinha:** não ligar e avisar (proposta) ou tratar como erro?
5. **Peças sem modelo** (fonte de corrente, JFET): criar peças ou manter o erro?
6. **Volta do 3D para o TikZ:** faz parte do objetivo? Muda a etapa 5.
