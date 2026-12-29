"""Padrões de autoria e revisão estrutural para agentes."""
import json
import re

NOTA_LONGA = 220
MAX_PASSOS = 6
VISUAIS = ('figura', 'cena3d', 'movimento', 'formas', 'grafos', 'objeto3d', 'video')
RELACAO = re.compile(r'=|\\(?:approx|equiv|Rightarrow|implies|iff|leq?|geq?|propto|neq?)(?![A-Za-z])')
PADROES = {
    'experimento': 'Peça uma previsão verificável, mostre o fenômeno e depois compare com o resultado. Use slides separados para cada tarefa.',
    'demonstracao_3d': 'Com vários equipamentos, aproxime a câmera do elemento observado. Dê uma tarefa curta por etapa no cartão da cena. Use $...$ para fórmulas.',
    'visualizacao': 'Use esquema para relações e ligações, gráfico para evolução ou comparação, 3D para montagem espacial e instrumentos, e tabela para registrar medidas. Consulte cena3d_catalogo e descrever_bloco("movimento") antes de decidir que não há simulação.',
    'rigor': 'Se houver material de partida, liste antes todas as definições, equações, deduções, hipóteses e exemplos dele e '
             'marque em que slide cada um entra. Mantenha o nível matemático: exemplo literal continua literal, dedução aparece '
             'passo a passo e resultado geral vem antes do caso numérico. Perguntas e simulações somam ao conteúdo, não o '
             'substituem. No fim, percorra a lista e diga o que ficou fora e por quê. Se não couber, use mais slides.',
    'planejamento': 'Antes do primeiro slide, escreva a sequência completa: para cada slide, uma ideia, o tipo (previsão, definição, '
                    'dedução, exemplo, observação, interpretação) e a visualização. Dê a cada slide uma categoria que diga onde a '
                    'aula está, como "Óptica · Dedução". O título afirma ou pergunta algo ("A lente mais curva forma a imagem '
                    'mais perto"), em vez de só nomear o tema ou repetir a categoria. Pelo menos um em cada três slides mostra figura, simulação ou cena.',
    'deducao': 'Uma dedução é um bloco só, alinhado no sinal de igual e com o resultado em destaque: use criar_deducao. Um bloco de '
               'equação por linha encolhe cada linha de um jeito e fica ilegível. Até 6 passos por slide; se passar, divida em '
               'dois slides, cada um com seu resultado. Feche com uma conferência: caso t = 0, dimensões ou derivar de volta.',
    'pergunta': 'Use criar_pergunta. A previsão vem antes de qualquer slide que mostre a resposta, e nenhum texto, equação ou figura do '
                'mesmo slide a entrega. Alternativas erradas representam erros comuns dos alunos. Retome a previsão quando o '
                'resultado aparecer.',
    'fonte_com_erros': 'Refaça as contas do material de partida e confira dimensões de cada equação e coerência entre a forma vetorial e '
                       'as componentes. Corrija o que estiver errado e avise no relatório ao professor. O slide mostra só a versão certa, sem comentar o material de partida.',
    'layout': 'A grade inicial reparte a altura entre as linhas. Prefira título e mais um ou dois blocos. Depois de criar os blocos, use '
              'configurar_slide com config {"grade": [["b1","b1"],["b2","b3"]], "linhas": [1.2, 8.8], "colunas": [55, 45]}. '
              'A grade recebe os ids dos blocos. Dê a maior área à figura ou simulação e confira o resultado na captura. '
              'Figura TikZ pequena: use \\begin{tikzpicture}[scale=1.6, transform shape].',
    'revisao': 'Capture todos os slides e corrija o que vier em letraPequena. Confira gabarito, unidades, enquadramento e legibilidade em cada etapa. Verifique se a resposta só aparece após a previsão.',
}


def _etapas(dados):
    etapas = (dados.get('montagem') or {}).get('etapas') or []
    if len(etapas) > 1 and dados.get('porEtapas') is False:
        yield 'A cena tem %d etapas, mas os cliques não as percorrem. Ligue porEtapas.' % len(etapas)
    for etapa in etapas:
        nome, nota = etapa.get('nome', ''), etapa.get('nota', '')
        if len(nota) > NOTA_LONGA:
            yield 'Etapa "%s": a nota tem %d caracteres. Deixe uma tarefa curta.' % (nome, len(nota))
        for texto in (nota, etapa.get('destaque', '')):
            if len(re.findall(r'(?<!\\)\$', texto)) % 2:
                yield 'Etapa "%s": há um $ sem par, e a fórmula apareceria como código.' % nome


def _estrutura(blocos):
    equacoes = [b for b in blocos if b['T'] == 'equacao']
    if len(equacoes) > 2:
        yield ('Há %d equações soltas (%s). Cada uma encolhe sozinha, e as letras ficam desiguais. Junte a dedução em um bloco '
               'com criar_deducao ou \\begin{aligned}.' % (len(equacoes), ', '.join(b['i'] for b in equacoes)))
    if len(blocos) > 5:
        yield 'Há %d blocos. Divida em dois slides ou junte textos e equações.' % len(blocos)


def fragmentados(projeto):
    return ['Slide %d: %s' % (n, m) for n, s in enumerate(projeto.slides, 1) for m in _estrutura(s['blocos'])]


def _aula(projeto):
    slides = projeto.slides
    if len(slides) < 6:
        return
    if projeto.resumo().get('titulo') == 'Aula nova':
        yield 'A aula está sem título. Use configurar_aula com config {"titulo": "..."}.'
    if len({s['d'].get('categoria') for s in slides}) < 4:
        yield 'As categorias se repetem. Use configurar_slide para dizer a parte da aula e o papel do slide.'
    visuais = sum(any(b['T'] in VISUAIS for b in s['blocos']) for s in slides)
    if visuais * 3 < len(slides):
        yield '%d de %d slides têm figura, simulação ou cena. Veja onde uma visualização ajudaria a entender.' % (visuais, len(slides))


def revisar(projeto):
    avisos = []
    for numero, slide in enumerate(projeto.slides, 1):
        blocos = slide['blocos']
        avisos += [dict(slide=numero, mensagem=m) for m in _estrutura(blocos)]
        for bloco in blocos:
            if bloco['T'] != 'cena3d':
                continue
            if any(b['T'] in ('lista', 'texto', 'equacao', 'tabela', 'caixa') for b in blocos):
                avisos.append(dict(slide=numero, bloco=bloco['i'],
                                  mensagem='Revise a densidade. Leve a instrução ao cartão e separe as contas.'))
            for mensagem in _etapas(bloco['d']):
                avisos.append(dict(slide=numero, bloco=bloco['i'], mensagem=mensagem))
            if bloco['d'].get('notas') is False:
                avisos.append(dict(slide=numero, bloco=bloco['i'], mensagem='Os cartões da cena estão ocultos.'))
    return {'alertas': avisos, 'aula': list(_aula(projeto)), 'revisao_humana': ['correção científica', 'legibilidade', 'ordem da revelação']}


def _alinhar(latex):
    """Põe o & antes da primeira relação fora de chaves, para as linhas casarem no sinal de igual."""
    latex = latex.strip().strip('$').strip().removesuffix('\\\\').strip()
    if re.search(r'(?<!\\)&', latex) or '\\begin{' in latex:
        return latex if re.search(r'(?<!\\)&', latex) and '\\begin{' not in latex else '&' + latex
    for achado in RELACAO.finditer(latex):
        antes = latex[:achado.start()]
        if antes.count('{') == antes.count('}') and antes.count('\\left') == antes.count('\\right'):
            return antes + '&' + latex[achado.start():]
    return '&' + latex


def deducao(projeto, titulo, passos, resultado=None, comentario=None, tikz=None, categoria='Dedução'):
    """Um slide: título, a dedução inteira em um bloco alinhado, figura opcional ao lado e conferência."""
    if not isinstance(passos, list) or not passos or any(not isinstance(p, str) or not p.strip() for p in passos):
        raise ValueError('passos é uma lista de linhas em LaTeX, sem $.')
    if len(passos) > MAX_PASSOS:
        raise ValueError('São %d passos, e cabem %d com letra legível. Divida em dois slides, cada um com seu resultado.'
                         % (len(passos), MAX_PASSOS))
    linhas = [_alinhar(p) for p in passos]
    if resultado:
        limpo = re.sub(r'(?<!\\)&', '', resultado.strip().strip('$'))
        linhas.append('&\\Rightarrow\\;' + (limpo if '\\boxed' in limpo else '\\boxed{%s}' % limpo))
    slide = projeto._criar_slide(categoria)
    projeto._adicionar('titulo', {'titulo': titulo, 'semSubtitulo': True})
    projeto._adicionar('equacao', {'latex': '\\begin{aligned}%s\\end{aligned}' % '\\\\[6pt] '.join(linhas)})
    if tikz:
        projeto._adicionar('figura', {'tipo': 'imagem', 'tikz': tikz})
    if comentario:
        projeto._adicionar('texto', {'texto': comentario})
    nomes = [b['i'] for b in slide['blocos']]
    colunas = [58, 42] if tikz else [1]
    areas = [[nomes[0]] * len(colunas), nomes[1:3] if tikz else [nomes[1]]]
    if comentario:
        areas.append([nomes[-1]] * len(colunas))
    slide['g'].update(areas=areas, colunas=colunas, linhas=[1.3, 6.9, 1.8] if comentario else [1.3, 8.7])
    return 'Slide %d criado com a dedução em um bloco. Capture para conferir a letra.' % projeto._numero(slide)


def pergunta(projeto, titulo, pergunta, opcoes, correta, gabarito=None, contexto=None, categoria='Previsão'):
    """Um slide de quiz. O gabarito comentado só aparece no clique seguinte."""
    slide = projeto._criar_slide(categoria)
    projeto._adicionar('titulo', {'titulo': titulo, 'semSubtitulo': True})
    if contexto:
        projeto._adicionar('texto', {'texto': contexto})
    projeto._cmd_adicionar_quiz({'pergunta': pergunta, 'opcoes': opcoes, 'correta': correta})
    if gabarito:
        projeto._adicionar('texto', {'texto': '\\textbf{Gabarito:} ' + gabarito})
    slide['g'].update(areas=[[b['i']] for b in slide['blocos']], colunas=[1],
                      linhas=[1.3] + ([1.6] if contexto else []) + [6.2] + ([1.8] if gabarito else []))
    return ('Slide %d criado. ' % projeto._numero(slide)
            + ('O gabarito aparece no clique seguinte.' if gabarito else 'Retome a resposta em um slide posterior.'))


def experiencia(projeto, titulo, cena, previsao, observacao, interpretacao, etapas=None):
    """Usa uma cena do catálogo e deixa a interpretação em um slide posterior.

    Com etapas, elas substituem as do catálogo depois da abertura, que recebe a observação."""
    campos = (titulo, cena, previsao, observacao, interpretacao)
    if any(not isinstance(c, str) or not c.strip() for c in campos):
        raise ValueError('Informe título, cena, previsão, observação e interpretação.')
    previa = projeto._criar_slide('Previsão')
    projeto._adicionar('titulo', {'titulo': titulo})
    projeto._adicionar('texto', {'texto': previsao})
    projeto._criar_slide('Observação')
    projeto._adicionar('titulo', {'titulo': 'Observe e registre'})
    from .extensoes import cena3d
    resumo = cena3d.executar(projeto, 'cena3d_montar', {'cena': cena, 'nota': observacao, 'experimento': True,
                                              **({'etapas': etapas} if etapas else {})})
    final = projeto._criar_slide('Interpretação')
    projeto._adicionar('titulo', {'titulo': 'Compare com a previsão'})
    projeto._adicionar('texto', {'texto': interpretacao})
    for slide in (previa, final):
        slide['g']['linhas'] = [1.15, 8.85]  # título no topo, texto no restante, como no slide da cena
    return 'Três slides criados em sequência. ' + resumo


def ler_captura(saida: str) -> dict:
    """O flock do limitador também escreve no stdout, antes ou depois da linha do JSON."""
    for linha in saida.split('\n'):
        if linha.startswith('{'):
            return json.loads(linha)
    raise ValueError('A captura não devolveu a imagem.')
