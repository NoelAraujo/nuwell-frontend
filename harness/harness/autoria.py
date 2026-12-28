"""Padrões de autoria e revisão estrutural para agentes."""
import json
import re

NOTA_LONGA = 220
PADROES = {
    'experimento': 'Peça uma previsão verificável, mostre o fenômeno e depois compare com o resultado. Use slides separados para cada tarefa.',
    'demonstracao_3d': 'Com vários equipamentos, aproxime a câmera do elemento observado. Dê uma tarefa curta por etapa no cartão da cena. Use $...$ para fórmulas.',
    'visualizacao': 'Use esquema para relações e ligações, gráfico para evolução ou comparação, 3D para montagem espacial e instrumentos, e tabela para registrar medidas.',
    'layout': 'A grade inicial dá a mesma altura a cada linha, e o título ocupa espaço demais. Depois de criar os blocos, use '
              'configurar_slide com config {"grade": [["b1","b1"],["b2","b3"]], "linhas": [1.2, 8.8], "colunas": [55, 45]}. '
              'A grade recebe os ids dos blocos. Dê a maior área à figura ou simulação e confira o resultado na captura.',
    'revisao': 'Confira gabarito, unidades, enquadramento e legibilidade em cada etapa. Verifique se a resposta só aparece após a previsão.',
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


def revisar(projeto):
    avisos = []
    for numero, slide in enumerate(projeto.slides, 1):
        blocos = slide['blocos']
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
    return {'alertas': avisos, 'revisao_humana': ['correção científica', 'legibilidade', 'ordem da revelação']}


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
