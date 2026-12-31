"""Interpretação de pedidos em linguagem natural para alterar configurações da CLI."""
import re

from .cli_tela import cor
from .memoria import MemoriaSessao
from .ollama import ErroOllama

PALAVRAS_IGNORADAS_MODELO = {
    'barato', 'baratos', 'gratis', 'grátis', 'free', 'mais', 'local',
    'openrouter', 'deepseek', 'ollama', 'de', 'do', 'da', 'dos', 'das',
    'no', 'na', 'nos', 'nas', 'em', 'com', 'por', 'para', 'pra', 'pro',
    'um', 'uma', 'o', 'a', 'os', 'as', 'e', 'ou', 'que', 'seja',
    'esse', 'essa', 'este', 'esta', 'meu', 'seu', 'modelo', 'modelos', 'provedor',
}

VERBO_CONFIG_INICIO = re.compile(
    r'^(?:por\s+favor[,]?\s+)?(?:pode\s+|quero\s+que\s+)?'
    r'(?:mud[ae]r?|troqu?e|trocar|alter[ae]r?|us[ae]r?|volt[ae]r?|conect[ae]r?|'
    r'defin[ae]r?|ajust[ae]r?|coloc[ae]r?|deix[ae]r?|aument[ae]r?|diminu[ai]r?|'
    r'limit[ae]r?|desligu?e|desligar|desativ[ae]r?|ligu?e|ligar|ativ[ae]r?|'
    r'mostr[ae]r?|busqu?e|buscar|encontr[ae]r?|list[ae]r?|procur[ae]r?)\b'
)

# Exige ao menos uma letra no ID para não confundir proporções/horas/frações (16:9, 10:30, 1/2).
_RE_MODELO_ID = re.compile(
    r'\b(?=[a-z0-9._:/-]*[a-z])([a-z0-9._-]+/[a-z0-9._:-]+|[a-z0-9._-]+:[a-z0-9._-]+)\b',
    re.I,
)

def responder_sobre_arquivo(pedido, destino):
    """Responde diretamente perguntas sobre onde o arquivo da aula está salvo em disco."""
    return MemoriaSessao(destino=destino).responder(pedido)


def _aplicar_modelo(valor, args, cliente, estado_repl, selecionar_modelo_fn):
    if selecionar_modelo_fn is not None:
        selecionar_modelo_fn(valor, args, cliente, estado_repl)
        return
    args.modelo = valor
    print(cor('32', 'Modelo alterado para %s.' % args.modelo))


def configurar_por_pedido(pedido, args, cliente, estado_repl, trocar_provedor_fn, listar_modelos_fn,
                          selecionar_modelo_fn=None):
    """Interpreta pedidos naturais para alterar provedor, modelo, temperatura, contexto, PDF, voltas ou pensamento."""
    baixo = pedido.strip().lower()
    if not VERBO_CONFIG_INICIO.search(baixo):
        return False
    trocou_algo = False

    # 1. Trocar provedor: "mude para deepseek", "troque para modelo de openrouter..."
    m_prov = re.search(r'\b(mud[ae]|troqu?e|alter[ae]|us[ae]|volt[ae]|conect[ae])\b.*\b(openrouter|ollama|local|strata)\b', baixo)
    if not m_prov and 'modelo' not in baixo:
        m_prov = re.search(r'\b(mud[ae]|troqu?e|alter[ae]|us[ae]|volt[ae]|conect[ae])\b.*\b(deepseek)\b', baixo)
    if m_prov:
        alvo = m_prov.group(2)
        if not trocar_provedor_fn(alvo, cliente, estado_repl):
            return True
        trocou_algo = True

    # 2. Buscar modelo barato / grátis
    if re.search(r'\b(modelo|modelos)\b', baixo) and re.search(r'\b(barat[oa]s?|gr[aá]tis|gratuit[oa]s?|free|mais em conta)\b', baixo):
        filtro = 'gratis' if re.search(r'\b(gr[aá]tis|gratuit[oa]s?|free)\b', baixo) else ''
        listar_modelos_fn(cliente, args, estado_repl, filtro=filtro, ordenar_preco=True)
        return True

    # 3. Trocar modelo por ID explícito (ex.: "google/gemini-2.5-flash" ou "qwen3:8b")
    m_id = _RE_MODELO_ID.search(pedido.strip())
    if m_id and re.search(r'\b(mud[ae]|troqu?e|alter[ae]|us[ae]|defin[ae]|modelo)\b', baixo):
        _aplicar_modelo(m_id.group(1), args, cliente, estado_repl, selecionar_modelo_fn)
        return True

    # 4. Se pediu provedor com dica de modelo (ex.: "openrouter, com deepseek flash")
    m_com = re.search(r'\bcom\s+([a-z0-9._\s-]+)', baixo) if trocou_algo else None
    if m_com:
        dica = m_com.group(1)
        termos = [t for t in re.split(r'[\s,;]+', dica.strip()) if t and t not in PALAVRAS_IGNORADAS_MODELO]
        if not termos and 'deepseek' in dica:
            termos = ['deepseek']
        if termos:
            try:
                disponiveis = [m['nome'] for m in cliente.modelos()]
                achados = [n for n in disponiveis if all(t in n.lower() for t in termos)]
                if not achados:
                    achados = [n for n in disponiveis if any(t in n.lower() for t in termos)]
                if len(achados) == 1:
                    _aplicar_modelo(achados[0], args, cliente, estado_repl, selecionar_modelo_fn)
                elif achados:
                    estado_repl['ultimos_modelos'] = achados[:10]
                    print(cor('33', 'Modelos encontrados para "%s":' % ' '.join(termos)))
                    for i, nome in enumerate(achados[:10], 1):
                        print('  %2d. %s' % (i, nome))
                    print(cor('2', 'Use "/modelo <número>" ou "/modelo <nome>" para ativar um deles.'))
            except ErroOllama as erro:
                print(cor('31', str(erro)))
        return True
    if trocou_algo:
        return True

    # Temperatura
    m_temp = re.search(r'\btemperatura\b.*?(\d+(?:[.,]\d+)?)', baixo)
    if m_temp and re.search(r'\b(mud|troq|alter|defin|coloc|ajust|deix)', baixo):
        args.temperatura = max(0.0, min(2.0, float(m_temp.group(1).replace(',', '.'))))
        print(cor('32', 'Temperatura alterada para %.2f.' % args.temperatura))
        return True

    # Contexto
    m_ctx = re.search(r'\bcontexto\b.*?(\d{3,6})', baixo)
    if m_ctx and re.search(r'\b(mud|troq|alter|defin|coloc|ajust|deix|aument|diminu)', baixo):
        args.contexto = int(m_ctx.group(1))
        print(cor('32', 'Memória de contexto alterada para %d tokens.' % args.contexto))
        return True

    # Trocar modelo por número da lista ou por nome simples (ignorando preposições e stopwords)
    m_mod = re.search(
        r'\b(?:mud[ae]|troqu?e|alter[ae]|us[ae]|defin[ae])\b.*\bmodelo\s+(?:para\s+|o\s+)?([A-Za-z0-9._:/-]+)',
        pedido.strip(),
        re.I,
    )
    if m_mod:
        candidato = m_mod.group(1)
        if candidato.rstrip('.').isdigit() and estado_repl.get('ultimos_modelos'):
            _aplicar_modelo(candidato, args, cliente, estado_repl, selecionar_modelo_fn)
            return True
        if candidato.lower() not in PALAVRAS_IGNORADAS_MODELO and re.search(r'[a-z]', candidato, re.I):
            _aplicar_modelo(candidato, args, cliente, estado_repl, selecionar_modelo_fn)
            return True

    # max_voltas
    m_voltas = re.search(r'\b(?:max_voltas|voltas)\b.*?(\d{1,3})', baixo)
    if m_voltas and re.search(r'\b(mud|troq|alter|defin|coloc|ajust|deix|aument|diminu|limit)', baixo):
        args.max_voltas = max(1, min(100, int(m_voltas.group(1))))
        print(cor('32', 'Limite de voltas alterado para %d.' % args.max_voltas))
        return True

    # modo_pdf
    m_pdf = re.search(r'\bpdf\b.*\b(fiel|melhorado|guiada)\b', baixo)
    if m_pdf and re.search(r'\b(mud|troq|alter|defin|coloc|us|modo)', baixo):
        args.modo_pdf = m_pdf.group(1)
        print(cor('32', 'Modo PDF alterado para %s.' % args.modo_pdf))
        return True

    # Pensamento (evita capturar frases como "mostre como pensar sobre grafos")
    if re.search(r'\bpensamento\b|\bmodo\s+(?:de\s+)?pensar\b', baixo) or (
        re.search(r'\bpensar\b', baixo) and re.search(r'\b(deslig|desativ|ligu?e|ligar|ativ)', baixo)
    ):
        if re.search(r'\b(deslig|desativ|sem\b)', baixo):
            args.sem_pensar = True
            print(cor('32', 'Modo de pensamento desligado (respostas mais rápidas).'))
            return True
        if re.search(r'\b(lig|ativ|com\b|mostr)', baixo):
            args.sem_pensar = False
            args.ver_pensamento = 'mostr' in baixo
            print(cor('32', 'Modo de pensamento ativado.'))
            return True
    return False
