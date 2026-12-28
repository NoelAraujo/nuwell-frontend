"""PDF da aula -> slides. O programa lê o PDF (poppler e OCR) e grava os slides; o modelo só
devolve, em JSON, o que vai em cada um. Sem laço de ferramentas, um modelo pequeno dá conta."""

import base64
import contextlib
import json
import re
import shutil
import subprocess
import tempfile
import unicodedata
from collections import Counter
from concurrent.futures import ThreadPoolExecutor
from pathlib import Path

from .ollama import Cancelado, ErroOllama

MAX_PDF = 24 * 1024 * 1024
MAX_PAGINAS = 200
MAX_FIGURAS = 16 * 1024 * 1024  # em data URL, somadas
PARALELAS = 4                   # só no provedor externo
LARGURA = 1000                  # largura em que as páginas são desenhadas


class ErroPdf(ValueError):
    pass


def _rodar(*args, texto=True):
    try:
        r = subprocess.run(args, capture_output=True, timeout=120, check=True)
    except FileNotFoundError:
        raise ErroPdf('Falta o programa %s (pacote poppler-utils).' % args[0])
    except (subprocess.CalledProcessError, subprocess.TimeoutExpired):
        raise ErroPdf('Não consegui ler o PDF. Confira se o arquivo abre e não tem senha.')
    return r.stdout.decode('utf-8', 'replace') if texto else r.stdout


def _palavras(texto):
    sem = unicodedata.normalize('NFD', texto.lower()).encode('ascii', 'ignore').decode()
    return re.findall(r'[a-z0-9]{2,}', sem)


# --- leitura ----------------------------------------------------------------

def _imagens(pdf, pasta):
    """Imagens de cada página e onde estão, em frações da página."""
    _rodar('pdftohtml', '-xml', '-nodrm', '-q', str(pdf), str(pasta / 'x'))
    saida = {}
    xml = (pasta / 'x.xml').read_text('utf-8', 'replace')
    for trecho in xml.split('<page ')[1:]:
        topo = dict(re.findall(r'(\w+)="([\d.-]+)"', trecho[:trecho.find('>')]))
        largura, altura = float(topo['width']), float(topo['height'])
        caixas = []
        for achado in re.finditer(r'<image ([^>]*)/>', trecho):
            a = dict(re.findall(r'(\w+)="([\d.-]+)"', achado[1]))
            x, y = float(a['left']) / largura, float(a['top']) / altura
            w, h = abs(float(a['width'])) / largura, abs(float(a['height'])) / altura
            if w >= .12 and h >= .1:
                caixas.append((max(x, 0), max(y, 0), min(x + w, 1), min(y + h, 1)))
        saida[int(topo['number'])] = caixas
    return saida


def _sem_repetidas(paginas):
    """Animação do Beamer vira uma página por passo: fica só a última, a completa."""
    saida = []
    for i, p in enumerate(paginas):
        seguinte = paginas[i + 1] if i + 1 < len(paginas) else None
        if seguinte and p['titulo'] == seguinte['titulo'] and p['titulo']:
            if not Counter(_palavras(p['texto'])) - Counter(_palavras(seguinte['texto'])):
                continue
        saida.append(p)
    return saida


def ler(pdf, pasta):
    """[{n, texto, titulo, caixas, escaneada}], já sem os passos repetidos."""
    info = _rodar('pdfinfo', str(pdf))
    total = int(re.search(r'^Pages:\s+(\d+)', info, re.M)[1])
    if total > MAX_PAGINAS:
        raise ErroPdf('O PDF tem %d páginas; o limite é %d. Divida o arquivo.' % (total, MAX_PAGINAS))
    textos = _rodar('pdftotext', '-layout', str(pdf), '-').split('\f')
    imagens = _imagens(pdf, pasta)
    # Logotipo e fundo se repetem na mesma posição em quase todas as páginas.
    vezes = Counter(tuple(round(v, 2) for v in c) for caixas in imagens.values() for c in caixas)
    fixas = {c for c, v in vezes.items() if v > max(3, total * .4)}
    paginas = []
    for n in range(1, total + 1):
        texto = textos[n - 1] if n <= len(textos) else ''
        caixas = [c for c in imagens.get(n, []) if tuple(round(v, 2) for v in c) not in fixas]
        inteira = any((c[2] - c[0]) * (c[3] - c[1]) > .6 for c in caixas)
        escaneada = len(_palavras(texto)) < 8 and inteira
        linhas = [l.strip() for l in texto.splitlines() if l.strip()]
        paginas.append({'n': n, 'texto': re.sub(r'[ \t]{3,}', '  ', texto).strip(),
                        'titulo': linhas[0] if linhas else '',
                        'caixas': [] if escaneada else caixas, 'escaneada': escaneada})
    return _sem_repetidas(paginas)


def desenhar(pdf, pasta, n, caixa=None, largura=LARGURA):
    """JPEG da página, ou só do pedaço `caixa` (frações)."""
    destino = pasta / ('p%d-%d' % (n, largura))
    inteira = destino.with_suffix('.jpg')
    if not inteira.exists():
        _rodar('pdftoppm', '-jpeg', '-jpegopt', 'quality=82', '-singlefile', '-f', str(n), '-l', str(n),
               '-scale-to-x', str(largura), '-scale-to-y', '-1', str(pdf), str(destino))
    if caixa is None:
        return inteira.read_bytes()
    info = _rodar('pdfinfo', '-f', str(n), '-l', str(n), str(pdf))
    pw, ph = map(float, re.search(r'size:\s+([\d.]+) x ([\d.]+)', info).groups())
    if re.search(r'rot:\s+(90|270)', info):
        pw, ph = ph, pw
    altura = largura * ph / pw
    x, y = int(caixa[0] * largura), int(caixa[1] * altura)
    w, h = max(int((caixa[2] - caixa[0]) * largura), 1), max(int((caixa[3] - caixa[1]) * altura), 1)
    corte = pasta / ('c%d-%d-%d' % (n, x, y))
    _rodar('pdftoppm', '-jpeg', '-jpegopt', 'quality=85', '-singlefile', '-f', str(n), '-l', str(n),
           '-scale-to-x', str(largura), '-scale-to-y', '-1',
           '-x', str(x), '-y', str(y), '-W', str(w), '-H', str(h), str(pdf), str(corte))
    return corte.with_suffix('.jpg').read_bytes()


def _b64(dados):
    return base64.b64encode(dados).decode()


# --- modelo ------------------------------------------------------------------

_S = {'type': 'string'}
_L = {'type': 'array', 'items': _S}
ESQUEMA = {'type': 'object', 'required': ['slides'], 'properties': {'slides': {'type': 'array', 'items': {
    'type': 'object', 'required': ['pagina', 'titulo'], 'properties': {
        'pagina': {'type': 'integer'}, 'titulo': _S, 'paragrafo': _S, 'topicos': _L,
        'formulas': _L, 'codigo': _S, 'linguagem': _S,
        'tabela': {'type': 'object', 'properties': {'cabecalhos': _L, 'linhas': {'type': 'array', 'items': _L}}},
        'figura': {'type': 'object', 'properties': {
            'caixa': {'type': 'array', 'items': {'type': 'integer'}}, 'legenda': _S}},
    }}}}}

REGRAS = """Você transforma páginas do PDF de uma aula em slides. Responda só o JSON pedido.
- Use apenas o que está nas páginas. Não invente, não complete, não traduza. Corrija só acentos e palavras quebradas pela extração.
- titulo: o título da página; se não houver, um título curto do assunto.
- topicos: as ideias em frases curtas, no máximo 6 por slide e 20 palavras cada. paragrafo: só para definição ou texto corrido curto.
- codigo: copie o código ou pseudocódigo linha por linha, com os recuos; informe linguagem. formulas: cada equação separada, em LaTeX, sem cifrões. tabela: só se a página tiver uma.
- pagina: o número da página de onde o slide saiu.
- Ignore rodapé, numeração, nome da instituição repetido e avisos."""
UMA_POR_PAGINA = '- Faça exatamente um slide por página.'
DENSA = '- Página com muito texto: faça de 1 a 3 slides, um por assunto, sem perder conceitos.'
COM_FIGURA = ('- Se a imagem da página mostrar um desenho, diagrama ou gráfico importante, informe figura.caixa = '
              '[esquerda, topo, direita, base] em milésimos da largura e da altura da página, envolvendo só o '
              'desenho, e uma legenda curta. Sem desenho, omita figura.')
OCR = ('Transcreva todo o texto desta página, na ordem de leitura, sem comentar. Preserve títulos, listas, '
       'fórmulas e código. Responda só a transcrição.')


class Modelo:
    def __init__(self, cliente, modelo, cancelamento, contexto, temperatura):
        self.cliente, self.modelo, self.cancelamento = cliente, modelo, cancelamento
        self.contexto, self.temperatura = max(contexto, 8192), min(temperatura, .2)
        self.externo = getattr(cliente, 'provedor', None) is not None
        try:
            self.ve = 'vision' in cliente.capacidades(modelo, modelo)
        except (ErroOllama, TypeError):
            self.ve = False

    def pedir(self, instrucoes, texto, imagens=(), esquema=None):
        self.cancelamento.conferir()
        usuario = {'role': 'user', 'content': texto}
        if imagens:
            usuario['images'] = [_b64(i) for i in imagens]
        corpo = {'model': self.modelo, 'think': False,
                 'messages': [{'role': 'system', 'content': instrucoes}, usuario],
                 'options': {'num_ctx': self.contexto, 'temperature': self.temperatura,
                             'num_predict': 8192 if self.externo else 3000}}
        if esquema:
            corpo['format'] = esquema
        return ''.join((p.get('message') or {}).get('content') or ''
                       for p in self.cliente.chat(corpo, self.cancelamento))


def _ocr(modelo, pdf, pasta, pagina):
    if shutil.which('tesseract'):
        imagem = pasta / ('o%d.jpg' % pagina['n'])
        imagem.write_bytes(desenhar(pdf, pasta, pagina['n'], largura=2000))
        for linguas in ('por+eng', 'eng'):
            try:
                return _rodar('tesseract', str(imagem), 'stdout', '-l', linguas).strip()
            except ErroPdf:
                continue
    if modelo.ve:
        return modelo.pedir(OCR, 'Página %d.' % pagina['n'], [desenhar(pdf, pasta, pagina['n'], largura=1400)]).strip()
    return ''


def _lotes(paginas, por_vez):
    """Páginas de slide vão em grupos; página densa (apostila) vai sozinha."""
    lotes, atual = [], []
    for p in paginas:
        if len(_palavras(p['texto'])) > 130:
            lotes += [atual] if atual else []
            lotes.append([p])
            atual = []
            continue
        atual.append(p)
        if len(atual) == por_vez:
            lotes.append(atual)
            atual = []
    return lotes + ([atual] if atual else [])


def _fiel(slide, texto):
    """O slide fala do que está na página? Barra resposta inventada."""
    dito = _palavras(' '.join([str(slide.get('titulo', '')), str(slide.get('paragrafo', ''))]
                              + [str(t) for t in slide.get('topicos') or []]))
    if len(dito) < 6:
        return True
    fonte = set(_palavras(texto))
    return sum(w in fonte for w in dito) / len(dito) >= .5


def _cru(pagina):
    """Sem o modelo: o texto da própria página."""
    linhas = [l.strip() for l in pagina['texto'].splitlines() if l.strip()]
    return {'pagina': pagina['n'], 'titulo': linhas[0][:90] if linhas else 'Página %d' % pagina['n'],
            'topicos': linhas[1:13]}


def _converter_lote(modelo, pdf, pasta, lote):
    """Devolve [(slide, pagina)] e se o modelo falhou."""
    densa = len(lote) == 1 and len(_palavras(lote[0]['texto'])) > 130
    # Desenho vetorial não aparece na leitura do PDF: quem enxerga recebe a página para achá-lo.
    olhar = [p for p in lote if modelo.ve and not p['caixas']]
    regras = '\n'.join([REGRAS, DENSA if densa else UMA_POR_PAGINA] + ([COM_FIGURA] if olhar else []))
    texto = '\n\n'.join('=== PÁGINA %d ===\n%s' % (p['n'], p['texto'][:6000]) for p in lote)
    if olhar:
        texto += '\n\nSeguem as imagens das páginas %s, nesta ordem. Use-as para as fórmulas e os desenhos.' \
            % ', '.join(str(p['n']) for p in olhar)
    imagens = [desenhar(pdf, pasta, p['n'], largura=800) for p in olhar]
    for _ in range(2):
        resposta = modelo.pedir(regras, texto, imagens, ESQUEMA)
        try:
            slides = [s for s in json.loads(resposta)['slides'] if isinstance(s, dict)]
        except (ValueError, KeyError, TypeError):
            continue
        saida, falhou = [], False
        for p in lote:
            meus = [s for s in slides if s.get('pagina') == p['n'] or len(lote) == 1]
            for i, s in enumerate(meus):  # um desenho por página
                if p not in olhar or any('figura' in a and _caixa_do_modelo(a['figura']) for a in meus[:i]):
                    s.pop('figura', None)
            # Com a imagem e pouco texto, a fonte é o desenho: não há com que comparar.
            pelo_desenho = p in olhar and len(_palavras(p['texto'])) < 60
            bons = [s for s in meus if pelo_desenho or _fiel(s, p['texto'])]
            if bons:
                saida += [(s, p) for s in bons]
            elif len(lote) > 1:  # modelo pequeno se perde em grupo: a página vai de novo, sozinha
                refeito, ruim = _converter_lote(modelo, pdf, pasta, [p])
                saida += refeito
                falhou = falhou or ruim
            else:
                saida.append((_cru(p), p))
                falhou = True
        return saida, falhou
    if len(lote) > 1:
        refeitos = [_converter_lote(modelo, pdf, pasta, [p]) for p in lote]
        return [par for pares, _ in refeitos for par in pares], any(ruim for _, ruim in refeitos)
    return [(_cru(lote[0]), lote[0])], True


# --- gravação ----------------------------------------------------------------

def _textos(valor, limite):
    return [str(v).strip().lstrip('•-–* ').strip() for v in valor if str(v).strip()][:limite] \
        if isinstance(valor, list) else []


def _textos_crus(valor, limite):
    """Fórmulas: sem cifrões, mas sem mexer em sinais como o menos inicial."""
    return [t for t in (str(v).strip().strip('$').strip() for v in valor) if t][:limite] \
        if isinstance(valor, list) else []


def _caixa_do_modelo(figura):
    caixa = figura.get('caixa') if isinstance(figura, dict) else None
    if not (isinstance(caixa, list) and len(caixa) == 4 and all(isinstance(v, (int, float)) for v in caixa)):
        return None
    x0, y0, x1, y1 = (min(max(v / 1000, 0), 1) for v in caixa)
    if x1 - x0 < .1 or y1 - y0 < .08:
        return None
    return (max(x0 - .02, 0), max(y0 - .02, 0), min(x1 + .02, 1), min(y1 + .02, 1))


class Escritor:
    def __init__(self, projeto, pdf, pasta):
        self.projeto, self.pdf, self.pasta = projeto, pdf, pasta
        self.figuras = 0
        self.usadas = set()
        self.feitos = 0

    def _bloco(self, tipo, dados):
        """Um bloco recusado não derruba o slide nem a conversão."""
        try:
            self.projeto.executar('adicionar_bloco', {'tipo': tipo, 'dados': dados})
        except ValueError:
            return False
        return True

    def _figura(self, pagina, caixa, legenda):
        chave = (pagina['n'], caixa)
        if chave in self.usadas or self.figuras > MAX_FIGURAS:
            return
        url = 'data:image/jpeg;base64,' + _b64(desenhar(self.pdf, self.pasta, pagina['n'], caixa, 1400))
        self.usadas.add(chave)
        self.figuras += len(url)
        self.projeto.arquivos.add(url)
        self._bloco('figura', {'tipo': 'imagem', 'imagem': url, **({'legenda': legenda} if legenda else {})})

    def slide(self, s, pagina):
        titulo = str(s.get('titulo') or '').strip()[:120] or 'Página %d' % pagina['n']
        self.projeto.executar('novo_slide', {'categoria': titulo[:80]})
        self.feitos += 1
        self._bloco('titulo', {'titulo': titulo})
        paragrafo = str(s.get('paragrafo') or '').strip()
        if paragrafo:
            self._bloco('texto', {'texto': paragrafo})
        topicos = _textos(s.get('topicos'), 12)
        if topicos:
            self._bloco('lista', {'itens': topicos})
        codigo = str(s.get('codigo') or '').strip('\n')
        if codigo.strip():
            self._bloco('codigo', {'linguagem': str(s.get('linguagem') or 'text').lower(), 'codigo': codigo})
        for formula in _textos_crus(s.get('formulas'), 4):
            self._bloco('equacao', {'latex': formula})
        tabela = s.get('tabela')
        if isinstance(tabela, dict) and tabela.get('cabecalhos') and tabela.get('linhas'):
            self._bloco('tabela', {'cabecalhos': tabela['cabecalhos'], 'linhas': tabela['linhas']})
        legenda = str((s.get('figura') or {}).get('legenda') or '') if isinstance(s.get('figura'), dict) else ''
        for caixa in pagina['caixas'][:3]:
            self._figura(pagina, caixa, '')
        recorte = _caixa_do_modelo(s.get('figura'))
        if recorte:
            self._figura(pagina, recorte, legenda[:160])
        if pagina['texto']:
            self.projeto.executar('configurar_slide', {'notes': 'Página %d do PDF:\n%s'
                                                       % (pagina['n'], pagina['texto'][:3000])})


def _faixa(lote):
    return '%d' % lote[0]['n'] if len(lote) == 1 else '%d–%d' % (lote[0]['n'], lote[-1]['n'])


def _converter(projeto, pdf, pasta, modelo, emitir):
    emitir('ferramenta', nome='ler_pdf', args={})
    paginas = ler(pdf, pasta)
    escaneadas = [p for p in paginas if p['escaneada']]
    for p in escaneadas:
        p['texto'] = _ocr(modelo, pdf, pasta, p)
    sem_texto = [p for p in escaneadas if not p['texto']]
    # Sem texto nem figura não há o que pôr no slide (capa em branco, separador).
    uteis = [p for p in paginas if p['texto'] or p['caixas']]
    if not uteis:
        raise ErroPdf('O PDF é só imagem e não há como ler o texto. Instale o tesseract ou escolha um '
                      'modelo que enxergue imagens.')
    emitir('resultado', nome='ler_pdf', ok=True, texto='%d páginas a converter%s.' % (
        len(uteis), ', %d lidas por OCR' % len(escaneadas) if escaneadas else ''))

    # No servidor o projeto vem embrulhado numa trava; os atributos são lidos do de dentro.
    interno = projeto.__dict__.get('projeto', projeto)
    trava = projeto.__dict__['trava'] if interno is not projeto else contextlib.nullcontext()
    escritor = Escritor(interno, pdf, pasta)
    vazios = [s for s in interno.slides if not s['blocos']] if len(interno.slides) == 1 else []
    lotes = _lotes(uteis, 4 if modelo.externo else 2)
    falhas = []
    executor = ThreadPoolExecutor(PARALELAS if modelo.externo else 1)
    try:
        futuros = [executor.submit(_converter_lote, modelo, pdf, pasta, lote) for lote in lotes]
        for lote, futuro in zip(lotes, futuros):
            emitir('ferramenta', nome='converter_paginas', args={'paginas': _faixa(lote)})
            slides, falhou = futuro.result()
            modelo.cancelamento.conferir()
            with trava:
                for slide, pagina in slides:
                    escritor.slide(slide, pagina)
                for vazio in vazios:
                    interno.slides.remove(vazio)
                vazios = []
            if falhou:
                falhas.append(_faixa(lote))
            emitir('resultado', nome='converter_paginas', ok=True, texto='%d slide(s).' % len(slides))
            emitir('aula', resumo=projeto.resumo())
    finally:
        executor.shutdown(wait=False, cancel_futures=True)

    avisos = []
    if falhas:
        avisos.append('Em parte das páginas %s a resposta do modelo não serviu e usei o texto como estava.' % ', '.join(falhas))
    if sem_texto:
        avisos.append('%d página(s) escaneada(s) ficaram só de fora, sem OCR.' % len(sem_texto))
    mensagem = ' '.join(['Criei %d slides a partir do PDF.' % escritor.feitos] + avisos
                        + ['O texto original de cada página está nas notas do slide.'])
    emitir('resposta', texto=mensagem)
    return mensagem


def executar(projeto, dados, pedido, modelo, emitir, cancelamento, cliente, contexto=8192, temperatura=.2, **_):
    """Uma execução completa, com os mesmos eventos das do agente."""
    emitir('inicio', modelo=modelo, pedido=pedido)
    try:
        with tempfile.TemporaryDirectory(prefix='nuwell-pdf-') as temporaria:
            pasta = Path(temporaria)
            pdf = pasta / 'aula.pdf'
            pdf.write_bytes(dados)
            m = Modelo(cliente, modelo, cancelamento, contexto, temperatura)
            estado, mensagem = 'concluido', _converter(projeto, pdf, pasta, m, emitir)
    except Cancelado:
        estado, mensagem = 'cancelado', 'A conversão foi cancelada. Os slides já criados continuam na aula.'
    except (ErroPdf, ErroOllama) as erro:
        estado, mensagem = 'erro', str(erro)
    except Exception as erro:  # a página precisa receber o fim
        estado, mensagem = 'erro', 'Ocorreu um erro interno ao converter: %s: %s' % (type(erro).__name__, erro)
    emitir('fim', estado=estado, mensagem=mensagem)
    return estado
