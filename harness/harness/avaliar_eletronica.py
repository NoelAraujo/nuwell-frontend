"""Avalie uma atividade por vez. Exemplo a partir de harness/

python3 -m harness.avaliar_eletronica ../projetos/eletronica-deepseek/deck.ndjson --slides 21-23

Use --modelo para obter a ficha JSON. Preencha nota (0, 1 ou 2), slide,
bloco e evidência em cada critério e passe o arquivo em --revisao.
Os alertas automáticos cobrem os casos de docs/HARNESS-AULAS-ELETRONICA.md.
"""

import argparse
import json
import math
import re
from pathlib import Path


CRITERIOS = {
    'objetivo': 'O aluno sabe o que fazer e o que entregar?',
    'previsao': 'Há dados e uma pausa para prever antes de ver a resposta?',
    'representacao': 'Rótulos e ligações coincidem em todas as vistas e são legíveis?',
    'observacao': 'Estão claros o instrumento, os pontos de medida, a grandeza e a unidade?',
    'interpretacao': 'O gabarito está correto e explica um erro plausível?',
    'transferencia': 'O aluno altera uma condição e justifica o novo resultado?',
}


def ler(linhas):
    slides = []
    for n, linha in enumerate(linhas, 1):
        if not linha.strip():
            continue
        b = json.loads(linha)
        if not isinstance(b, dict):
            raise ValueError(f'Registro inválido na linha {n}.')
        if b.get('f') == 'nuwell/deck/1':
            continue
        if b.get('T') == 'slide':
            slides.append([])
        elif slides and isinstance(b.get('d'), dict) and b.get('i'):
            slides[-1].append(b)
        else:
            raise ValueError(f'Bloco inválido na linha {n}.')
    return slides


def selecionar(slides, intervalo):
    if not intervalo:
        intervalo = f'1-{len(slides)}'
    inicio, _, fim = intervalo.partition('-')
    a, b = int(inicio), int(fim or inicio)
    if not 1 <= a <= b <= len(slides):
        raise ValueError(f'Informe um intervalo entre 1 e {len(slides)}.')
    return {(n, bloco['i']): bloco['d'] for n in range(a, b + 1) for bloco in slides[n - 1]}


def _texto(d):
    if isinstance(d, str):
        return d
    if isinstance(d, list):
        return ' '.join(map(_texto, d))
    if isinstance(d, dict):
        return ' '.join(_texto(v) for k, v in d.items() if k not in ('tikz', 'imagem', 'montagem'))
    return ''


def _circuito(d):
    """A malha gerada por pdfcircuito usa R em ohms e C eletrolítico em µF."""
    pecas = d.get('montagem', {}).get('pecas', [])
    tipos = {'elx-fonte': 'tensao', 'elx-resistor': 'R', 'elx-capacitor-eletrolitico': 'C'}
    valores = {}
    for p in pecas:
        tipo = p['peca']
        if tipo in ('elx-protoboard', 'elx-fio'):
            continue
        if tipo not in tipos:
            return {}
        v = p.get('params', {}).get(tipos[tipo])
        if not isinstance(v, (float, int)) or not math.isfinite(v) or v <= 0:
            return {}
        valores['fonte' if tipo == 'elx-fonte' else p['id'].lower()] = v
    return valores


def _resposta(d):
    if d.get('modalidade') != 'quiz':
        return None
    indice = d.get('indiceCorreto')
    opcoes = d.get('opcoes', [])
    if not isinstance(indice, int) or not 0 <= indice < len(opcoes):
        return None
    m = re.fullmatch(r'\s*(\d+(?:[.,]\d+)?)\s*(m?V)\s*', opcoes[indice])
    if m:
        return float(m[1].replace(',', '.')) / (1000 if m[2] == 'mV' else 1)


def alertas(blocos):
    """Sinais para revisão humana. A posição física dos terminais exige inspeção."""
    textos = {ref: _texto(d).lower() for ref, d in blocos.items()}
    circuitos = {ref: _circuito(d) for ref, d in blocos.items()}
    divisores = [c for c in circuitos.values() if set(c) == {'fonte', 'r1', 'r2'}]
    ultimo_rc = None
    for ref, d in blocos.items():
        n, _ = ref
        if re.search(r'label where each of the numbers|localize os pontos numerados', textos[ref]):
            esquemas = [b['tikz'] for (s, _), b in blocos.items() if n <= s <= n + 1 and b.get('tikz')]
            if esquemas and not any(re.search(r'\bnode\b[^;{}]*\{\$?\d+\$?\}', t) for t in esquemas):
                yield ref, 'O exercício pede pontos numerados. Identifique-os no esquema ou cite os terminais pelos nomes.'

        c = circuitos[ref]
        if set(c) == {'fonte', 'r1', 'c1'}:
            ultimo_rc = (n, c['r1'] * c['c1'] / 1000)
        if d.get('cena') == 'elx-cena-rc' and ultimo_rc:
            anterior, tau = ultimo_rc
            trecho = ' '.join(t for (s, _), t in textos.items() if anterior <= s <= n)
            if not math.isclose(tau, 1) and not re.search(
                r'(segundo|novo|second|new) (ensaio|experimento|trial|experiment|setup)|(?:ensaio|trial) 2\b', trecho
            ):
                yield ref, (f'No slide {anterior}, τ = {tau:g} ms. A cena começa em 1 ms. '
                            'Identifique o segundo ensaio e explique a troca de fonte e capacitor.')
            ultimo_rc = None

        resposta = _resposta(d)
        pergunta = d.get('pergunta', '').lower()
        if resposta is None or len(divisores) != 1:
            continue
        if not re.search(r'sem carga|unloaded|no load', pergunta) or not re.search(
            r'saída|output|junção|junction|vout|v_out', pergunta
        ):
            continue
        divisor = divisores[0]
        esperado = divisor['fonte'] * divisor['r2'] / (divisor['r1'] + divisor['r2'])
        if not math.isclose(resposta, esperado, abs_tol=0.005):
            yield ref, (f'Gabarito de {resposta:g} V. Com R1 no positivo e R2 no retorno, '
                        f'a saída sem carga é {esperado:.2f} V. Confira a ligação e a alternativa.')


def avaliar(blocos, revisao=None):
    revisao = revisao or {}
    if not blocos or not isinstance(revisao, dict):
        raise ValueError('Selecione uma atividade com blocos e informe a revisão como objeto JSON.')
    ficha = {}
    for nome, pergunta in CRITERIOS.items():
        item = revisao.get(nome, {})
        if not isinstance(item, dict):
            raise ValueError(f'Ficha inválida em {nome}.')
        nota = item.get('nota')
        if nota is not None:
            if type(nota) is not int or nota not in (0, 1, 2):
                raise ValueError(f'Nota inválida em {nome}. Use 0, 1 ou 2.')
            slide, bloco = item.get('slide'), item.get('bloco')
            if type(slide) is not int or not isinstance(bloco, str) or (slide, bloco) not in blocos:
                raise ValueError(f'Indique slide e bloco da atividade em {nome}.')
            if not isinstance(item.get('evidencia'), str) or not item['evidencia'].strip():
                raise ValueError(f'Justifique a nota de {nome}.')
        ficha[nome] = {**{'slide': None, 'bloco': '', 'evidencia': ''}, **item, 'nota': nota, 'pergunta': pergunta}
    avisos = [{'slide': n, 'bloco': b, 'mensagem': m} for (n, b), m in alertas(blocos)]
    notas = [i['nota'] for i in ficha.values()]
    total = sum(notas) if None not in notas else None
    aprovado = total is not None and total >= 10 and 0 not in notas and not avisos
    return {'criterios': ficha, 'alertas': avisos, 'total': total, 'aprovado': aprovado}


def main():
    cli = argparse.ArgumentParser(description=__doc__, formatter_class=argparse.RawDescriptionHelpFormatter)
    cli.add_argument('deck', type=Path)
    cli.add_argument('--slides', help='Um slide ou intervalo da atividade, por exemplo 21-23')
    cli.add_argument('--revisao', type=Path)
    formato = cli.add_mutually_exclusive_group()
    formato.add_argument('--modelo', action='store_true')
    formato.add_argument('--json', action='store_true')
    args = cli.parse_args()
    try:
        with args.deck.open(encoding='utf-8') as linhas:
            blocos = selecionar(ler(linhas), args.slides)
        revisao = json.loads(args.revisao.read_text(encoding='utf-8')) if args.revisao else None
        resultado = avaliar(blocos, revisao)
    except (OSError, ValueError) as erro:
        cli.error(str(erro))
    if args.modelo or args.json:
        print(json.dumps(resultado['criterios'] if args.modelo else resultado, ensure_ascii=False, indent=2))
        return
    for a in resultado['alertas']:
        print(f"Slide {a['slide']} · {a['bloco']} — {a['mensagem']}")
    for item in resultado['criterios'].values():
        if item['nota'] is None:
            print('Pendente —', item['pergunta'])
        else:
            print(f"{item['nota']}/2 · slide {item['slide']} · {item['bloco']} — {item['evidencia']}")
    if resultado['total'] is None:
        print('Revisão incompleta. Use --modelo para gerar a ficha por atividade.')
    else:
        print(f"{resultado['total']}/12 —", 'Aprovada' if resultado['aprovado'] else 'Revisar')


if __name__ == '__main__':
    main()
