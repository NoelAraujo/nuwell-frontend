"""Aulas de exatas com as contas calculadas pelo SymPy local.

O Granite escreve os títulos, enunciados, expressões e alternativas erradas dos
exercícios; o harness calcula as contas com o worker SymPy do próprio repositório.
A explicação conceitual é um texto-base fixo por operação, sem chamada ao modelo. O caminho
só entra em pedidos explícitos de aula com exemplo/problema e uma operação
reconhecida. Nada aqui verifica unidades, hipóteses ou o texto dos enunciados.
"""
import copy
import random
import re
from contextlib import nullcontext

from . import autoria, precisao, sympy_local, tarefas

_TEXTO = {'type': 'string'}
_OPERACOES = (
    ('integrar', re.compile(r'\bintegr(?:al|ais|ar|e|ando|avel|acao|acoes)?\b')),
    ('derivar', re.compile(r'\bderiv(?:ad[ao]s?|ar|e|ando|acao|acoes)?\b')),
    ('limite', re.compile(r'\blimites?\b')),
    ('serie', re.compile(r'\b(?:series?|taylor|maclaurin)\b')),
    ('autovalores', re.compile(r'\b(?:autoval(?:or|ores)|eigenval(?:ue|ues))\b')),
    ('autovetores', re.compile(r'\b(?:autovet(?:or|ores)|eigenvect(?:or|ors))\b')),
    ('determinante', re.compile(r'\bdeterminante\b')),
    ('simplificar', re.compile(r'\bsimplific')),
    ('expandir', re.compile(r'\bexpand')),
    ('fatorar', re.compile(r'\bfator(?:ar|e|ando|ad[ao]s?|acao|acoes)?\b')),
)
_NOMES = ('integrar', 'derivar', 'resolver', 'limite', 'serie', 'autovalores',
          'autovetores', 'determinante', 'simplificar', 'expandir', 'fatorar')
_RESOLVER = re.compile(r'\b(?:resolv(?:er|a|am|endo)|resoluc\w*|equac\w*|raiz(?:es)?|zero(?:s)? (?:da|de) func\w*)\b')
_MATRIZ = {'autovalores', 'autovetores', 'determinante'}
_ATIVIDADE_PROIBIDA = re.compile(r'\b(?:nao crie atividades|sem atividades|sem quiz|sem perguntas|sem exercicios)\b')
_EXCLUIR = re.compile(
    r'\b(?:grafic\w*|figur\w*|imag\w*|tabel\w*|tikz|mapa|desenh\w*|diagram\w*|pdf|video|animac\w*|'
    r'geometr\w*|triangul\w*|unidad\w*|metros?|cm|km|segundos?)\b')
_FORMULA = re.compile(
    r'[=^_\\$∫]|\b(?:[a-zA-Z]|sin|cos|tan|exp|log|sqrt|sen|tg)\s*\('
    r'|\b\d+\s*[a-zA-Z]\s*[+\-*/]|\b[a-zA-Z]\s*\*|\*\s*[a-zA-Z]')
_NUMEROS = {'um': 1, 'uma': 1, 'dois': 2, 'duas': 2, 'tres': 3, 'quatro': 4, 'cinco': 5, 'seis': 6}
_PEDE_SLIDES = re.compile(r'\b([1-6]|um|uma|dois|duas|tres|quatro|cinco|seis)\s+slides?\b')
_PEDE_SLIDES_PREFERENCIA = re.compile(r'crie exatamente\s+([1-6])\s+slides?\s+novos?\b')
_EXEMPLO = re.compile(r'\b(?:exemplo resolvido|exercicio resolvido|passo a passo|resolvid[oa])\b')
_PROBLEMA = re.compile(r'\b(?:problema|exercicio|desafio)\b')
_EXTRA = re.compile(r'\b(?:extra|resposta|gabarito|calcule|determine|resolver)\b')
_EXEMPLO_PALAVRA = re.compile(r'\bexemplo\b')
_EXPLICACAO = re.compile(r'\b(?:expli\w*|regra|defin\w*|conceito|teoria|introdu\w*)\b')

_ROTULOS = {
    'integrar': 'integral',
    'derivar': 'derivada',
    'resolver': 'equação',
    'limite': 'limite',
    'serie': 'série de Taylor',
    'autovalores': 'autovalores',
    'autovetores': 'autovetores',
    'determinante': 'determinante',
    'simplificar': 'simplificação',
    'expandir': 'expansão',
    'fatorar': 'fatoração',
}

# Usado quando o modelo põe fórmula ou símbolo no enunciado: a conta continua visível logo abaixo.
_ENUNCIADOS = {
    'integrar': 'Calcule a integral indefinida a seguir.',
    'derivar': 'Calcule a derivada a seguir.',
    'resolver': 'Resolva a equação a seguir.',
    'limite': 'Calcule o limite a seguir.',
    'serie': 'Escreva a série de Taylor da função a seguir, no ponto e na ordem indicados.',
    'autovalores': 'Determine os autovalores da matriz a seguir.',
    'autovetores': 'Determine os autovetores da matriz a seguir.',
    'determinante': 'Calcule o determinante da matriz a seguir.',
    'simplificar': 'Simplifique a expressão a seguir.',
    'expandir': 'Expanda a expressão a seguir.',
    'fatorar': 'Fatore a expressão a seguir.',
}

_EXPLICACOES = {
    'integrar': {
        'assunto': 'integrais',
        'explicacao': 'A integração é o processo inverso da derivação. Aplicamos as regras de integração termo a termo e somamos a constante de integração.',
        'topicos': [
            'A integral de uma potência aumenta o expoente em uma unidade.',
            'O coeficiente do termo é dividido pelo novo expoente.',
            'A constante de integração representa a família de antiderivadas.',
        ],
    },
    'derivar': {
        'assunto': 'derivadas',
        'explicacao': 'A derivada mede a taxa de variação de uma função. Em polinômios, aplicamos a regra da potência em cada termo.',
        'topicos': [
            'O expoente desce e multiplica o coeficiente do termo.',
            'A derivada de uma constante é zero.',
            'Derivar e integrar são operações inversas, a menos da constante de integração.',
        ],
    },
    'resolver': {
        'assunto': 'equações',
        'explicacao': 'Resolver uma equação é encontrar os valores da variável que tornam a igualdade verdadeira.',
        'topicos': [
            'As soluções podem ser conferidas substituindo os valores na equação original.',
            'Uma equação do segundo grau pode ter duas, uma ou nenhuma solução real.',
            'A fatoração ajuda a encontrar as raízes de uma equação polinomial.',
        ],
    },
    'limite': {
        'assunto': 'limites',
        'explicacao': 'O limite descreve o comportamento de uma função quando a variável se aproxima de um valor.',
        'topicos': [
            'O limite pode existir mesmo quando a função não está definida no ponto.',
            'As regras de limite permitem calcular somas, produtos e quocientes.',
            'Um limite infinito indica que o valor absoluto da função cresce sem parar.',
        ],
    },
    'serie': {
        'assunto': 'séries de Taylor',
        'explicacao': 'Uma série de Taylor aproxima uma função por uma soma de potências em torno de um ponto.',
        'topicos': [
            'Os coeficientes são determinados pelas derivadas da função no ponto.',
            'Quanto mais termos, melhor a aproximação perto do ponto.',
            'A série pode não convergir fora de um certo intervalo.',
        ],
    },
    'autovalores': {
        'assunto': 'autovalores',
        'explicacao': 'Os autovalores de uma matriz são os fatores pelos quais os autovetores são esticados ou encolhidos.',
        'topicos': [
            'Eles são encontrados resolvendo a equação característica.',
            'Uma matriz pode ter autovalores repetidos.',
            'A soma dos autovalores é igual ao traço da matriz.',
        ],
    },
    'autovetores': {
        'assunto': 'autovetores',
        'explicacao': 'Um autovetor é um vetor que mantém a direção depois de ser transformado pela matriz.',
        'topicos': [
            'O autovalor associado indica o fator de escala do autovetor.',
            'Autovetores de autovalores diferentes são linearmente independentes.',
            'Os autovetores ajudam a entender como a matriz transforma o espaço.',
        ],
    },
    'determinante': {
        'assunto': 'determinantes',
        'explicacao': 'O determinante mede como uma matriz escala áreas ou volumes.',
        'topicos': [
            'O determinante é zero quando as linhas ou colunas são dependentes.',
            'O determinante muda de sinal quando duas linhas são trocadas.',
            'O determinante de uma matriz invertível é diferente de zero.',
        ],
    },
    'simplificar': {
        'assunto': 'simplificação de expressões',
        'explicacao': 'Simplificar uma expressão é reescrevê-la de forma equivalente e mais curta.',
        'topicos': [
            'As propriedades das operações permitem combinar termos semelhantes.',
            'A simplificação não altera o valor da expressão.',
            'Convém conferir o resultado substituindo valores.',
        ],
    },
    'expandir': {
        'assunto': 'expansão de expressões',
        'explicacao': 'Expandir uma expressão é distribuir os produtos e eliminar os parênteses.',
        'topicos': [
            'A expansão mantém o valor da expressão.',
            'Termos semelhantes podem ser combinados depois da expansão.',
            'A expansão ajuda a comparar coeficientes.',
        ],
    },
    'fatorar': {
        'assunto': 'fatoração de expressões',
        'explicacao': 'Fatorar é escrever uma expressão como produto de fatores.',
        'topicos': [
            'A fatoração pode revelar raízes e simplificar frações.',
            'O fator comum deve ser procurado primeiro.',
            'A fatoração pode ser conferida multiplicando os fatores de volta.',
        ],
    },
}

_SISTEMA_EXERCICIOS = """Você é um professor de matemática que prepara exercícios para slides em português do Brasil. O aplicativo calculará a resposta com SymPy; você só descreve o exercício e a expressão.

Responda somente com o JSON do esquema.

O enunciado é uma frase curta só com palavras em português. Regras absolutas do enunciado:
1. Não escreva a expressão, a matriz, a fórmula nem a resposta.
2. Não use nenhum algarismo: escreva "quadrático", "cúbico", "quinto termo", "em torno de zero".
3. Não use letras de variáveis, parênteses, colchetes, barras, sinais de igual, expoentes, nomes de funções nem símbolos matemáticos.
4. Para apontar o que calcular, use "a expressão a seguir", "a função a seguir" ou "a matriz a seguir".
Enunciados corretos:
- "Calcule a integral indefinida do polinômio quadrático a seguir."
- "Determine os autovalores da matriz a seguir."
- "Escreva a série de Taylor da função a seguir em torno de zero."
- "Resolva a equação quadrática a seguir."
Enunciados errados (não faça):
- "Calcule a integral de 3*x**2 + 2*x + 1."
- "Escreva a série de Taylor de sin(x) em x = 0."
- "Calcule os autovalores da matriz [[2,1],[1,2]]."

O título também é curto, em português, sem fórmula, sem parênteses e sem numeração (nada de "Matriz 1", "Exercício 2").

Para cada exercício:
- titulo: título curto, com no máximo 6 palavras.
- enunciado: como acima.
- operacao: exatamente um valor da lista: integrar, derivar, resolver, limite, serie, autovalores, autovetores, determinante, simplificar, expandir, fatorar.
- expressao: sintaxe ASCII do Python/SymPy. Use ** para potência e * para multiplicação; nunca use "^". Exemplos corretos:
  integrar: "3*x**2 + 2*x + 1"
  derivar: "sin(x) + exp(x)"
  serie: "1/(1 - x)"
  resolver: "x**2 - 5*x + 6 = 0"
  simplificar: "(x**2 - 1)/(x - 1)"
  Para integrar, derivar, limite, serie, simplificar, expandir e fatorar, escreva só a expressão, sem "=", sem "∫" e sem "dx". Para resolver, escreva uma equação com um único "=" de topo.
- variavel: a variável, por exemplo "x".
- Use as funções sin, cos, tan, exp, log e sqrt; escreva exp(x) em vez de e**x.
- ponto: só para limite e serie; um número (por exemplo 0).
- ordem: só para serie; um inteiro positivo (por exemplo 5).
- matriz: só para autovalores, autovetores e determinante; array de arrays de strings, por exemplo [["2","1"],["1","2"]]. Nesse caso, expressao deve ser "".
- Nos demais casos, não envie matriz.

Exemplos de exercício completo:
{"titulo":"Integral de polinômio","enunciado":"Calcule a integral indefinida do polinômio a seguir.","operacao":"integrar","expressao":"3*x**2 + 2*x + 1","variavel":"x"}
{"titulo":"Autovalores da matriz","enunciado":"Determine os autovalores da matriz a seguir.","operacao":"autovalores","expressao":"","variavel":"x","matriz":[["2","1"],["1","2"]]}
{"titulo":"Série da exponencial","enunciado":"Escreva a série de Taylor da função a seguir em torno de zero.","operacao":"serie","expressao":"exp(x)","variavel":"x","ponto":0,"ordem":5}
"""


def _norm(texto):
    return ' '.join(tarefas._simples(texto).split())


def _total(frase, pedido):
    achado = _PEDE_SLIDES.search(frase) or _PEDE_SLIDES_PREFERENCIA.search(pedido)
    if not achado:
        return 0
    token = achado[1]
    return int(token) if token.isdigit() else _NUMEROS.get(token, 0)


def _operacao(frase):
    achadas = [nome for nome, padrao in _OPERACOES if padrao.search(frase)]
    if len(achadas) > 1:
        return None
    if achadas:
        return achadas[0]
    if _RESOLVER.search(frase):
        return 'resolver'
    return None


def _tema(frase):
    achado = re.search(r'\bsobre\s+(.+?)(?:[,.;]|\s+com\b|$)', str(frase), re.I)
    if not achado:
        return ''
    tema = achado.group(1).strip()
    if len(tema) > 100:
        tema = tema[:100].rsplit(' ', 1)[0]
    return tema


def reconhecer(frase, pedido):
    """Plano de uma aula de exatas com exemplo/problema, ou None.

    Só entra quando o professor pediu slides e uma conta (exemplo resolvido,
    passo a passo ou problema com resposta), sem fórmula no pedido. Pedidos com
    fórmula explícita seguem pelo caminho geral.
    """
    f = tarefas._simples(frase)
    if _EXCLUIR.search(f) or _FORMULA.search(f):
        return None
    total = _total(f, tarefas._simples(pedido))
    if not 1 <= total <= 6:
        return None
    operacao = _operacao(f)
    if not operacao:
        return None
    exemplo = bool(_EXEMPLO.search(f))
    problema = bool(_PROBLEMA.search(f)) and (bool(_EXTRA.search(f)) or bool(_EXEMPLO_PALAVRA.search(f)))
    if not (exemplo or problema):
        return None
    quer_explicacao = bool(_EXPLICACAO.search(f))
    explicitos = int(exemplo) + int(problema)
    if total < explicitos:
        return None
    explicacoes = total - explicitos
    if quer_explicacao and not explicacoes:
        return None
    if explicacoes > 4:
        return None
    proibido = bool(_ATIVIDADE_PROIBIDA.search(tarefas._simples(pedido + ' ' + frase)))
    return {
        'total': total,
        'explicacoes': explicacoes,
        'exemplo': exemplo,
        'problema': problema,
        'operacao': operacao,
        'quiz': not proibido,
        'frase': frase,
        'tema': _tema(frase),
    }


def _titulo_novo(titulo, titulos):
    if not isinstance(titulo, str) or not titulo.strip():
        return False
    return _norm(titulo) not in {_norm(t) for t in titulos}


def _titulo_de_reserva(base, titulos):
    for indice in range(1, 100):
        candidato = base if indice == 1 else '%s %d' % (base, indice)
        if _titulo_novo(candidato, titulos):
            return candidato
    return base


def _titulo_limpo(titulo):
    if not isinstance(titulo, str) or not titulo.strip() or len(titulo.strip()) > 120:
        return False
    return not re.search(r'[=^_{}\[\]\\$∫π∞√±≤≥<>()*/]', titulo)


def _enunciado_limpo(enunciado, variavel):
    if not isinstance(enunciado, str) or not enunciado.strip() or len(enunciado.strip()) > 600:
        return False
    texto = enunciado.strip()
    if re.search(r'[0-9=^_{}\[\]\\$∫π∞√±≤≥<>()*/+]', texto):
        return False
    nome = (variavel or '').strip()
    comuns = {'a', 'e', 'o', 'as', 'os', 'um', 'uma', 'de', 'em', 'para', 'com', 'que', 'se', 'no', 'na'}
    if nome and nome.lower() not in comuns and re.search(r'\b' + re.escape(nome) + r'\b', texto, re.I):
        return False
    return True


def _limpar_enunciado(texto):
    # "da função a expressão a seguir" -> "da expressão a seguir"
    texto = re.sub(r'\bd[ao] (?:função|expressão|equação|matriz|polinômio) a '
                   r'(função|expressão|equação|matriz|polinômio) a seguir\b',
                   lambda achado: ('do ' if achado.group(1) == 'polinômio' else 'da ')
                   + achado.group(1) + ' a seguir', texto, flags=re.I)
    return re.sub(r'\b(da|do|de) seguinte (expressão|função|equação|matriz|polinômio) a seguir\b',
                  lambda achado: achado.group(1) + ' ' + achado.group(2) + ' a seguir', texto, flags=re.I)


def _esquema_exercicios(quantidade):
    item = {
        'type': 'object',
        'required': ['titulo', 'enunciado', 'operacao', 'expressao', 'variavel'],
        'properties': {
            'titulo': _TEXTO,
            'enunciado': _TEXTO,
            'operacao': {'type': 'string', 'enum': list(_NOMES)},
            'expressao': _TEXTO,
            'variavel': _TEXTO,
            'ponto': {'type': 'number'},
            'ordem': {'type': 'integer'},
            'matriz': {'type': 'array', 'items': {'type': 'array', 'items': _TEXTO}},
        },
    }
    return {
        'type': 'object',
        'required': ['exercicios'],
        'properties': {
            'exercicios': {'type': 'array', 'minItems': quantidade, 'maxItems': quantidade, 'items': item},
        },
    }


def _sistema_exercicios(titulos, erro):
    partes = [_SISTEMA_EXERCICIOS]
    if titulos:
        partes.append('Títulos já usados nesta aula (não repita): ' + '; '.join(titulos) + '.')
    if erro:
        partes.append('A tentativa anterior falhou: ' + str(erro)[:400] + ' Corrija.')
    return '\n\n'.join(partes)


def _pedido_exercicios(plano, quantidade):
    operacao = plano['operacao']
    tema = (plano.get('tema') or '').strip().rstrip('.')
    partes = []
    if tema:
        partes.append('Tema: %s.' % tema)
    partes.append('Crie %d %s para um slide de cálculo. Em todos, use operacao "%s".' % (
        quantidade, _ROTULOS[operacao], operacao))
    partes.append('A variável é x.')
    if 'ensino medio' in _norm(plano.get('frase') or ''):
        partes.append('Nível: ensino médio.')
    if operacao == 'integrar':
        if 'polin' in _norm(tema):
            partes.append('Use polinômios de grau dois ou três, com coeficientes inteiros pequenos.')
        else:
            partes.append('Use expressões simples que o SymPy consiga integrar.')
    elif operacao == 'derivar':
        partes.append('Use funções polinomiais, seno, cosseno ou exponencial simples.')
    elif operacao == 'resolver':
        partes.append('Use equações polinomiais de grau dois com soluções inteiras. '
                      'Para resolver, use uma equação com um único sinal de igual.')
    elif operacao == 'limite':
        partes.append('Use funções polinomiais simples, em torno de zero. Preencha o campo ponto.')
    elif operacao == 'serie':
        partes.append('Use funções exponenciais, seno ou cosseno, em torno de zero, com ordem entre '
                      'três e cinco. Preencha os campos ponto e ordem em todos.')
    elif operacao in _MATRIZ:
        partes.append('Use matrizes duas por duas com entradas inteiras pequenas. Preencha o campo '
                      'matriz e deixe expressao vazia.')
    else:
        partes.append('Use expressões polinomiais pequenas em uma variável.')
    if quantidade > 1:
        partes.append('Crie exercícios distintos; não repita a expressão.')
    partes.append('No enunciado, não escreva símbolos nem fórmulas; use "a expressão a seguir", '
                  '"a função a seguir", "a equação a seguir" ou "a matriz a seguir".')
    return ' '.join(partes)


def _texto_exercicio(exercicio):
    if exercicio.get('expressao'):
        return exercicio['expressao']
    return 'matriz ' + repr(exercicio.get('matriz'))


def _tentar_exercicios(cliente, cancelamento, modelo, plano, quantidade, titulos, erro=None):
    formato = _esquema_exercicios(quantidade)
    sistema = _sistema_exercicios(titulos, erro)
    usuario = _pedido_exercicios(plano, quantidade)
    dados = precisao._json(cliente, cancelamento, modelo, formato, sistema, usuario,
                           temperatura=0.2 if erro else 0)
    if not isinstance(dados, dict) or not isinstance(dados.get('exercicios'), list):
        return None, 'A resposta não veio no JSON pedido.'
    lista = dados['exercicios']
    if len(lista) != quantidade:
        return None, 'Foram pedidos %d exercícios, mas vieram %d.' % (quantidade, len(lista))
    usados = list(titulos)
    exercicios = []
    for indice, item in enumerate(lista, 1):
        if not isinstance(item, dict):
            return None, 'O exercício %d não é um objeto JSON.' % indice
        titulo = item.get('titulo')
        if not _titulo_novo(titulo, usados) or not _titulo_limpo(titulo):
            base = 'Exemplo resolvido' if (plano['exemplo'] and indice == 1) else 'Problema extra'
            titulo = _titulo_de_reserva(base, usados)
        usados.append(titulo.strip())
        enunciado = item.get('enunciado')
        variavel_bruta = item.get('variavel')
        if not isinstance(variavel_bruta, str) or not variavel_bruta.strip():
            return None, 'Faltou a variável do exercício %d.' % indice
        variavel = variavel_bruta.strip()
        if not _enunciado_limpo(enunciado, variavel):
            enunciado = _ENUNCIADOS[plano['operacao']]
        enunciado = _limpar_enunciado(enunciado)
        if item.get('operacao') != plano['operacao']:
            return None, 'O exercício %d precisa usar operacao "%s".' % (indice, plano['operacao'])
        operacao = plano['operacao']
        if operacao in _MATRIZ:
            matriz = item.get('matriz')
            if (not isinstance(matriz, list) or not 1 <= len(matriz) <= 4
                    or any(not isinstance(linha, list) or not 1 <= len(linha) <= 4 for linha in matriz)):
                return None, 'A matriz do exercício %d precisa ter de 1 a 4 linhas e colunas.' % indice
            exercicios.append({'titulo': titulo.strip(), 'enunciado': enunciado.strip(),
                               'operacao': operacao, 'matriz': matriz})
            continue
        expressao = item.get('expressao')
        if not isinstance(expressao, str) or not expressao.strip() or len(expressao) > 400:
            return None, 'Faltou a expressão do exercício %d ou ela ficou longa demais.' % indice
        if not isinstance(variavel, str) or not re.fullmatch(r'[A-Za-z][A-Za-z0-9_]*', variavel.strip() or ''):
            return None, 'A variável do exercício %d precisa ser um nome simples, como x.' % indice
        exercicio = {'titulo': titulo.strip(), 'enunciado': enunciado.strip(), 'operacao': operacao,
                     'expressao': expressao.strip(), 'variavel': variavel.strip()}
        if operacao in ('limite', 'serie'):
            ponto = item.get('ponto')
            if isinstance(ponto, bool) or not isinstance(ponto, (int, float, str)) or not str(ponto).strip():
                return None, 'Faltou o ponto do exercício %d.' % indice
            exercicio['ponto'] = str(ponto).strip()
        if operacao == 'serie':
            ordem = item.get('ordem')
            if isinstance(ordem, bool) or not isinstance(ordem, int) or not 2 <= ordem <= 10:
                return None, 'A ordem da série do exercício %d precisa ser um inteiro entre 2 e 10.' % indice
            exercicio['ordem'] = ordem
        exercicios.append(exercicio)
    return exercicios, None


def _calcular_exercicio(exercicio):
    return sympy_local.calcular(
        exercicio['operacao'],
        expressao=exercicio.get('expressao'),
        matriz=exercicio.get('matriz'),
        variavel=exercicio.get('variavel') or 'x',
        ordem=exercicio.get('ordem', 5),
        ponto=exercicio.get('ponto', '0'),
    )


def _gerar_exercicios(cliente, cancelamento, modelo, plano, quantidade, titulos):
    erro = None
    for _ in range(2):
        cancelamento.conferir()
        exercicios, problema = _tentar_exercicios(
            cliente, cancelamento, modelo, plano, quantidade, titulos, erro)
        if not exercicios:
            erro = problema
            continue
        calculados = []
        expressoes = set()
        resultados = set()
        falha = None
        for indice, exercicio in enumerate(exercicios, 1):
            texto = _texto_exercicio(exercicio)
            chave = _norm(texto)
            if chave in expressoes:
                falha = 'O exercício %d repetiu a expressão de outro.' % indice
                break
            expressoes.add(chave)
            resultado = _calcular_exercicio(exercicio)
            if not resultado.get('ok'):
                falha = 'O SymPy não aceitou o exercício %d: %s' % (
                    indice, str(resultado.get('erro') or 'erro desconhecido'))
                break
            if not resultado.get('latex'):
                falha = 'O SymPy não devolveu um resultado em LaTeX para o exercício %d.' % indice
                break
            canonico = str(resultado.get('resultado') or '')
            if canonico in resultados:
                falha = 'Dois exercícios deram o mesmo resultado. Use expressões diferentes.'
                break
            resultados.add(canonico)
            calculados.append((exercicio, resultado))
        if falha:
            erro = falha
            continue
        return calculados
    raise ValueError('O modelo não conseguiu escrever exercícios válidos para o SymPy. %s' % (erro or ''))


def _slides_explicacao(projeto, plano, titulos):
    """Monta as explicações com o texto-base da operação, sem chamar o modelo.

    Com mais de um slide, o primeiro leva o texto e os demais repartem os tópicos,
    para não repetir conteúdo.
    """
    quantidade = plano['explicacoes']
    if not quantidade:
        return 0
    base = _EXPLICACOES[plano['operacao']]
    assunto = (plano.get('tema') or base['assunto']).strip().rstrip('.')
    topicos = base['topicos']
    if quantidade == 1:
        partes = [(base['explicacao'], topicos)]
    else:
        grupos = quantidade - 1
        partes = [(base['explicacao'], None)]
        partes += [(None, topicos[i * len(topicos) // grupos:(i + 1) * len(topicos) // grupos])
                   for i in range(grupos)]
    for texto, itens in partes:
        nome = ('Ideias sobre ' + assunto) if texto else 'Pontos-chave'
        titulo = _titulo_de_reserva(nome[:100], titulos)
        titulos.append(titulo)
        slide = projeto._criar_slide('Explicação')
        projeto._adicionar('titulo', {'titulo': titulo, 'semSubtitulo': True})
        if texto:
            projeto._adicionar('texto', {'texto': texto})
        if itens:
            projeto._adicionar('lista', {'titulo': 'Pontos-chave', 'itens': list(itens)})
        nomes = [bloco['i'] for bloco in slide['blocos']]
        linhas = [1.2, 2.2, 6.6] if len(nomes) == 3 else [1.2, 8.8]
        slide['g'].update(areas=[[n] for n in nomes], colunas=[1], linhas=linhas)
    return quantidade


def _formula(exercicio, resultado):
    return str(resultado.get('formula_latex') or resultado.get('entrada_latex') or '').strip().strip('$')


def _com_formula(enunciado, formula):
    if not formula:
        return enunciado
    if '\\begin{' in formula:
        return '%s\n\n\\[%s\\]' % (enunciado, formula)
    return '%s \\(%s\\)' % (enunciado, formula)


def _inline_latex(texto):
    texto = str(texto or '').strip()
    if not texto:
        return ''
    if texto.startswith('$') or texto.startswith('\\(') or texto.startswith('\\['):
        return texto
    if '\n' in texto or '\\begin{' in texto:
        return '\\[%s\\]' % texto
    return '$%s$' % texto


def _slide_resolvido(projeto, titulo, enunciado, resultado, categoria):
    passos = resultado.get('passos')
    if not isinstance(passos, list):
        passos = []
    passos = [p for p in passos if isinstance(p, str) and p.strip()]
    if not passos:
        base = resultado.get('formula_latex') or resultado.get('entrada_latex')
        if isinstance(base, str) and base.strip():
            passos = [base.strip()]
    linhas = [autoria._alinhar(p) for p in passos[:6]]
    latex_resultado = str(resultado.get('latex') or '').strip()
    if latex_resultado:
        limpo = re.sub(r'(?<!\\)&', '', latex_resultado.strip().strip('$'))
        linhas.append('&\\Rightarrow\\;' + (limpo if '\\boxed' in limpo else '\\boxed{%s}' % limpo))
    if not linhas:
        raise ValueError('O SymPy não devolveu uma conta para colocar no slide.')
    slide = projeto._criar_slide(categoria)
    projeto._adicionar('titulo', {'titulo': titulo, 'semSubtitulo': True})
    projeto._adicionar('texto', {'texto': enunciado})
    projeto._adicionar('equacao', {'latex': '\\begin{aligned}%s\\end{aligned}' % '\\\\[6pt] '.join(linhas)})
    nomes = [bloco['i'] for bloco in slide['blocos']]
    slide['g'].update(areas=[[nomes[0]], [nomes[1]], [nomes[2]]], colunas=[1], linhas=[1.1, 1.7, 7.2])
    return slide


def _tentar_erradas(cliente, cancelamento, modelo, exercicio, resultado, pergunta, correta, erro=None):
    propriedades = {'erradas': tarefas._lista(3)}
    formato = {'type': 'object', 'required': ['erradas'], 'properties': propriedades}
    sistema = (
        'Você escreve alternativas erradas para uma questão de matemática. Devolva só o JSON. '
        'Cada alternativa deve ser uma expressão em sintaxe Python/SymPy, sem LaTeX, plausível como erro de aluno. '
        'A conta é de %s, com %s. A resposta correta é %s. As alternativas erradas não podem ser equivalentes '
        'à correta. Use a mesma variável e a constante C quando a correta usar. Não escreva a correta entre as erradas.'
    ) % (str(exercicio.get('operacao') or ''), _texto_exercicio(exercicio), str(resultado.get('resultado') or ''))
    if erro:
        sistema += ' A tentativa anterior falhou: %s. Corrija.' % str(erro)[:300]
    usuario = 'Pergunta: %s\nResposta correta: %s' % (pergunta, correta)
    dados = precisao._json(cliente, cancelamento, modelo, formato, sistema, usuario, temperatura=0.2 if erro else 0)
    if not isinstance(dados, dict) or not isinstance(dados.get('erradas'), list):
        return None, 'A resposta não veio no JSON pedido.'
    erradas = [e.strip() for e in dados['erradas'] if isinstance(e, str) and e.strip()]
    if len(erradas) != 3:
        return None, 'Foram pedidas três alternativas erradas.'
    return erradas, None


_NOMES_LIVRES = {'sin', 'cos', 'tan', 'exp', 'log', 'ln', 'sqrt', 'Abs', 'factorial', 'pi', 'E'}


def _nomes(expressao):
    return set(re.findall(r'[A-Za-z_]\w*', str(expressao or '')))


def _erradas_validas(cliente, cancelamento, modelo, exercicio, resultado, pergunta, correta):
    correta_canonica = sympy_local.calcular('simplificar', expressao=str(resultado.get('resultado') or ''))
    if not correta_canonica.get('ok'):
        return []
    canon_correta = _norm(correta_canonica.get('resultado'))
    vistas = set()
    boas = []
    erro = None
    for _ in range(2):
        cancelamento.conferir()
        erradas, problema = _tentar_erradas(cliente, cancelamento, modelo, exercicio, resultado, pergunta, correta, erro)
        if not erradas:
            erro = problema
            continue
        for bruta in erradas:
            if not re.search(r'\bC\b', str(resultado.get('resultado') or '')):
                # Uma constante que a correta não tem entregaria a alternativa errada.
                bruta = re.sub(r'\bC\b', '0', bruta)
            if _nomes(bruta) - _nomes(resultado.get('resultado')) - _NOMES_LIVRES:
                continue
            certo = sympy_local.calcular('simplificar', expressao=bruta)
            if not certo.get('ok') or not certo.get('latex'):
                continue
            canon = _norm(certo.get('resultado'))
            if not canon or canon == canon_correta or canon in vistas:
                continue
            vistas.add(canon)
            boas.append(_inline_latex(certo.get('latex')))
            if len(boas) == 3:
                return boas
        erro = 'As alternativas não eram três, não eram válidas ou repetiam a correta.'
    return boas if len(boas) == 3 else []


def _slide_quiz(projeto, exercicio, pergunta, correta, erradas):
    opcoes = list(erradas) + [correta]
    random.Random(_norm(pergunta)).shuffle(opcoes)
    gabarito = 'A resposta correta é %s.' % correta
    return autoria.pergunta(projeto, exercicio['titulo'], pergunta, opcoes, correta, gabarito=gabarito,
                            categoria='Exercício')


def _partes(resumo):
    agrupado = []
    for item in resumo:
        if agrupado and agrupado[-1][0] == item:
            agrupado[-1][1] += 1
        else:
            agrupado.append([item, 1])
    return [item if quantidade == 1 else '%d %s' % (quantidade, item) for item, quantidade in agrupado]


def criar(projeto, cliente, cancelamento, modelo, plano, emitir):
    """Gera as slides do plano no candidato e só grava se o deck original não mudou."""
    original = getattr(projeto, 'projeto', None)
    trava = projeto.trava if original is not None else nullcontext()
    if original is None:
        original = projeto
    with trava:
        foto = original.ndjson()
        candidato = copy.deepcopy(original)
    candidato.definir_trava(False)
    titulos = []
    resumo = []

    if plano['explicacoes']:
        emitir('etapa', nome='preparando')
        cancelamento.conferir()
        resumo += ['explicação'] * _slides_explicacao(candidato, plano, titulos)

    quantidade = int(plano['exemplo']) + int(plano['problema'])
    exercicios = []
    if quantidade:
        emitir('etapa', nome='preparando')
        cancelamento.conferir()
        exercicios = _gerar_exercicios(cliente, cancelamento, modelo, plano, quantidade, titulos)

    usado = 0
    if plano['exemplo']:
        exercicio, resultado = exercicios[usado]
        usado += 1
        enunciado = _com_formula(exercicio['enunciado'], _formula(exercicio, resultado))
        _slide_resolvido(candidato, exercicio['titulo'], enunciado, resultado, 'Exemplo resolvido')
        resumo.append('exemplo resolvido')

    if plano['problema']:
        exercicio, resultado = exercicios[usado]
        enunciado = _com_formula(exercicio['enunciado'], _formula(exercicio, resultado))
        correta = _inline_latex(resultado.get('latex'))
        if plano['quiz'] and correta:
            erradas = _erradas_validas(cliente, cancelamento, modelo, exercicio, resultado, enunciado, correta)
            if len(erradas) == 3:
                _slide_quiz(candidato, exercicio, enunciado, correta, erradas)
                resumo.append('problema extra com alternativas')
            else:
                _slide_resolvido(candidato, exercicio['titulo'], enunciado, resultado, 'Problema extra')
                resumo.append('problema extra resolvido')
        else:
            _slide_resolvido(candidato, exercicio['titulo'], enunciado, resultado, 'Problema extra')
            resumo.append('problema extra resolvido')

    with trava:
        cancelamento.conferir()
        if original.ndjson() != foto:
            raise ValueError('A apresentação mudou durante a geração. Nenhum slide foi adicionado.')
        original.definir_trava(False)
        novos = candidato.slides[len(original.slides):]
        original.slides.extend(novos)
        original.atual = candidato.atual

    partes = _partes(resumo)
    if len(partes) == 1:
        lista = partes[0]
    elif len(partes) == 2:
        lista = ' e '.join(partes)
    else:
        lista = ', '.join(partes[:-1]) + ' e ' + partes[-1]
    texto = 'Criei %d %s: %s. As contas foram calculadas pelo SymPy local.' % (
        len(novos), 'slide' if len(novos) == 1 else 'slides', lista)
    return texto
