"""Modo `guiada`: PDF -> aula para projetar, com uma ideia por tela e deduções que andam a cada clique.

O modelo escreve só o conteúdo, em três passos: roteiro da aula inteira, slides de cada trecho (em paralelo) e
revisão contra as páginas. Grade, cor, animação e moldura das figuras saem daqui, sempre iguais. O que o harness
consegue conferir sozinho (LaTeX, cifrões, tamanho das notas, alvo da conta) volta ao modelo como lista de defeitos.
"""
import base64
import copy
import json
import math
import re
import queue
import subprocess
import threading
import time
from concurrent.futures import ThreadPoolExecutor
from pathlib import Path

from .ollama import Cancelamento

RAIZ = Path(__file__).resolve().parents[2]
LATEX = Path(__file__).with_name('extensoes') / 'latex.mjs'
PAGINAS, POR_GRUPO, JUNTOS, CONSERTOS = 3, 3, 12, 2
DEMORA = 60  # segundos até um pedido ganhar uma cópia concorrente
NOTA_MAXIMA, LINHA_MAXIMA = 120, 62

_S = {'type': 'string'}
_N = {'type': 'number'}


def _obj(obrigatorios, **campos):
    return {'type': 'object', 'required': obrigatorios, 'properties': campos}


def _lista(itens):
    return {'type': 'array', 'items': itens}


MOLDES = ('conta', 'pilha', 'figura', 'figura_formula', 'figuras', 'formula', 'trajetoria', 'codigo', 'tabela')
ESQUEMA_ROTEIRO = _obj(['inventario', 'slides'], notacao=_lista(_S),
                       inventario=_lista(_obj(['pagina', 'itens'], pagina={'type': 'integer'}, itens=_lista(_S))),
                       slides=_lista(_obj(['titulo', 'parte', 'molde', 'paginas', 'conteudo'], titulo=_S, parte=_S,
                                          molde={'type': 'string', 'enum': list(MOLDES)}, paginas=_lista({'type': 'integer'}),
                                          conteudo=_S)))
_PLANO = _obj(['depois_de', 'titulo', 'parte', 'molde', 'paginas', 'conteudo'], depois_de={'type': 'integer'}, titulo=_S, parte=_S,
              molde={'type': 'string', 'enum': list(MOLDES)}, paginas=_lista({'type': 'integer'}), conteudo=_S)
ESQUEMA_COBERTURA = _obj(['slides'], slides=_lista(_PLANO), trocar=_lista(_obj(['n', 'molde', 'conteudo'], n={'type': 'integer'}, titulo=_S,
                         molde={'type': 'string', 'enum': list(MOLDES)}, conteudo=_S)))
ESQUEMA_ERRATA = _obj(['slides'], slides=_lista(_obj(['pagina', 'expressao', 'conferencia', 'certa', 'correcao'], pagina={'type': 'integer'}, expressao=_S,
                      conferencia=_S, certa={'type': 'boolean'}, correcao=_S)))
ESQUEMA_COSTURA = _obj(['aula', 'slides'], aula=_S, notacao=_lista(_S), slides=_lista(_obj(
    ['n', 'titulo', 'parte'], n={'type': 'integer'}, titulo=_S, parte=_S)))
_LINHA = _obj(['latex', 'nota'], latex=_S, nota=_S)
_PASSO = _obj(['nome', 'latex'], nome=_S, latex=_S, nota=_S, conta=_lista(_LINHA))
_FIGURA = _obj(['tikz'], tikz=_S, legenda=_S)
_CURVA = _obj(['nome', 'x', 'y', 'z', 't0', 't1'], nome=_S, x=_S, y=_S, z=_S, t0=_N, t1=_N, aceleracao={'type': 'boolean'})
_ETAPA = _obj(['nome', 'nota', 'andamento'], nome=_S, nota=_S, andamento=_N, giro=_N, inclinacao=_N)
ESQUEMA_SLIDES = _obj(['slides'], slides=_lista(_obj(
    ['titulo', 'parte', 'molde'], titulo=_S, parte=_S, molde={'type': 'string', 'enum': list(MOLDES)}, dados=_S, objetivo=_S,
    passos=_lista(_PASSO), figuras=_lista(_FIGURA), formula=_S, frase=_S, curvas=_lista(_CURVA), etapas=_lista(_ETAPA),
    linguagem=_S, codigo=_S, linhas_destacadas=_lista({'type': 'integer'}), cabecalhos=_lista(_S), celulas=_lista(_lista(_S)))))

ESTILO = r"""Você prepara aulas de ciências exatas para projetar em sala. O professor fala; a tela mostra só o que ele aponta.

Princípios:
- Uma ideia por slide. Uma conta com duas componentes, dois casos ou dois itens (a), (b) vira um slide para cada um.
- Poucas fórmulas por vez. O aluno sempre sabe para onde olhar, porque só uma coisa está em destaque.
- Cada clique responde "o que mudou e por quê". Nenhuma passagem de álgebra some: quem deriva, integra, substitui ou
  simplifica mostra isso, com um comentário curto ao lado.
- Rigor de universidade: mesmo nível do material, exemplo com letras continua com letras, caso numérico vem depois do geral.
- Sem quiz, sem "tente adivinhar", sem "preveja", sem caixas de aviso, sem resumo do que já foi dito, sem comentar o PDF.
- Título curto (até 55 letras), que afirma ou pergunta algo que o slide responde: "A corrente cai pela metade a cada RC",
  "Quanto tempo leva para esvaziar?". Nunca só o nome do tema. Fórmula em título vai entre cifrões.
- Português do Brasil simples, com acentos. Frases curtas, sem jargão desnecessário.

Moldes (campo `molde`):
- conta: dedução com conta à parte. É o principal: use sempre que uma linha vira outra por cálculo.
- pilha: 2 a 4 linhas que se somam na tela, cada uma com seu comentário: definições, dados do problema, lista de resultados,
  casos. As linhas não derivam uma da outra.
- figura: uma figura grande em TikZ que se explica por etapas, com a informação escrita dentro dela.
- figura_formula: figura em cima e, embaixo, 2 a 4 fórmulas comentadas que entram uma de cada vez no mesmo lugar.
- figuras: 2 ou 3 figuras pequenas lado a lado, que entram uma por clique: casos, antes e depois, gráficos de x, v e a.
- formula: uma única fórmula grande, com \underbrace nomeando cada parte, e uma frase embaixo. Para enunciar um exemplo ou
  ler o significado de um resultado importante.
- trajetoria: cena 3D de um ponto que se move, a partir de x(t), y(t), z(t) com números. Só quando há movimento no espaço
  ou no plano cuja forma interessa.
- codigo: um trecho de programa que está no material, com uma frase embaixo. Só para código do material.
- tabela: valores em linhas e colunas: matriz de adjacência, vetor indexado, rastreio de um algoritmo, comparação de custos.
"""

ROTEIRO = ESTILO + r"""
Agora escreva só o ROTEIRO, em ordem, do trecho de páginas pedido. O texto das outras páginas serve para você saber o que já foi visto e o que virá:
não planeje slides para elas.

1. `inventario`: para cada página, tudo o que ela traz: definições, fórmulas, hipóteses, exemplos com todos os dados, itens (a), (b)...,
   deduções, figuras, observações, valores numéricos.
2. `notacao`: os símbolos do trecho e como escrevê-los em LaTeX.
3. `slides`: a sequência. Todo item do inventário aparece em algum slide. De 2 a 3 slides por página com conteúdo;
   páginas repetidas contam uma vez. Capa, sumário e rodapé não viram slide.
   Se o material já é uma apresentação, com pouca coisa por página, junte: páginas seguidas que só acrescentam um item, ou que
   animam o mesmo exemplo, viram um slide só.
   - `conteudo`: o que o slide mostra, com as fórmulas de partida e de chegada em LaTeX e os passos do meio. Seja específico: outra
     pessoa vai escrever o slide só com isso e a página.
   - `parte`: a parte da aula ("Descarga do capacitor", "Exemplo 2 · (b)"). Slides seguidos do mesmo assunto têm a mesma parte.
   - Varie os moldes conforme o conteúdo. A maioria é conta ou pilha. Cerca de um em cada quatro tem figura ou cena, e sempre
     onde o assunto é uma situação no espaço, um gráfico ou uma comparação de casos.
   - Exemplo ou exercício começa por um slide de enunciado, com todas as fórmulas e dados, e depois um slide por item. Se o material usa uma
     expressão que não mostra (o enunciado ficou de fora), reconstrua-a pelas respostas e diga isso em `conteudo`. Nunca faça um slide só com a pergunta.
   - Uma conta de uma linha não é slide: junte à conta em que ela é usada.
   - Resultado importante recebe uma dedução e depois um slide que lê o significado de cada termo.
   - Se um resultado pode ser conferido (derivar de volta, t = 0, dimensões, caso limite), faça um slide de conferência curto.
"""

ERRATA = r"""Você confere o material de uma aula de ciências exatas antes de ela ser refeita. Para CADA fórmula ou resultado das páginas pedidas, um item em `slides`:
- expressao: a fórmula como está na página, em LaTeX, copiada símbolo por símbolo da imagem (expoentes, índices, vetores), sem consertar.
- conferencia: a checagem curta que você fez: dimensão de cada termo da soma, derivar ou integrar de volta, caso limite, a forma vetorial contra as
  componentes, a mesma fórmula em outra página, refazer a conta numérica.
- certa: true só se a checagem fecha para o que está escrito, não para o que o autor quis dizer.
- correcao: a versão certa quando certa é false; senão, vazio. Notação abreviada, falta de rigor e estilo não são erro.
  Alternativa ou afirmação de uma questão, que o aluno deve julgar, também não é erro: não a liste.
"""

COBERTURA = ESTILO + r"""
Você confere o roteiro de uma aula contra o inventário do material. Devolva em `slides` só os slides que FALTAM, com `depois_de` = número do slide atual que vem antes
(0 para o começo), e em `trocar` os que precisam de outro molde ou conteúdo. `conteudo` traz as fórmulas de partida e chegada e os passos.
Procure:
- item do inventário (fórmula, resultado, hipótese, observação, dado) que nenhum slide mostra;
- exemplo sem slide de enunciado com a expressão de que ele parte;
- dedução que pula o caminho entre a definição e o resultado, ou resultado importante sem um slide `formula` que leia cada termo;
- resultado que merece um caso notável: valor máximo, caso limite, comparação de dois casos, como muda se um dado dobra;
- onde falta imagem. O programa informa quantos slides têm figura ou cena; o certo é cerca de um em cada quatro, espalhados pela aula: situação física antes da conta
  (figura com \etapa), gráficos do resultado (figuras), geometria junto das fórmulas (figura_formula) e, se há ponto em movimento no espaço ou no plano, uma ou duas
  cenas `trajetoria` com números.
Se nada falta, devolva listas vazias. Não repita o que já existe.
"""

COSTURA = ESTILO + r"""
O roteiro foi escrito em trechos, por pessoas diferentes. Receba a lista de slides e devolva a sequência final, só com {n, titulo, parte}, na ordem em que serão
projetados; `n` é o número do slide na lista recebida.
- Tire só slide que repete outro (mesma conta, mesmo resultado). Na dúvida, mantenha. Não invente slides.
- `parte` igual para slides seguidos do mesmo assunto, curta e em português ("Descarga do capacitor", "Exemplo 2 · (b)").
- `titulo` diferente em cada slide e fiel ao conteúdo dele: afirma ou pergunta o que o resultado final do slide responde. Mude só os que nomeiam o tema ou se repetem.
- `aula`: o título da aula inteira, sem número nem instituição. `notacao`: um jeito só de escrever cada símbolo, em LaTeX.
"""

ESCRITA = ESTILO + r"""
Agora escreva os slides pedidos do roteiro, na ordem, um objeto por slide. Não junte nem pule slides.
Preencha só os campos do molde.

CONTA — `passos`: de 2 a 4 linhas principais. Cada passo tem:
  - latex: a linha inteira, com \alvo{...} em volta do trecho que vai mudar no próximo passo (um só trecho).
  - nota: o que fazer com o alvo, ou por que ele muda. Uma frase de até 90 letras. Ela aparece ao lado do alvo.
  - conta: as linhas do cálculo do alvo, feito à parte, uma por clique, cada uma {latex, nota}. A primeira linha já é a primeira
    transformação do alvo (o alvo aparece sozinho no topo, não o repita). A última é o que substitui o alvo na linha principal.
    De 1 a 4 linhas, só com o trecho, sem repetir o lado esquerdo.
  - nome: rótulo de até 4 palavras ("Definição", "Trocar os limites", "Resultado").
  O último passo é o resultado: não tem alvo nem conta; pode ter uma nota que o interpreta.
  `dados`: o que já se sabe e será usado, curto, com $...$ ("$i=-\dfrac{\mathrm dq}{\mathrm dt}$"). `objetivo`: o que se procura ("$q(t)$").

PILHA — `passos`: 2 a 4, cada um {nome, latex, nota}, sem conta. A nota explica a própria linha. \alvo{...} é opcional e marca o
  símbolo de que a nota fala.

FIGURA — `figuras` com um item. Use \etapa{1}{...}, \etapa{2}{...} (até 4) dentro do TikZ: cada uma surge em um clique, em destaque1, com um
  rótulo curto que diz o que observar; a anterior esmaece sozinha. Fora de \etapa fica a base, em preto e cinza. Largura até 11, altura até 5.

FIGURA_FORMULA — `figuras` com um item (largura até 11, altura até 3, sem \etapa) e `passos` como na pilha (2 a 4, uma fórmula curta cada).

FIGURAS — 2 ou 3 itens em `figuras`, todos do mesmo tamanho (até 5 por 4), cada um com `legenda` de até 8 palavras. Sem \etapa.

FORMULA — `formula`: uma linha com \underbrace{parte}_{\textcolor{destaque1}{\text{o que é}}} em cada parte que interessa. `frase`: uma frase de até 130 letras.
  Enunciado de exemplo: a `formula` é a expressão dada e a `frase` diz a situação e o que são as constantes.

TRAJETORIA — `curvas` (1 ou 2): x, y, z em função de t, em sintaxe simples (2*sin(2*t), 4*exp(-t/3), 10*t-4.9*t^2), com números escolhidos por você quando a
  aula usa letras; t0 e t1 em segundos; aceleracao true para mostrar a seta. Movimento plano fica com a coordenada vertical em z. `etapas` (2 ou 3): {nome, nota, andamento em % do percurso (0 a 100),
  giro da câmera em graus (-60 a 60), inclinacao (30 a 75; 75 olha quase de lado)}. A primeira mostra a partida, com andamento 0. A nota diz o que observar, até 130 letras.

CODIGO — `codigo`: o trecho do material sem mudar nomes nem lógica, indentado, uma instrução por linha, até 16 linhas de até 70 letras; método maior vira
  dois slides. Explicação em prosa vai na `frase` (até 130 letras), nunca solta no meio do código. `linguagem`: "java", "python", "c"...
  `linhas_destacadas`: os números das 1 a 3 linhas (a primeira é 1) de que a frase fala.

TABELA — `cabecalhos` e `celulas` (uma lista por linha, todas com o mesmo número de colunas que os cabeçalhos; até 10 linhas e 10 colunas) e `frase`
  que diz o que observar. Confira cada valor contra a imagem da página.

LaTeX: fórmulas sem cifrões em latex e formula; em título, nota, frase, dados, objetivo e legenda, matemática sempre entre $...$. Vetor \vec v, versor \hat x, diferencial
\mathrm dt, derivada \frac{\mathrm dv}{\mathrm dt}, decimal 1{,}5, unidade \text{m/s}. Linha principal com até 60 símbolos: se passar, dê nome a um pedaço ou divida. Não use \boxed,
\color, \\, & nem ambientes. Cor só em \textcolor{destaque1}{...}, e só na formula ou na figura.

TikZ: só o miolo do tikzpicture, sem pacotes, bibliotecas, scope ou scale; o programa cuida do tamanho. Cores permitidas: destaque1 (o que se deve olhar; um só elemento por vez), gray (eixos e apoio) e preto (o resto).
Traços: eixos [->,gray], curvas e vetores [very thick], [->,very thick]. Curva: \draw[very thick,domain=0:4,samples=80] plot (\x,{2*exp(-\x)}); ângulo de sin e cos em graus: sin(\x r).
Rótulos em \node, com $...$ para símbolos e {\small\textsf{texto}} para palavras. Calcule as posições: rótulo nunca em cima de linha, curva, seta ou outro rótulo; deixe 0,3 de distância e use anchor=west,
east, south ou north. Vetor velocidade é tangente à curva; confira os números da figura contra a física.

Exemplos (outros assuntos, só para o formato):
{"slides":[
{"titulo":"A carga cai exponencialmente","parte":"Descarga do capacitor","molde":"conta","dados":"$q(0)=Q$","objetivo":"$q(t)$","passos":[
 {"nome":"Separar variáveis","latex":"\\alvo{\\int_Q^{q}\\frac{\\mathrm dq^{\\prime}}{q^{\\prime}}}=-\\frac{1}{RC}\\int_0^t\\mathrm dt^{\\prime}","nota":"Carga de um lado, tempo do outro.","conta":[
  {"latex":"\\big[\\ln q^{\\prime}\\big]_Q^{q}","nota":"A primitiva de $1/q$ é $\\ln q$."},
  {"latex":"\\ln\\frac{q}{Q}","nota":"Diferença de logaritmos é o logaritmo da razão."}]},
 {"nome":"Integrar o tempo","latex":"\\ln\\frac{q}{Q}=-\\frac{1}{RC}\\alvo{\\int_0^t\\mathrm dt^{\\prime}}","nota":"$R$ e $C$ são constantes e ficam fora.","conta":[{"latex":"t","nota":"De $0$ até $t$, passou $t$."}]},
 {"nome":"Isolar a carga","latex":"\\alvo{\\ln\\frac{q}{Q}}=-\\frac{t}{RC}","nota":"A exponencial desfaz o logaritmo."},
 {"nome":"Resultado","latex":"q(t)=Q\\,e^{-t/RC}","nota":"Em $t=RC$ sobram $37\\%$ da carga."}]},
{"titulo":"Três grandezas descrevem o circuito","parte":"Descarga do capacitor","molde":"pilha","passos":[
 {"nome":"Tensão","latex":"V_C=\\frac{q}{C}","nota":"Mais carga, mais tensão entre as placas."},
 {"nome":"Corrente","latex":"i=-\\alvo{\\frac{\\mathrm dq}{\\mathrm dt}}","nota":"O sinal aparece porque a carga diminui."}]},
{"titulo":"Na água, o raio se aproxima da normal","parte":"Refração","molde":"figura","figuras":[{"tikz":"\\fill[gray,opacity=0.15] (-5,-2.4) rectangle (5,0);\\draw[gray] (-5,0) -- (5,0);\\draw[dashed,gray] (0,-2.4) -- (0,2.4);\\node[anchor=east] at (4.9,0.4) {\\small\\textsf{ar}};\\node[anchor=east] at (4.9,-0.4) {\\small\\textsf{água}};\\draw[->,very thick] (-2.3,2.3) -- (0,0);\\etapa{1}{\\draw[destaque1,very thick] (0,1) arc (90:135:1);\\node[destaque1] at (-0.55,1.4) {$\\theta_1$};}\\etapa{2}{\\draw[->,destaque1,very thick] (0,0) -- (1.45,-2.3);\\node[destaque1,anchor=west] at (1.4,-1.3) {\\small\\textsf{desvia para perto da normal}};}"}]},
{"titulo":"O que cada termo diz","parte":"Gás real","molde":"formula","formula":"\\underbrace{\\Big(P+\\frac{an^2}{V^2}\\Big)}_{\\textcolor{destaque1}{\\text{pressão corrigida}}}\\underbrace{(V-nb)}_{\\textcolor{destaque1}{\\text{volume livre}}}=nRT","frase":"Com $a=b=0$, volta a equação do gás ideal."}]}
"""

REVISAO = ESCRITA + r"""
Agora você é o REVISOR. Recebe as páginas do material, o trecho do roteiro e os slides já escritos. Devolva os mesmos slides, na mesma ordem, corrigidos e completos
(repita sem mudar o que já está bom). Confira, um por um:
1. Física e matemática: refaça cada conta, linha por linha: sinais, expoentes, limites, constantes, unidades, vetor de um lado e do outro.
2. Continuidade: a última linha da conta à parte é exatamente o que entra no lugar do alvo na linha principal seguinte. O resto da linha não muda sozinho.
3. Cobertura: todo dado, fórmula e resultado do roteiro para esse slide aparece, e nenhum passo de cálculo foi pulado.
4. Notas: explicam o porquê, são curtas e falam do que está destacado naquele clique.
5. Figuras: posições calculadas, rótulos sem sobreposição, nada fora da área, tangentes e proporções certas.
6. Título: afirma ou pergunta exatamente o que o último passo responde. Se não combina com o conteúdo, reescreva.
Se houver uma lista de defeitos encontrados pelo programa, corrija todos.
"""

OLHAR = ESCRITA + r"""
Agora você confere a IMAGEM de um slide pronto. Recebe a captura e o JSON dele. Olhe a figura como aluno do fundo da sala: rótulo em cima de linha, seta, curva ou
outro rótulo; rótulo longe do que nomeia; texto cortado ou pequeno; vetor na direção errada; curva que não corresponde à física; muito espaço vazio; mais de um elemento em destaque sem razão.
Fora do modo apresentação, todas as \etapa aparecem juntas na imagem: trechos de etapas diferentes também não podem se sobrepor.
Se estiver bom, devolva {"slides":[]}. Se houver defeito visível, devolva o slide inteiro corrigido, mudando só o necessário.
"""


# --- conferência sem modelo ---------------------------------------------------

_MATEMATICA = re.compile(r'(?<!\\)\$([^$]+)(?<!\\)\$')


def _tamanho(latex):
    """Símbolos visíveis, para estimar a largura da linha."""
    s = re.sub(r'\\(?:text|mathrm|textsf)\{([^{}]*)\}', r'\1', latex)
    s = re.sub(r'\\(?:d?frac|big|Big|left|right|vec|hat|dot|alvo|displaystyle|,|;|!|quad|qquad)(?![a-z])', '', s)
    return len(re.sub(r'\\[a-zA-Z]+', 'x', re.sub(r'[{}^_\s&]', '', s)))


def _textos(s):
    """(onde, texto com $...$) de um slide."""
    for campo in ('titulo', 'dados', 'objetivo', 'frase'):
        if s.get(campo):
            yield campo, s[campo]
    for i, p in enumerate(s.get('passos') or [], 1):
        yield 'passo %d, nota' % i, p.get('nota') or ''
        yield 'passo %d, nome' % i, p.get('nome') or ''
        for j, c in enumerate(p.get('conta') or [], 1):
            yield 'passo %d, conta %d, nota' % (i, j), c.get('nota') or ''
    for i, e in enumerate(s.get('etapas') or [], 1):
        yield 'etapa %d, nota' % i, e.get('nota') or ''
    for i, f in enumerate(s.get('figuras') or [], 1):
        yield 'figura %d, legenda' % i, f.get('legenda') or ''
    for i, linha in enumerate([s.get('cabecalhos') or []] + (s.get('celulas') or [])):
        for celula in linha:
            yield 'tabela, linha %d' % i, str(celula)


def _formulas(s):
    for i, p in enumerate(s.get('passos') or [], 1):
        yield 'passo %d, latex' % i, p.get('latex') or ''
        for j, c in enumerate(p.get('conta') or [], 1):
            yield 'passo %d, conta %d, latex' % (i, j), c.get('latex') or ''
    if s.get('formula'):
        yield 'formula', s['formula']
    for onde, texto in _textos(s):
        for m in _MATEMATICA.finditer(texto):
            yield onde, m[1]


def _erros_do_katex(formulas):
    try:
        feito = subprocess.run(['node', str(LATEX)], cwd=RAIZ, input=json.dumps(formulas), capture_output=True, text=True, timeout=60)
        return json.loads(feito.stdout)
    except (OSError, ValueError, subprocess.TimeoutExpired):
        return [None] * len(formulas)


_RELACAO = re.compile(r'=|[<>]|\\(?:approx|equiv|neq?|leq?|geq?|propto|sim|in|parallel|perp|Rightarrow|to|gt|lt)(?![a-zA-Z])')
_PONTO = r'\(\s*(-?[\d.]+)\s*,\s*(-?[\d.]+)\s*\)'
_ROTULO = re.compile(r'(?:\\node\s*(?:\[([^\]]*)\])?\s*at\s*%s|%s\s*node\s*(?:\[([^\]]*)\])?)\s*\{' % (_PONTO, _PONTO))
_RETA = re.compile(r'%s(?=\s*--\s*%s)' % (_PONTO, _PONTO))


def _rotulos(fonte):
    """[(texto, x0, y0, x1, y1)] em cm, com o tamanho estimado da letra de 10 pt."""
    saida = []
    for m in _ROTULO.finditer(fonte):
        fim, fundo = m.end(), 1
        while fim < len(fonte) and fundo:
            fundo += (fonte[fim] == '{') - (fonte[fim] == '}')
            fim += 1
        texto = re.sub(r'\\(?:small|footnotesize|scriptsize|tiny)(?![a-z])|\$', '', fonte[m.end():fim - 1])
        if not texto.strip():
            continue
        opcoes, x, y = m[1] or m[6] or '', float(m[2] or m[4]), float(m[3] or m[5])
        w, h = .1 + .17 * _tamanho(texto), .7 if 'frac' in texto else .36
        lado = re.search(r'anchor\s*=\s*([a-z ]+)', opcoes)
        lado = lado[1] if lado else ' '.join({'above': 'south', 'below': 'north', 'left': 'east', 'right': 'west'}[k]
                                            for k in re.findall(r'\b(above|below|left|right)\b', opcoes))
        x += (w / 2 + .1) * (('west' in lado) - ('east' in lado))
        y += (h / 2 + .1) * (('south' in lado) - ('north' in lado))
        saida.append((texto.strip(), x - w / 2, y - h / 2, x + w / 2, y + h / 2))
    return saida


def _corta(caixa, a, b):
    """A reta de a até b passa pelo miolo da caixa?"""
    _, x0, y0, x1, y1 = caixa
    mx, my = (x1 - x0) * .2, (y1 - y0) * .25
    return any(x0 + mx < a[0] + (b[0] - a[0]) * k / 40 < x1 - mx and y0 + my < a[1] + (b[1] - a[1]) * k / 40 < y1 - my for k in range(41))


def sobreposicoes(fonte):
    """Rótulos que caem uns sobre os outros ou sobre uma reta, pelas coordenadas escritas no TikZ."""
    if re.search(r'\\foreach|\\begin\{scope\}|shift', fonte):
        return  # as coordenadas escritas não são as finais
    caixas = _rotulos(fonte)
    for i, a in enumerate(caixas):
        for b in caixas[i + 1:]:
            if min(a[3], b[3]) - max(a[1], b[1]) > .06 and min(a[4], b[4]) - max(a[2], b[2]) > .06:
                yield 'os rótulos "%s" e "%s" se sobrepõem perto de (%.1f,%.1f)' % (a[0], b[0], max(a[1], b[1]), max(a[2], b[2]))
    for m in _RETA.finditer(re.sub(r'node\s*(?:\[[^\]]*\])?\s*\{(?:[^{}]|\{[^{}]*\})*\}', '', fonte)):
        x0, y0, x1, y1 = map(float, m.groups())
        for c in caixas:
            if _corta(c, (x0, y0), (x1, y1)):
                yield 'a reta (%g,%g)--(%g,%g) passa por cima do rótulo "%s"' % (x0, y0, x1, y1, c[0])


_PROIBIDO = re.compile(r'\\(boxed|color|begin|end|label|tag)(?![a-zA-Z])|\\\\')


def _prosa(formula):
    """Primeira palavra escrita direto no modo matemático, onde as letras saem coladas e em itálico."""
    fora = re.sub(r'\\(?:text|textbf|textit|mathrm|operatorname|mathbf|mathit)\*?\s*\{[^{}]*\}|\\(?:begin|end|textcolor|color)\{[^{}]*\}|\\[a-zA-Z]+', ' ', formula)
    achada = re.search(r'[^\W\d_]{5,}', fora)
    return achada[0] if achada else ''


def _nua(formula):
    return re.sub(r'\\alvo\b|\\[,;!]|[\s{}]', '', formula)


def _alvo(formula):
    """O que está dentro do primeiro \\alvo{...}."""
    inicio = formula.find('\\alvo{')
    if inicio < 0:
        return ''
    nivel, inicio = 0, inicio + len('\\alvo')
    for i in range(inicio, len(formula)):
        nivel += {'{': 1, '}': -1}.get(formula[i], 0)
        if not nivel:
            return formula[inicio + 1:i]
    return ''


def defeitos(slides):
    """Um texto por problema que dá para ver sem entender a física. Lista paralela a `slides`."""
    saida = [[] for _ in slides]
    lugar, formulas = [], []
    for n, s in enumerate(slides):
        achado = saida[n].append
        molde, passos = s.get('molde'), s.get('passos') or []
        for onde, f in _formulas(s):
            if not f.strip():
                achado('%s está vazio' % onde)
            lugar.append((n, onde))
            formulas.append(f)
            frase = max(re.findall(r'\\text\{([^{}]*)\}', f), key=len, default='')
            if len(frase) > 28 and not onde.startswith('formula'):
                achado('%s tem uma frase dentro da fórmula ("%s"): leve a frase para a nota' % (onde, frase[:40]))
            if _prosa(f):
                achado('%s tem palavras soltas na fórmula ("%s"): vão para a nota, ou dentro de \\text{} se forem um rótulo curto' % (onde, _prosa(f)))
            if _PROIBIDO.search(f):
                achado('%s usa %s, que não é permitido' % (onde, _PROIBIDO.search(f)[0]))
        for onde, t in _textos(s):
            if len(re.findall(r'(?<!\\)\$', t)) % 2:
                achado('%s tem cifrão sem par' % onde)
            fora = _MATEMATICA.sub('', t)
            if re.search(r'\\[a-zA-Z]+|(?<=\w)[_^]', fora):
                achado('%s tem LaTeX fora de $...$: %s' % (onde, fora[:60]))
            limite = {'titulo': 70}.get(onde, 160 if onde == 'frase' or onde.startswith('etapa') else NOTA_MAXIMA)
            if _tamanho(t) > limite:
                achado('%s tem %d letras; o máximo é %d' % (onde, _tamanho(t), limite))
        if molde in ('conta', 'pilha', 'figura_formula'):
            if not 2 <= len(passos) <= 6:
                achado('são %d passos; use de 2 a 4' % len(passos))
            for i, p in enumerate(passos, 1):
                if _tamanho(p.get('latex') or '') > LINHA_MAXIMA:
                    achado('passo %d tem uma linha longa demais (%d símbolos); divida ou dê nome a um pedaço' % (i, _tamanho(p['latex'])))
                if p.get('conta') and '\\alvo' not in p['latex']:
                    achado('passo %d tem conta, mas a linha não marca o \\alvo' % i)
                if p['latex'].count('\\alvo') > 2:
                    achado('passo %d tem mais de um \\alvo' % i)
                if any('\\alvo' in c['latex'] for c in p.get('conta') or []):
                    achado('passo %d: \\alvo não vai dentro da conta' % i)
            linhas = [_nua(p.get('latex') or '') for p in passos]
            for i, p in enumerate(passos, 1):
                if i > 1 and linhas[i - 1] == linhas[i - 2]:
                    achado('passo %d repete a linha do passo %d: cada linha tem de ser nova' % (i, i - 1))
                if p.get('conta') and re.match(r'\s*\\alvo\b', p['latex']) and _RELACAO.search(p['latex']) and _nua(p['latex']) == _nua(_alvo(p['latex'])):
                    achado('passo %d marca a igualdade inteira: o \\alvo é só o pedaço que a conta transforma' % i)
        if molde == 'conta' and passos:
            soltos = [i for i, p in enumerate(passos, 1) if not _RELACAO.search(p.get('latex') or '')]
            if soltos:
                achado('passo %s não é uma igualdade: cada linha principal traz os dois lados' % ', '.join(map(str, soltos)))
            if not any(p.get('conta') for p in passos):
                achado('o molde conta precisa de pelo menos uma conta à parte; se não há cálculo, o molde é pilha')
            if passos[-1].get('conta'):
                achado('o último passo é o resultado e não pode ter conta: acrescente a linha final')
            for i, p in enumerate(passos[:-1], 1):
                if not p.get('nota') and not p.get('conta'):
                    achado('passo %d não explica como chegar à linha seguinte' % i)
        figuras = s.get('figuras') or []
        if molde in ('figura', 'figura_formula') and len(figuras) != 1 or molde == 'figuras' and not 2 <= len(figuras) <= 3:
            achado('número de figuras errado para o molde: %d' % len(figuras))
        for i, f in enumerate(figuras, 1):
            fonte = f.get('tikz') or ''
            if fonte.count('{') != fonte.count('}'):
                achado('figura %d tem chaves sem par' % i)
            if 'destaque1' not in fonte and (molde != 'figuras' or i == len(figuras) and 'destaque1' not in str(figuras)):
                achado('figura %d não usa destaque1: destaque o que o aluno deve olhar' % i)
            for problema in list(sobreposicoes(fonte))[:4]:
                achado('figura %d: %s' % (i, problema))
            if '\\etapa' in fonte and molde != 'figura':
                achado('figura %d usa \\etapa fora do molde figura' % i)
        if molde == 'figura' and figuras and '\\etapa' not in (figuras[0].get('tikz') or ''):
            achado('a figura não tem \\etapa: revele a informação por partes')
        if molde == 'formula' and not (s.get('formula') and s.get('frase')):
            achado('faltam formula e frase')
        elif molde == 'formula' and not _RELACAO.search(s['formula']):
            achado('a formula não tem igualdade: mostre a expressão inteira, ou use outro molde')
        if molde == 'codigo':
            linhas = (s.get('codigo') or '').strip('\n').split('\n')
            if not (s.get('codigo') or '').strip() or not s.get('frase'):
                achado('faltam codigo e frase')
            if len(linhas) > 18 or max(map(len, linhas)) > 76:
                achado('o código tem %d linhas e até %d letras por linha; o máximo é 16 por 70' % (len(linhas), max(map(len, linhas))))
        if molde == 'tabela':
            colunas = len(s.get('cabecalhos') or [])
            if not colunas or not s.get('celulas') or not s.get('frase'):
                achado('faltam cabecalhos, celulas ou frase')
            if any(len(linha) != colunas for linha in s.get('celulas') or []):
                achado('há linha com número de células diferente do cabeçalho (%d)' % colunas)
            if colunas > 11 or len(s.get('celulas') or []) > 12:
                achado('a tabela é grande demais; o máximo é 10 linhas por 10 colunas')
        if molde == 'trajetoria' and not (s.get('curvas') and s.get('etapas')):
            achado('faltam curvas e etapas')
        for i, c in enumerate(s.get('curvas') or [], 1):
            for eixo in 'xyz':
                sobra = re.sub(r'\b(sin|cos|tan|exp|sqrt|log|abs|pi|t)\b|[\d.+\-*/^() ]', '', str(c.get(eixo, '')))
                if sobra or not str(c.get(eixo, '')).strip():
                    achado('curva %d, %s(t): só t, números, sin, cos, exp, sqrt e pi; veio "%s"' % (i, eixo, c.get(eixo)))
    for (n, onde), erro in zip(lugar, _erros_do_katex(formulas) if formulas else []):
        if erro:
            saida[n].append('%s não compila: %s' % (onde, erro))
    return saida


# --- montagem ----------------------------------------------------------------

_ANIMACAO = {'mode': 'reveal', 'appearStyle': 'fade', 'spotlightStyle': 'box', 'speed': 1, 'equationMorph': False,
             'equationMorphStyle': 'fade', 'equationMorphCompletionView': 'last',
             'granularity': {'block': 'block', 'table': 'table', 'code': 'block', 'text': 'block', 'list': 'item'}}
_APAGADAS = re.compile(r'(?<![a-zA-Z\\$])(?:blue|azul|green|verde|red|vermelho|purple|roxo|violet|orange|laranja|teal|cyan|magenta|brown)(?:![\d]+)?(?![a-zA-Z])')
_NEUTRAS = re.compile(r'(?<![a-zA-Z\\])(?:gray|black)![\d.]+(?:!\w+)?')


def moldura(corpo, escala=1.6, largura=0):
    """Figura completa. `largura`, em cm, é o que cabe na coluna sem o bloco inteiro encolher."""
    corpo = re.sub(r'\\(?:usepackage|usetikzlibrary|definecolor)(?:\[[^\]]*\])?(?:\{[^{}]*\})+', '', corpo)
    corpo = re.sub(r'\\(?:begin|end)\{(?:tikzpicture|document)\}(?:\[[^\]]*\])?', '', corpo).strip()
    corpo = re.sub(r'(-?)\{(?:Stealth|Latex|Triangle)(?:\[[^\]]*\])?\}(-?)', lambda m: '->' if m[1] else '<-' if m[2] else '', corpo)
    corpo = re.sub(r'\\(?:boldsymbol|bm)(?![a-zA-Z])', '', corpo)
    corpo = re.sub(r'\[[^\[\]]*\]', lambda m: _NEUTRAS.sub('gray', _APAGADAS.sub('destaque1', m[0])), corpo)
    corpo = re.sub(r'\\textcolor\{(?!destaque1|gray)[a-z!\d]+\}', r'\\textcolor{destaque1}', corpo)
    for nome, cor in CORES.items():
        corpo = re.sub(r'(?<=[\[,=])%s(?=[\],!])' % nome, cor, corpo)
    # Um scope que só encolhe tudo deixa a letra menor que a dos outros slides.
    corpo = re.sub(r'^\\begin\{scope\}\[\s*(?:x?scale\s*=\s*[\d.]+|transform shape|,|\s)+\](.*)\\end\{scope\}$', r'\1', corpo, flags=re.S)
    if largura:
        xs = [float(m[1]) for m in re.finditer(_PONTO, corpo)] or [0]
        escala = max(.7, min(escala, largura / (max(xs) - min(xs) or 1)))
    return '\\begin{tikzpicture}[scale=%.1f, transform shape, >=stealth]\n%s\n\\end{tikzpicture}' % (escala, corpo)


def _dedo(s, modo):
    passos = []
    for p in s['passos']:
        novo = {'nome': (p.get('nome') or '').strip(), 'latex': p['latex'].strip().strip('$')}
        if p.get('nota'):
            novo['nota'] = p['nota'].strip()
        if modo == 'conta' and p.get('conta'):
            novo['conta'] = [{'latex': c['latex'].strip().strip('$'), 'nota': (c.get('nota') or '').strip()} for c in p['conta']][:12]
        passos.append(novo)
    dados = {'ativo': True, 'modo': modo, 'nota': 'termo', 'passos': passos[:20]}
    for campo in ('dados', 'objetivo'):
        if modo == 'conta' and s.get(campo):
            dados[campo] = s[campo]
    if modo != 'conta':
        dados['independentes'] = True
    linhas = [re.sub(r'\\alvo(?![a-zA-Z])', '', p['latex']) for p in passos]
    return {'latex': '\\begin{aligned}\n%s\n\\end{aligned}' % ' \\\\\n'.join('&' + l for l in linhas), 'legenda': '', 'deducao': dados}


CORES = {'preto': 'black', 'cinza': 'gray', 'azul': 'destaque1', 'destaque': 'destaque1', 'vermelho': 'destaque1', 'verde': 'destaque1', 'laranja': 'destaque1'}


def _zoom(curvas):
    """Enquadra a curva acima do cartão da etapa: quanto mais alta em relação à largura, mais longe fica a câmera."""
    if len(curvas) > 1:
        return 165
    c, nomes = curvas[0], {n: getattr(math, n) for n in ('sin', 'cos', 'tan', 'exp', 'sqrt', 'pi', 'log')}
    faixas = []
    for eixo in 'xyz':
        try:  # `defeitos` já garantiu que só há t, números e essas funções
            valores = [eval(re.sub(r'\^', '**', str(c[eixo])), {'__builtins__': {}, 'abs': abs}, {**nomes, 't': c['t0'] + (c['t1'] - c['t0']) * k / 40})
                       for k in range(41)] if not re.search(r'[a-zA-Z]', re.sub(r'\b(sin|cos|tan|exp|sqrt|log|abs|pi|t)\b', '', str(c[eixo]))) else [0]
        except (ArithmeticError, ValueError, SyntaxError, TypeError, NameError):
            valores = [0]
        faixas.append(max(valores + [0]) - min(valores + [0]))
    return round(300 - 130 * faixas[2] / (max(faixas) or 1))


def _cena(s):
    curvas = s['curvas'][:2]
    pecas = []
    for i, c in enumerate(curvas):
        params = {e: str(c[e]) for e in 'xyz'}
        params.update(t0=c['t0'], t1=c['t1'], andamento=0, velocidade=True, coresDoTema=True, aceleracao=bool(c.get('aceleracao')))
        if len(curvas) == 1:
            params['eixosNaOrigem'] = True
        pecas.append({'id': 'ab'[i], 'peca': 'mat-trajetoria', 'x': (i * 2 - 1) * 97 if len(curvas) > 1 else 0, 'y': 0,
                      'nome': c.get('nome') or 'Partícula', 'params': params})
    etapas = []
    chao = all(re.fullmatch(r'\s*0*\.?0*\s*', str(c['z'])) for c in curvas)  # movimento no plano xy: só se vê de cima
    for e in s['etapas'][:4]:
        etapas.append({'nome': e['nome'], 'nota': e['nota'], 'vista': {
            'giro': 0 if chao else max(-70, min(70, e.get('giro', -28))),
            'inclinacao': 12 if chao else max(25, min(80, e.get('inclinacao', 66))),
            'zoom': _zoom(curvas), 'panY': .1},
            'params': {p['id']: {'andamento': max(0, min(100, e['andamento']))} for p in pecas}})
    return {'titulo': s['titulo'], 'montagem': {'pecas': pecas, 'marcas': [], 'etapas': etapas}}


def gravar(projeto, s):
    """Um slide do modelo no projeto, no molde pedido."""
    slide = projeto._criar_slide(s.get('parte') or 'Aula')
    molde, animacao = s['molde'], copy.deepcopy(_ANIMACAO)

    def por(tipo, dados, **extras):
        projeto._adicionar(tipo, dados)
        slide['blocos'][-1].update(extras)
        return slide['blocos'][-1]['i']

    def figura(f, escala=1.6, **extras):
        dados = {'tikz': moldura(f['tikz'], escala, 17.5 / len(s['figuras'])), 'tikzMotor': 'tex'}
        if f.get('legenda') and molde == 'figuras':  # nos outros moldes o título e as notas já dizem
            dados.update(legenda=f['legenda'], estiloLegenda='simples')
        return por('figura', dados, **extras)

    titulo = por('titulo', {'semSubtitulo': True, 'titulo': s['titulo']})
    linhas, areas = [1.3, 8.7], None
    if molde in ('conta', 'pilha'):
        areas = [[titulo], [por('equacao', _dedo(s, molde))]]
    elif molde == 'figura':
        areas = [[titulo], [figura(s['figuras'][0], 1.7)]]
    elif molde == 'figura_formula':
        areas, linhas = [[titulo], [figura(s['figuras'][0])], [por('equacao', _dedo(s, 'anota'))]], [1.3, 5, 3.7]
    elif molde == 'figuras':
        animacao['mode'] = 'grow'
        nomes = [figura(f, 1.5, abreEspaco=True) for f in s['figuras']]
        areas = [[titulo] * len(nomes), nomes]
    elif molde == 'formula':
        animacao['mode'] = 'grow'
        formula = por('equacao', {'latex': s['formula'], 'modoEscrita': 'latex', 'tamanho': 50, 'numerada': False, 'alinhamento': 'center'},
                      abreEspaco=True)
        frase = por('texto', {'texto': re.sub(r'\*\*(.+?)\*\*', r'\\textbf{\1}', s['frase'])}, abreEspaco=True, aparencia={
            'corFundo': 'var(--harmonia-background-0)', 'borda': 'var(--harmonia-background-2)', 'alinhamentoVertical': 'center'})
        areas, linhas = [[titulo], [formula], [frase]], [1.3, 6.5, 2.2]
    elif molde in ('codigo', 'tabela'):
        animacao['mode'] = 'grow'
        if molde == 'codigo':
            codigo = s['codigo'].strip('\n')
            total = codigo.count('\n') + 1
            principal = por('codigo', {'linguagem': (s.get('linguagem') or 'text').lower(), 'codigo': codigo, 'numeracao': True,
                                       'linhasDestacadas': sorted({n for n in s.get('linhas_destacadas') or [] if 0 < n <= total})})
        else:
            principal = por('tabela', {'cabecalhos': [str(c) for c in s['cabecalhos']], 'linhas': [[str(c) for c in l] for l in s['celulas']]})
        frase = por('texto', {'texto': re.sub(r'\*\*(.+?)\*\*', r'\\textbf{\1}', s['frase'])}, abreEspaco=True)
        areas, linhas = [[titulo], [principal], [frase]], [1.3, 7.2, 1.5]
    elif molde == 'trajetoria':
        animacao['mode'] = 'grow'
        slide['d']['fragmentacaoAutomatica'] = False
        areas = [[titulo], [por('cena3d', _cena(s))]]
    slide['d']['animacao'] = animacao
    slide['g'] = {'base': 'coluna', 'colunas': [1] * len(areas[0]), 'linhas': linhas, 'areas': areas, 'rolagem': True}


# --- olhar o slide pronto -------------------------------------------------------

def capturar(ndjson, numeros):
    """{número do slide: (diagnóstico, png)}, tudo no mesmo navegador e dentro do limitador de memória."""
    entrada = json.dumps({'deck': ndjson, 'alvos': [{'slide': n} for n in numeros]})
    for _ in range(600):
        feito = subprocess.run([str(RAIZ / 'scripts/teste-memoria-limitada.sh'), 'node', 'scripts/ferramentas/harness-captura.mjs'], cwd=RAIZ,
                               input=entrada, capture_output=True, text=True, timeout=330)
        if feito.returncode != 75:  # 75: outra verificação está usando o limitador
            break
        time.sleep(1)
    saida = {}
    for linha in feito.stdout.split('\n'):
        if linha.startswith('{'):
            d = json.loads(linha)
            saida[d['slide']] = (d, base64.b64decode(d.pop('png', '')))
    return saida


def olhar(autor, projeto, slides, emitir, rodadas=2):
    """O modelo vê as figuras prontas e corrige o que ficou ilegível ou errado. Devolve os slides corrigidos."""
    alvo = [i for i, s in enumerate(slides) if s['molde'] not in ('conta', 'pilha', 'codigo', 'tabela')]
    boas = {}  # a última versão de cada slide que apareceu sem erro
    for rodada in range(rodadas + 1):  # a volta final só confere o que a anterior mudou
        if not alvo:
            break
        fotos = {}
        for i in range(0, len(alvo), 12):
            fotos.update(capturar(projeto_de(slides).ndjson(), [n + 1 for n in alvo[i:i + 12]]))

        def ver(i):
            d, png = fotos.get(i + 1, ({}, b''))
            erros = [f['erro'] for f in d.get('figuras') or [] if f.get('erro')] + ([d['erro']] if d.get('erro') else [])
            if png and not erros:
                boas[i] = slides[i]
            if rodada == rodadas:
                if not erros:
                    return None
                if i in boas:
                    return boas[i]
            if slides[i]['molde'] == 'formula':  # sem figura, só interessa se a letra encolheu
                erros += ['a fórmula é larga demais e a letra ficou com %s px: encurte os nomes sob as chaves ou tire uma chave' % b['letra']
                          for b in d.get('blocos') or [] if (b['letra'] or 99) < 16]
            if not erros and (not png or slides[i]['molde'] == 'formula' or rodada == rodadas):
                return None
            try:
                r = autor.pedir(OLHAR, 'JSON do slide:\n%s\n\nDefeitos medidos pelo programa: %s' % (
                    json.dumps(slides[i], ensure_ascii=False), '; '.join(erros) or 'nenhum'), [png] if png else [], ESQUEMA_SLIDES, 'medium')
            except Exception:
                return None
            novo = (_limpos(r['slides'], [slides[i]]) or [None])[0]
            return novo if novo and len(defeitos([novo])[0]) <= len(defeitos([slides[i]])[0]) else None

        with ThreadPoolExecutor(JUNTOS) as fila:
            novos = dict(zip(alvo, fila.map(ver, alvo)))
        alvo = [i for i, n in novos.items() if n]
        for i in alvo:
            slides[i] = novos[i]
        emitir('resultado', nome='olhar_figuras', ok=True, texto='%d figura(s) corrigida(s) na rodada %d.' % (len(alvo), rodada + 1))
    return slides


def projeto_de(slides):
    from .blocos import Projeto
    p = Projeto()
    montar(p, slides, lambda *_, **__: None)
    return p


# --- modelo ------------------------------------------------------------------

def _ler(texto):
    try:
        return json.loads(texto)
    except ValueError:
        from .pdfrico import ler_json
        return ler_json(texto)


class _Tentativa(Cancelamento):
    """Para uma cópia do pedido sem parar a aula; se a aula parar, ela para junto."""
    def __init__(self, geral):
        super().__init__()
        self.geral = geral

    @property
    def cancelado(self):
        return self._evento.is_set() or self.geral.cancelado


def _primeira(fazer, geral, espera):
    """`fazer(cancelamento)`; se demora mais que `espera` segundos, disputa com uma segunda cópia igual."""
    respostas, tentativas = queue.Queue(), []

    def rodar(c):
        try:
            respostas.put((fazer(c), None))
        except Exception as erro:
            respostas.put((None, erro))

    def largar():
        tentativas.append(_Tentativa(geral))
        threading.Thread(target=rodar, args=(tentativas[-1],), daemon=True).start()

    largar()
    faltam, prazo = 1, time.monotonic() + espera
    try:
        while True:
            geral.conferir()
            try:
                resposta, erro = respostas.get(timeout=.5)
            except queue.Empty:
                if len(tentativas) < 3 and time.monotonic() > prazo:
                    largar()
                    faltam, prazo = faltam + 1, time.monotonic() + espera
                continue
            faltam -= 1
            if erro is None:
                return resposta
            if not faltam:
                raise erro
    finally:
        for c in tentativas:
            c.cancelar()


class Autor:
    def __init__(self, modelo):
        self.m, self.usos = modelo, []

    def pedir(self, regras, texto, imagens, esquema, esforco):
        usuario = {'role': 'user', 'content': texto}
        if imagens:
            usuario['images'] = [base64.b64encode(i).decode() for i in imagens]
        corpo = {'model': self.m.modelo, 'think': False, 'esforco': esforco, 'format': esquema,
                 'messages': [{'role': 'system', 'content': regras}, usuario],
                 'options': {'num_ctx': max(self.m.contexto, 65536), 'temperature': self.m.temperatura, 'num_predict': 48000}}
        erro, inicio = None, time.monotonic()
        for _ in range(3):
            self.m.cancelamento.conferir()
            try:
                pedacos = _primeira(lambda c: list(self.m.cliente.chat(corpo, c)), self.m.cancelamento, DEMORA)
                self.usos += [{**p['uso'], 'segundos': round(time.monotonic() - inicio), 'esforco': esforco} for p in pedacos if p.get('uso')]
                resposta = _ler(''.join((p.get('message') or {}).get('content') or '' for p in pedacos))
                if isinstance(resposta, dict) and isinstance(resposta.get('slides'), list):
                    return resposta
                erro = ValueError('resposta sem slides')
            except (ValueError, OSError) as e:
                erro = e
        raise erro


def _uniforme(valor):
    """Uma grafia só para o que cada trecho escreve de um jeito: seno e diferencial."""
    if isinstance(valor, dict):
        novo = {k: _uniforme(v) for k, v in valor.items()}
        for k in ('latex', 'formula'):  # vírgula decimal; a coordenada do TikZ continua com ponto
            if isinstance(novo.get(k), str):
                novo[k] = re.sub(r'(?<=\d)\.(?=\d)', '{,}', re.sub(r'^\s*\$+|\$+\s*$', '', novo[k]))
        return novo
    if isinstance(valor, list):
        return [_uniforme(v) for v in valor]
    if not isinstance(valor, str) or '\\' not in valor:
        return valor
    valor = re.sub(r'\\(?:mathrm|text|operatorname)\{sen\}', r'\\sin', valor)
    valor = re.sub(r'\\(?:mathrm|text|operatorname)\{tg\}', r'\\tan', valor)
    valor = re.sub(r'([_^])\{([^\W\d_]{3,})\}', r'\1{\\text{\2}}', valor)  # índice que é palavra
    d = r'(\\d?frac\{)d((?:\^\{?\d\}?)?(?:\s*\\?[a-zA-Z]+(?:_\w|_?\{[^{}]*\}|\s[a-z])?)?\}\{)d(?=\s*[a-z\\])'
    return re.sub(d, r'\1\\mathrm d\2\\mathrm d', valor)


def _limpos(slides, pedidos):
    """Só slides que dá para montar, com título e parte do roteiro quando faltam."""
    bons = []
    for i, s in enumerate(slides):
        if not isinstance(s, dict) or s.get('molde') not in MOLDES:
            continue
        base = pedidos[i] if len(slides) == len(pedidos) else {}
        s['titulo'], s['parte'] = s.get('titulo') or base.get('titulo') or 'Slide', s.get('parte') or base.get('parte') or 'Aula'
        bons.append(_uniforme(s))
    return bons


def _grupos(slides):
    """Trechos de até POR_GRUPO slides, sem partir uma parte curta."""
    grupos = []
    for s in slides:
        if grupos and len(grupos[-1]) < POR_GRUPO and (grupos[-1][-1]['parte'] == s['parte'] or len(grupos[-1]) < POR_GRUPO - 1):
            grupos[-1].append(s)
        else:
            grupos.append([s])
    return grupos


def _ou_nada(futuro, emitir, nome):
    try:
        return futuro.result()
    except Exception as erro:  # sem essa etapa, vale o roteiro como veio
        emitir('resultado', nome=nome, ok=False, texto=str(erro)[:200])
        return {}


def _numerada(slides, letras=None):
    return '\n'.join('%d. [%s] %s (%s, páginas %s): %s' % (i, s['parte'], s['titulo'], s['molde'], s.get('paginas'), s['conteudo'][:letras])
                     for i, s in enumerate(slides, 1))


def costurar(autor, roteiro, slides):
    return autor.pedir(COSTURA, 'Notação usada: %s\n\nSlides:\n%s' % ('; '.join(roteiro['notacao']), _numerada(slides, 260)), [], ESQUEMA_COSTURA, 'low')


def cobrir(autor, roteiro, slides):
    visuais = sum(s['molde'] not in ('conta', 'pilha', 'formula', 'codigo', 'tabela') for s in slides)
    return autor.pedir(COBERTURA, 'Inventário:\n%s\n\nRoteiro (%d slides, %d com figura ou cena, %d trajetorias):\n%s' % (
        '\n'.join('Página %s: %s' % (i.get('pagina'), '; '.join(i.get('itens') or [])) for i in roteiro['inventario']),
        len(slides), visuais, sum(s['molde'] == 'trajetoria' for s in slides), _numerada(slides)), [], ESQUEMA_COBERTURA, 'low')


def juntar(roteiro, slides, fio, falta):
    """Ordem e títulos da costura, mais o que a cobertura mandou acrescentar ou trocar. Os números são os da lista original."""
    slides = [dict(s, n=i) for i, s in enumerate(slides, 1)]
    ordem = {f['n']: f for f in fio.get('slides') or [] if 0 < f['n'] <= len(slides)}
    if len(ordem) >= .7 * len(slides):  # costura que joga fora boa parte da aula não serve
        slides = [dict(slides[n - 1], titulo=f['titulo'], parte=f['parte']) for n, f in ordem.items()]
    roteiro['notacao'], roteiro['aula'] = fio.get('notacao') or roteiro['notacao'], fio.get('aula')
    trocas = {x['n']: x for x in falta.get('trocar') or [] if x.get('molde') in MOLDES}
    novos = [x for x in falta.get('slides') or [] if x.get('molde') in MOLDES][:max(6, len(slides) // 3)]
    onde = {}
    for x in novos:
        antes = [i for i, s in enumerate(slides) if s['n'] <= x['depois_de']]
        onde.setdefault(max(antes, key=lambda i: slides[i]['n']) if antes else -1, []).append(x)
    saida = list(onde.get(-1, []))
    for i, s in enumerate(slides):
        s.update({k: v for k, v in trocas.get(s['n'], {}).items() if k in ('titulo', 'molde', 'conteudo') and v})
        saida += [s] + onde.get(i, [])
    return [{k: v for k, v in s.items() if k not in ('n', 'depois_de')} for s in saida]


def converter(projeto, paginas, modelo, emitir, desenhar, reserva=None):
    autor = Autor(modelo)
    imagens = {p['n']: desenhar(p['n']) for p in paginas} if modelo.ve else {}
    textos = {p['n']: p['texto'][:3000] for p in paginas}

    def material(numeros):
        numeros = [n for n in dict.fromkeys(numeros) if n in textos]
        return '\n\n'.join('--- página %d ---\n%s' % (n, textos[n]) for n in numeros), [imagens[n] for n in numeros if n in imagens]

    numeros = list(textos)
    trechos = [numeros[i:i + PAGINAS] for i in range(0, len(numeros), PAGINAS)]
    corrido = material(numeros)[0]

    def planejar(trecho):
        emitir('ferramenta', nome='planejar_aula', args={'paginas': trecho})
        r = autor.pedir(ROTEIRO, 'Planeje as páginas %s (imagens nessa ordem).\n\nTexto extraído de todas as páginas, falho nas fórmulas; confie nas imagens:\n\n%s'
                        % (', '.join(map(str, trecho)), corrido), material(trecho)[1], ESQUEMA_ROTEIRO, 'low')
        r['slides'] = [s for s in r['slides'] if isinstance(s, dict) and s.get('molde') in MOLDES and s.get('titulo')]
        emitir('resultado', nome='planejar_aula', ok=True, texto='%d slides.' % len(r['slides']))
        return r

    def conferir(trecho):
        try:
            itens = autor.pedir(ERRATA, 'Confira as páginas %s (imagens nessa ordem).'
                                % ', '.join(map(str, trecho)), material(trecho)[1], ESQUEMA_ERRATA, 'medium')['slides']
        except Exception:
            return []
        return ['Página %d: %s → %s (%s)' % (i['pagina'], i['expressao'], i['correcao'], i['conferencia'])
                for i in itens if not i.get('certa') and str(i.get('correcao') or '').strip()]

    with ThreadPoolExecutor(JUNTOS + 8) as fila:
        # Uma página por pedido: com duas, o modelo conserta o erro de cabeça e não avisa.
        erros = [fila.submit(conferir, [n]) for n in numeros]
        partes = list(fila.map(planejar, trechos))
        planejados = [s for r in partes for s in r['slides']]
        roteiro = {k: [x for r in partes for x in r.get(k) or []] for k in ('inventario', 'notacao')}
        # As duas olham a mesma lista numerada, por isso podem trabalhar juntas.
        fio, falta = fila.submit(costurar, autor, roteiro, planejados), fila.submit(cobrir, autor, roteiro, planejados)
        roteiro['erros_do_material'] = [e for f in erros for e in f.result()]
        emitir('resultado', nome='conferir_material', ok=True, texto=' | '.join(roteiro['erros_do_material']) or 'nenhum erro')
        planejados = juntar(roteiro, planejados, _ou_nada(fio, emitir, 'costurar_aula'), _ou_nada(falta, emitir, 'conferir_cobertura'))
    emitir('resultado', nome='costurar_aula', ok=True, texto='%d slides na aula.' % len(planejados))
    roteiro['slides'] = planejados
    emitir('resultado', nome='costurar_aula', ok=True, texto='%d slides na aula.' % len(planejados))
    if roteiro.get('aula'):
        projeto.cabecalho['t'] = str(roteiro['aula'])[:120]
    projeto.cabecalho.setdefault('cfg', {}).update(alturaAcompanha=False)
    indice = '\n'.join('%d. [%s] %s (%s)' % (i, s['parte'], s['titulo'], s['molde']) for i, s in enumerate(planejados, 1))
    comum = 'Aula: %s\nNotação: %s\nErros do material, já corrigidos: %s\n\nSequência da aula inteira:\n%s\n' % (
        roteiro.get('aula'), '; '.join(roteiro.get('notacao') or []), '; '.join(roteiro.get('erros_do_material') or []) or 'nenhum', indice)

    def escrever(grupo):
        numeros = [n for s in grupo for n in s.get('paginas') or []]
        texto, figs = material(numeros)
        pedido = '%s\nEscreva estes %d slides:\n%s\n\nPáginas do material (imagens na mesma ordem):\n%s' % (
            comum, len(grupo), json.dumps(grupo, ensure_ascii=False, indent=1), texto)
        emitir('ferramenta', nome='escrever_slides', args={'de': grupo[0]['titulo'], 'quantos': len(grupo)})
        slides = _limpos(autor.pedir(ESCRITA, pedido, figs, ESQUEMA_SLIDES, 'low')['slides'], grupo)
        for volta in range(1 + CONSERTOS):
            achados = defeitos(slides)
            if volta and not any(achados):
                break
            lista = '\n'.join('slide %d: %s' % (i, d) for i, ds in enumerate(achados, 1) for d in ds)
            revisto = _limpos(autor.pedir(REVISAO, '%s\n\nSlides escritos:\n%s\n\nDefeitos encontrados pelo programa:\n%s' % (
                pedido, json.dumps(slides, ensure_ascii=False), lista or 'nenhum'), figs, ESQUEMA_SLIDES, 'medium')['slides'], grupo)
            if len(revisto) >= len(slides):  # revisão que perde slide não serve
                slides = revisto
        restantes = sum(map(len, defeitos(slides)))
        emitir('resultado', nome='escrever_slides', ok=not restantes, texto='%d slide(s), %d defeito(s) restante(s).' % (len(slides), restantes))
        return slides

    def tentar(grupo):
        try:
            return escrever(grupo)
        except Exception as erro:  # um trecho que falha não perde os outros
            emitir('resultado', nome='escrever_slides', ok=False, texto=str(erro)[:200])
            return []

    with ThreadPoolExecutor(JUNTOS) as fila:
        prontos = [s for grupo in fila.map(tentar, _grupos(planejados)) for s in grupo]
    modelo.cancelamento.conferir()
    prontos = [s for s in prontos if _monta(s)]
    emitir('ferramenta', nome='olhar_figuras', args={})
    try:
        prontos = olhar(autor, projeto, prontos, emitir)
    except (OSError, ValueError, subprocess.SubprocessError) as erro:  # sem navegador, a aula sai do mesmo jeito
        emitir('resultado', nome='olhar_figuras', ok=False, texto=str(erro)[:200])
    # Guardados para quem quiser reler a resposta do modelo, sem passar pelo deck.
    projeto.guiada = {'roteiro': roteiro, 'slides': prontos, 'usos': autor.usos}
    montar(projeto, prontos, emitir)
    return roteiro, {k: sum(u.get(k) or 0 for u in autor.usos) for k in ('prompt_tokens', 'completion_tokens', 'cost')}


def _monta(s):
    return len(projeto_de([s]).slides) == 1


def montar(projeto, slides, emitir):
    for s in slides:
        antes = len(projeto.slides)
        try:
            gravar(projeto, s)
        except (ValueError, KeyError, TypeError, IndexError) as erro:
            del projeto.slides[antes:]
            emitir('resultado', nome='montar_slide', ok=False, texto='"%s" ficou de fora: %s' % (s.get('titulo'), str(erro)[:200]))
