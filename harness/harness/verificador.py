"""Verificação simbólica determinística da apresentação (regras estruturais e pedagógicas).

Roda sem modelo: identifica defeitos estruturais ('erro') que o agente pode corrigir num ciclo
curto de autorreparo, e alertas de densidade/qualidade ('aviso') para revisão.
"""
import re

from . import autoria

TEXTO_LONGO = 650
_MARCADOR_NUM = re.compile(r'^\s*\d+[.)]\s+')


def _contar_cifroes_soltos(texto):
    """Conta '$' não escapados fora de blocos de código inline."""
    if not isinstance(texto, str) or '$' not in texto:
        return 0
    sem_code = re.sub(r'`[^`]*`', '', texto)
    # Remove $$ (display math) antes de contar $ simples.
    sem_display = re.sub(r'(?<!\\)\$\$', '', sem_code)
    return len(re.findall(r'(?<!\\)\$', sem_display))


def _textos_com_latex(dados):
    for campo in ('titulo', 'subtitulo', 'texto', 'pergunta', 'legenda'):
        valor = dados.get(campo)
        if isinstance(valor, str) and valor.strip():
            yield campo, valor
    for campo in ('itens', 'opcoes'):
        valor = dados.get(campo)
        if isinstance(valor, list):
            for item in valor:
                if isinstance(item, str) and item.strip():
                    yield campo, item


def _verificar_slide(slide):
    """Retorna lista de achados {'gravidade', 'slide', 'bloco', 'regra', 'mensagem', 'sugestao'}."""
    achados = []
    n = slide['n']
    blocos = slide.get('blocos') or []

    def add(gravidade, bloco_id, regra, mensagem, sugestao=''):
        achados.append({
            'gravidade': gravidade,
            'slide': n,
            'bloco': bloco_id,
            'regra': regra,
            'mensagem': mensagem,
            'sugestao': sugestao,
        })

    if not blocos:
        add('erro', None, 'slide_vazio',
            'Slide %d não tem nenhum bloco.' % n,
            'Adicione conteúdo ao slide %d ou remova-o se não for necessário.' % n)
        return achados

    tem_grafo = any(b.get('T') == 'grafos' for b in blocos)
    equacoes = [b for b in blocos if b.get('T') == 'equacao']
    if len(equacoes) > 2:
        add('aviso', None, 'equacoes_soltas',
            'Slide %d tem %d equações soltas; cada uma encolhe sozinha.' % (n, len(equacoes)),
            'Agrupe a dedução em um bloco alinhado ou divida em dois slides.')
    if len(blocos) > 5:
        add('aviso', None, 'slide_sobrecarregado',
            'Slide %d tem %d blocos (acima do recomendado: 5).' % (n, len(blocos)),
            'Divida o conteúdo em dois slides ou enxugue blocos redundantes.')

    for bloco in blocos:
        tipo = bloco.get('T')
        bid = bloco.get('i')
        d = bloco.get('d') or {}

        if tipo in ('texto', 'caixa', 'citacao'):
            texto = str(d.get('texto') or '').strip()
            if not texto:
                add('erro', bid, 'bloco_vazio',
                    'Slide %d: bloco %s (%s) está sem texto.' % (n, bid, tipo),
                    'Preencha o campo texto ou remova o bloco %s.' % bid)
            elif len(texto) > TEXTO_LONGO:
                add('aviso', bid, 'texto_longo',
                    'Slide %d: bloco %s tem %d caracteres (pode ficar denso para projeção).' % (n, bid, len(texto)),
                    'Quebre em tópicos curtos ou divida em dois slides.')

        elif tipo == 'titulo':
            if not str(d.get('titulo') or '').strip():
                add('erro', bid, 'bloco_vazio',
                    'Slide %d: bloco %s (título) está vazio.' % (n, bid),
                    'Defina o campo titulo do bloco %s.' % bid)

        elif tipo == 'lista':
            itens = [str(i).strip() for i in (d.get('itens') or []) if str(i).strip()]
            estrutura = d.get('estrutura') or []
            if not itens and not estrutura:
                add('erro', bid, 'lista_vazia',
                    'Slide %d: lista %s não tem itens.' % (n, bid),
                    'Adicione itens à lista %s ou remova o bloco.' % bid)
            elif d.get('ordenada') and any(_MARCADOR_NUM.match(i) for i in itens):
                add('aviso', bid, 'lista_numeracao_duplicada',
                    'Slide %d: lista ordenada %s tem itens começando com "1."/"2.".' % (n, bid),
                    'Remova a numeração manual dos itens, pois a lista já é ordenada.')

        elif tipo == 'equacao':
            latex = str(d.get('latex') or '').strip()
            if not latex:
                add('erro', bid, 'equacao_vazia',
                    'Slide %d: bloco de equação %s está sem fórmula LaTeX.' % (n, bid),
                    'Informe o campo latex no bloco %s.' % bid)
            elif latex.count('{') != latex.count('}'):
                add('erro', bid, 'latex_chaves_desbalanceadas',
                    'Slide %d: equação %s tem chaves { } desbalanceadas.' % (n, bid),
                    'Corrija a abertura e o fechamento de chaves na fórmula do bloco %s.' % bid)

        elif tipo == 'atividade':
            mod = d.get('modalidade')
            pergunta = str(d.get('pergunta') or '').strip()
            if not pergunta:
                add('erro', bid, 'atividade_sem_pergunta',
                    'Slide %d: atividade %s está sem pergunta.' % (n, bid),
                    'Defina o campo pergunta da atividade %s.' % bid)
            if mod == 'quiz':
                opcoes = [str(o).strip() for o in (d.get('opcoes') or []) if str(o).strip()]
                certo = d.get('indiceCorreto')
                if len(opcoes) < 2:
                    add('erro', bid, 'quiz_poucas_opcoes',
                        'Slide %d: quiz %s precisa de pelo menos 2 opções preenchidas.' % (n, bid),
                        'Inclua ao menos 2 opções distintas em opcoes.')
                elif len({o.lower() for o in opcoes}) != len(opcoes):
                    add('erro', bid, 'quiz_opcoes_repetidas',
                        'Slide %d: quiz %s tem opções repetidas.' % (n, bid),
                        'Torne todas as alternativas do quiz distintas.')
                if not (type(certo) is int and 0 <= certo < len(opcoes)):
                    add('erro', bid, 'quiz_gabarito_invalido',
                        'Slide %d: quiz %s está sem indiceCorreto válido.' % (n, bid),
                        'Defina indiceCorreto entre 0 e %d.' % max(0, len(opcoes) - 1))
            elif mod == 'sequencia-grafo' and not tem_grafo:
                add('erro', bid, 'grafo_ausente',
                    'Slide %d: atividade sequencia-grafo %s não tem bloco de grafo no mesmo slide.' % (n, bid),
                    'Adicione um bloco grafos ao slide %d ou troque a modalidade da atividade.' % n)

        elif tipo == 'tabela':
            cab = d.get('cabecalhos') or []
            linhas = d.get('linhas') or []
            if not cab and not linhas:
                add('erro', bid, 'tabela_vazia',
                    'Slide %d: tabela %s está vazia.' % (n, bid),
                    'Preencha cabecalhos e linhas da tabela %s.' % bid)

        # Checagem de $ desbalanceado em qualquer bloco de texto/atividade/lista
        if tipo != 'codigo':
            for campo, valor in _textos_com_latex(d):
                if _contar_cifroes_soltos(valor) % 2:
                    add('erro', bid, 'latex_desbalanceado',
                        'Slide %d: bloco %s (%s) tem um "$" sem par.' % (n, bid, campo),
                        'Feche o par de $...$ ou remova o cifrão solto no bloco %s.' % bid)
                    break

    return achados


def verificar(projeto, escopo_slides=None):
    """Executa todas as regras simbólicas no projeto.

    `escopo_slides` (opcional): conjunto de números 1-based de slides a verificar.
    Devolve dict {'ok': bool, 'erros': [...], 'avisos': [...], 'resumo': str}.
    """
    if not hasattr(projeto, 'dados_para_consulta'):
        return {'ok': True, 'erros': [], 'avisos': [], 'resumo': 'Verificação indisponível para este projeto.'}
    dados = projeto.dados_para_consulta()
    slides = dados.get('slides') or []
    escopo = set(escopo_slides) if escopo_slides is not None else None

    erros, avisos = [], []
    vistos = set()

    def registrar(item):
        chave = (item['gravidade'], item.get('slide'), item.get('bloco'), item['regra'], item['mensagem'])
        if chave in vistos:
            return
        vistos.add(chave)
        (erros if item['gravidade'] == 'erro' else avisos).append(item)

    for slide in slides:
        if escopo is not None and slide['n'] not in escopo:
            continue
        for item in _verificar_slide(slide):
            registrar(item)

    # Reaproveita alertas especializados de cena3d e aula inteira de autoria.revisar
    alvo = getattr(projeto, 'projeto', projeto)
    if hasattr(alvo, 'slides') and isinstance(alvo.slides, list):
        rev = autoria.revisar(alvo)
        for alerta in rev.get('alertas') or []:
            n = alerta.get('slide')
            if escopo is not None and n not in escopo:
                continue
            msg = alerta.get('mensagem', '')
            if 'equações soltas' in msg or 'Há ' in msg and ' blocos.' in msg:
                continue  # já coberto acima com regra tipada
            grav = 'erro' if '$ sem par' in msg else 'aviso'
            registrar({
                'gravidade': grav,
                'slide': n,
                'bloco': alerta.get('bloco'),
                'regra': 'autoria_cena3d',
                'mensagem': 'Slide %s: %s' % (n, msg) if n else msg,
                'sugestao': '',
            })
        if escopo is None:
            for msg in rev.get('aula') or []:
                registrar({
                    'gravidade': 'aviso',
                    'slide': None,
                    'bloco': None,
                    'regra': 'autoria_aula',
                    'mensagem': msg,
                    'sugestao': '',
                })

    # Títulos duplicados em slides consecutivos (apenas aviso)
    anterior_titulo = None
    for slide in slides:
        titulo_atual = ''
        for b in slide.get('blocos') or []:
            if b.get('T') == 'titulo':
                titulo_atual = str((b.get('d') or {}).get('titulo') or '').strip().lower()
                break
        if titulo_atual and titulo_atual == anterior_titulo and (escopo is None or slide['n'] in escopo):
            registrar({
                'gravidade': 'aviso',
                'slide': slide['n'],
                'bloco': None,
                'regra': 'titulo_duplicado',
                'mensagem': 'Slide %d repete o mesmo título do slide anterior.' % slide['n'],
                'sugestao': 'Dê um título específico para diferenciar a ideia deste slide.',
            })
        anterior_titulo = titulo_atual or None

    if not erros and not avisos:
        resumo = 'Verificação OK: nenhum erro ou aviso encontrado.'
    else:
        partes = []
        if erros:
            partes.append('%d erro(s)' % len(erros))
        if avisos:
            partes.append('%d aviso(s)' % len(avisos))
        resumo = 'Verificação encontrou %s.' % ' e '.join(partes)
    return {'ok': not erros, 'erros': erros, 'avisos': avisos, 'resumo': resumo}


def formatar_para_modelo(diagnostico):
    """Formata defeitos estruturais como instruções objetivas para um ciclo de autorreparo."""
    erros = diagnostico.get('erros') or []
    if not erros:
        return ''
    linhas = ['A verificação automática encontrou problemas nos slides alterados. Corrija antes de encerrar:']
    for item in erros[:10]:
        dica = (' Sugestão: ' + item['sugestao']) if item.get('sugestao') else ''
        linhas.append('- [%s] %s%s' % (item['regra'], item['mensagem'], dica))
    return '\n'.join(linhas)


def formatar_relatorio(diagnostico):
    """Formata relatório legível para o terminal/usuário."""
    erros = diagnostico.get('erros') or []
    avisos = diagnostico.get('avisos') or []
    if not erros and not avisos:
        return diagnostico.get('resumo') or 'Verificação OK: nenhum problema encontrado.'
    linhas = [diagnostico.get('resumo') or 'Resultado da verificação:']
    if erros:
        linhas.append('Erros estruturais:')
        for item in erros[:15]:
            linhas.append('  - %s' % item['mensagem'])
    if avisos:
        linhas.append('Avisos de qualidade:')
        for item in avisos[:15]:
            linhas.append('  - %s' % item['mensagem'])
    return '\n'.join(linhas)
