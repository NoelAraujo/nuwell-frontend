# Tour do Nuwell: Sistema Solar

Demonstração pública de **11 slides** sobre o Sistema Solar. O texto é 100% autoral em pt-BR, os números astronômicos vêm da tabela compartilhada do tema e as quatro imagens são de domínio público da NASA. O deck usa os blocos mais comuns do Nuwell e serve como ponto de partida para quem está conhecendo o editor.

**Público:** quem abre o Nuwell pela primeira vez. **Objetivo:** mostrar, em poucos minutos, como texto, imagem, matemática, dados, tempo, código e atividade convivem no mesmo arquivo.

| Slide | Blocos | O que experimentar |
| --- | --- | --- |
| 1 | `dinamico` (capa) | Trocar estilo, paleta e velocidade do fundo animado. |
| 2 | `lista`, `figura` | Reordenar as paradas do roteiro e trocar a legenda e a fonte da imagem do Sol. |
| 3 | `texto`, `caixa`, `figura` | Editar a comparação de escala, mudar o estilo da caixa e substituir a imagem da Terra. |
| 4 | `equacao`, `citacao` | Editar o LaTeX de $T^2 = a^3$ e a legenda; reescrever a citação de síntese. |
| 5 | `tabela`, `indicador`, gráfico | Alterar uma distância ou um período e ver a tabela e o gráfico se refazerem; trocar o tipo de gráfico. |
| 6 | `equacao`, `caixa` | Editar a equação $M = E - e\,\sin E$ e explicar o método de aproximações sucessivas. |
| 7 | `timeline` | Acrescentar um marco, alternar o marcador e mudar a orientação da linha do tempo. |
| 8 | `codigo`, `caixa` | Mudar as linhas destacadas, executar o código no navegador e conferir os períodos calculados. |
| 9 | `figura` (duas) | Trocar as imagens de Júpiter e Saturno; ajustar legenda, fonte e ponto de foco. |
| 10 | `atividade` (quiz) | Abrir o quiz para a turma, testar a resposta e usar as opções como discussão. |
| 11 | `texto`, `caixa` | Reescrever o fechamento e o convite para adaptar o tour a outra turma. |

## Como abrir

A demonstração é a apresentação inicial do app. Para abrir o projeto localmente:

```bash
npm ci
npm run dev
```

Para validar apenas o arquivo do deck, com o editor local no ar (a URL padrão é `http://127.0.0.1:5190`):

```bash
python3 montar_demo.py > proposta.ndjson
cp proposta.ndjson deck.ndjson
python3 nuwell.py conferir --arquivo proposta.ndjson
```

## Como foi feito e como editar

`deck.ndjson` é gerado por `montar_demo.py` e validado/aplicado com `nuwell.py` (veja `SKILL.md`). Não edite o NDJSON à mão:

```bash
python3 montar_demo.py > proposta.ndjson
cp proposta.ndjson deck.ndjson
python3 nuwell.py conferir --arquivo proposta.ndjson
python3 nuwell.py aplicar --arquivo proposta.ndjson --base REVISAO
```

## Créditos das imagens

As quatro imagens estão em `imagens/` e são de domínio público da NASA. A tabela completa, com NASA ID, data e link de cada ficha, está em `CREDITOS.md`.

- `imagens/sol.jpg` — NASA/GSFC/Solar Dynamics Observatory (PIA26681)
- `imagens/terra.jpg` — NASA (PIA18033)
- `imagens/jupiter.jpg` — NASA/JPL-Caltech/SwRI/MSSS (PIA21772)
- `imagens/saturno.jpg` — NASA/JPL/Space Science Institute (PIA06193)

O uso das imagens não sugere endosso da NASA. Não há logotipo nem insígnia da agência no deck.
