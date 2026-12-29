"""Memória simbólica da sessão (inspirada em arquiteturas neurosimbólicas como o Autolith).

Mantém fatos verificados (arquivo em disco, ambiente, decisões aplicadas, episódios recentes,
falhas conhecidas, telemetria e plano ativo) fora do texto livre do LLM. Permite responder
perguntas determinísticas sem gastar tokens e projetar um resumo compacto anti-esquecimento.
"""
import datetime
import re
from pathlib import Path

from . import recursos, verificador
from .tarefas import _simples

MAX_EPISODIOS = 20
MAX_DECISOES = 20
MAX_FALHAS = 12
MAX_REGRAS = 20
MAX_CHECKPOINTS = 10

_DICAS_CORRETIVAS = {
    'slide_vazio': 'Sempre adicione ao menos um bloco de conteúdo logo após chamar novo_slide.',
    'bloco_vazio': 'Nunca crie blocos de texto, título, caixa ou citação com conteúdo vazio.',
    'lista_vazia': 'Inclua ao menos um item preenchido ao criar ou editar um bloco lista.',
    'equacao_vazia': 'Preencha sempre o campo latex com uma fórmula não vazia em blocos equacao.',
    'latex_desbalanceado': 'Sempre feche cada "$" aberto em fórmulas inline ($...$).',
    'latex_chaves_desbalanceadas': 'Verifique se todas as chaves "{" têm "}" correspondente no LaTeX.',
    'quiz_poucas_opcoes': 'Todo quiz precisa de pelo menos 2 opções preenchidas e distintas.',
    'quiz_opcoes_repetidas': 'Todas as alternativas de um quiz devem ser diferentes entre si.',
    'quiz_gabarito_invalido': 'Defina indiceCorreto como inteiro válido (0 até len(opcoes)-1) em todo quiz.',
    'grafo_ausente': 'Atividades sequencia-grafo exigem um bloco grafos no mesmo slide.',
    'tabela_vazia': 'Preencha cabecalhos e linhas ao criar um bloco tabela.',
}

_PEDE_CONTEUDO_SLIDE = re.compile(
    r'\b(cri[ae]r?|mont[ae]r?|adicion\w*|inclu\w*|escrev\w*|expliq\w*|'
    r'reescrev\w*|resum\w*|traduz\w*|slides?|blocos?|quiz\w*|atividades?|'
    r'tabelas?|grafos?|codigos?|equac\w*|listas?|figuras?)\b'
)
_PERGUNTA_LOCAL = re.compile(
    r'\b(onde|aonde|cade|em\s+(?:qual|que)\s+(?:pasta|diretorio|lugar|local)|'
    r'qual\s+(?:e\s+)?o\s+(?:caminho|diretorio|local|lugar|endereco|nome\s+do\s+arquivo))\b'
)
_ALVO_ARQUIVO = re.compile(
    r'\b(arquivo|ndjson|deck|backup|copia\s+anterior|'
    r'salv[aeou]\w*|grav[aeou]\w*|guard[aeou]\w*|'
    r'pasta|diretorio|caminho)\b'
)
_ONDE_AULA = re.compile(
    r'^(?:me\s+(?:diga|mostre|fale)\s+)?(?:onde|aonde|cade)\s+'
    r'(?:esta|fica|ficou|foi\s+parar)\s+(?:a|essa|esta)\s+(?:aula|apresentacao)[?.!\s]*$'
)
_PERGUNTA_MUDANCAS = re.compile(
    r'^(?:me\s+diga\s+)?(?:o\s+que\s+(?:voce|vc)?\s*(?:mudou|alterou|fez)|'
    r'quais\s+(?:foram\s+as\s+)?(?:ultimas?\s+)?(?:mudancas|alteracoes)|'
    r'o\s+que\s+foi\s+(?:feito|alterado|mudado)(?:\s+por\s+ultimo|\s+no\s+ultimo\s+turno)?)[?.!\s]*$'
)
_PERGUNTA_ERROS = re.compile(
    r'^(?:me\s+diga\s+)?(?:qual\s+(?:foi\s+)?o\s+ultimo\s+erro|'
    r'quais\s+(?:foram\s+os\s+)?erros(?:\s+recentes)?|'
    r'o\s+que\s+deu\s+errado)[?.!\s]*$'
)
_PERGUNTA_VERIFICACAO = re.compile(
    r'^(?:verifique|confira|cheque)\s+(?:a\s+aula|os\s+slides|se\s+ha\s+erros)[?.!\s]*$|'
    r'^(?:ha|tem|existe[m]?)\s+(?:algum\s+)?(?:erro|erros|problema|problemas)\s+'
    r'(?:na\s+aula|nos\s+slides|no\s+arquivo)[?.!\s]*$'
)
_PERGUNTA_PLANO = re.compile(
    r'^(?:qual\s+(?:e\s+)?o\s+plano|em\s+que\s+(?:etapa|passo)\s+(?:estamos|esta)|'
    r'mostre\s+o\s+plano|o\s+que\s+(?:ainda\s+)?falta\s+(?:cobrir\s+)?do\s+plano|'
    r'quais\s+etapas\s+do\s+plano\s+(?:faltam|falharam|estao\s+pendentes))[?.!\s]*$'
)
_PERGUNTA_REGRAS = re.compile(
    r'\b(quais\s+(?:regras|restricoes|instrucoes)\s+(?:estao\s+ativas|eu\s+defini|voce\s+tem|existem)|'
    r'liste\s+(?:as\s+)?(?:regras|restricoes)|mostre\s+(?:as\s+)?(?:regras|restricoes))\b'
)
_PERGUNTA_CHECKPOINTS = re.compile(
    r'\b(quais\s+(?:checkpoints|pontos\s+de\s+restauracao)\s+(?:existem|tem|foram\s+salvos)|'
    r'liste\s+(?:os\s+)?(?:checkpoints|pontos\s+de\s+restauracao))\b'
)
_ADICIONAR_REGRA = re.compile(
    r'^(?:por\s+favor[,]?\s+)?(?:lembre(?:-se)?\s+(?:de\s+)?que|guarde\s+(?:a\s+regra\s+)?(?:de\s+)?que|'
    r'anote\s+que|regra\s*:|restricao\s*:)\s+(.+)$',
    re.I,
)
_REGRA_SEMPRE_NUNCA = re.compile(
    r'^(?:por\s+favor[,]?\s+)?((?:sempre|nunca)\s+(?:use|escreva|fale|explique|coloque|evite|mantenha|faca|inclua|adote)\b.+|'
    r'nao\s+use\s+.+\b(?:nesta\s+aula|nessa\s+aula|nos\s+slides)\b.*)$',
    re.I,
)
_REMOVER_REGRA = re.compile(
    r'^(?:por\s+favor[,]?\s+)?(?:esqueca|remova|apague|delete|tire)\s+a\s+(?:regra|restricao)\s+(.+?)[.!?]*$',
    re.I,
)
_PERGUNTA_STATUS_ARQ = re.compile(
    r'\b(nao\s+salv[ao]s?|esta\s+salv[ao]|foi\s+salv[ao]|tamanho\s+do\s+arquivo|'
    r'quando\s+(?:foi\s+)?salv[ao]|alteracoes\s+pendentes)\b'
)
_PERGUNTA_DESFAZER = re.compile(
    r'\b(quantos\s+passos\s+(?:da\s+para\s+|posso\s+)?desfazer|posso\s+desfazer|'
    r'tem\s+(?:algum\s+)?backup|existe\s+backup|copia\s+anterior)\b'
)
_PERGUNTA_ABRIR = re.compile(
    r'\b(como\s+(?:eu\s+)?abr[io]\w*\s+(?:essa|esta|a)\s+(?:aula|apresentacao|arquivo)|'
    r'qual\s+(?:e\s+)?(?:a\s+)?url\s+do\s+editor|onde\s+abr[io]\w*\s+o\s+nuwell)\b'
)
_PERGUNTA_ARQUIVOS_PASTA = re.compile(
    r'\b(quais\s+arquivos\s+(?:existem|tem|ha)\s+(?:nesta|nessa|na)\s+pasta|'
    r'liste\s+os\s+arquivos\s+da\s+pasta|o\s+que\s+tem\s+nesta\s+pasta)\b'
)
_PERGUNTA_ANEXO = re.compile(
    r'\b(qual\s+(?:material\s+|arquivo\s+)?esta\s+anexado|tem\s+(?:algum\s+)?anexo|'
    r'o\s+que\s+esta\s+anexado|qual\s+(?:e\s+)?o\s+anexo)\b'
)
_PERGUNTA_PROJETOS = re.compile(
    r'\b(quais\s+(?:aulas|projetos|decks)\s+(?:ja\s+)?(?:existem|estao)\s+salv[ao]s?|'
    r'liste\s+(?:as\s+aulas|os\s+projetos)\s+salv[ao]s?)\b'
)
_PERGUNTA_MODELO_ENV = re.compile(
    r'\b(qual\s+(?:e\s+)?o?\s*(?:modelo|provedor)|estou\s+usando\s+qual\s+modelo|'
    r'que\s+modelo\s+(?:esta\s+ativo|estou\s+usando)|'
    r'qual\s+(?:a\s+)?url\s+do\s+ollama|onde\s+esta\s+o\s+ollama)\b'
)
_PERGUNTA_CONFIG = re.compile(
    r'\b(qual\s+(?:e\s+)?a\s+temperatura|qual\s+(?:e\s+)?o\s+(?:tamanho\s+de\s+|limite\s+de\s+)?contexto|'
    r'modo\s+de\s+pensamento\s+esta|pensamento\s+esta\s+(?:ligado|ativado|desligado)|'
    r'quais\s+(?:sao\s+)?as\s+configuracoes\s+(?:atuais|da\s+sessao|do\s+terminal)|'
    r'estou\s+editando\s+(?:um\s+slide|todos)|modo\s+todos)\b'
)
_PERGUNTA_TOKENS = re.compile(
    r'\b(quantos\s+tokens|quanto\s+tempo\s+(?:gastou|levou|demorou)|'
    r'custo\s+de\s+tokens|consumo\s+de\s+tokens)\b'
)
_PERGUNTA_DECISOES = re.compile(
    r'\b(quais\s+(?:decisoes|preferencias)\s+(?:voce|vc)?\s*(?:guardou|salvou|registrou|tem)|'
    r'o\s+que\s+(?:voce|vc)\s+(?:lembra|guardou)\s+desta\s+sessao)\b'
)
_PERGUNTA_HISTORICO = re.compile(
    r'\b(onde\s+(?:fica|esta)\s+(?:salvo\s+)?o\s+historico|'
    r'quantos\s+turnos\s+(?:tivemos|ja\s+foram|foram\s+feitos))\b'
)
_PERGUNTA_COMANDOS_CLI = re.compile(
    r'\b(quais\s+comandos\s+(?:existem|tem|posso\s+usar)(?:\s+no\s+terminal|\s+aqui)?|'
    r'como\s+usar\s+o\s+terminal|comandos\s+slash)\b'
)


def _formatar_tamanho(nbytes):
    if nbytes < 1024:
        return '%d B' % nbytes
    if nbytes < 1024 * 1024:
        return '%.1f KB' % (nbytes / 1024)
    return '%.2f MB' % (nbytes / (1024 * 1024))


class MemoriaSessao:
    """Base simbólica de fatos e evidências de uma sessão do harness."""

    def __init__(self, destino=None, provedor='', modelo=''):
        self.arquivo = None
        self.provedor = str(provedor or '')
        self.modelo = str(modelo or '')
        self.config = {
            'temperatura': None,
            'contexto': None,
            'max_voltas': None,
            'pensar': None,
            'modo_pdf': '',
            'modo_todos': False,
            'anexo_nome': '',
            'passos_desfazer': 0,
            'url_editor': 'http://127.0.0.1:5190',
            'url_ollama': '',
            'raiz_projetos': '',
            'arquivo_sessao': '',
            'modo_cli': False,
            'tem_alteracoes_nao_salvas': False,
            'ultimo_tokens': 0,
            'ultima_duracao': 0.0,
            'total_tokens': 0,
        }
        self.decisoes = []   # [{'chave': str, 'valor': str, 'turno': int, 'origem': str}]
        self.regras = []     # [{'texto': str, 'origem': str, 'turno': int}]
        self.checkpoints = {}  # {nome: {'nome', 'ndjson', 'slides', 'criado_em'}}
        self.episodios = []  # [{'turno', 'pedido', 'estado', 'mudou', 'ferramentas', 'erros', 'slides_depois', 'verificacao'}]
        self.falhas = []     # [{'origem': str, 'mensagem': str, 'turno': int}]
        self.plano = None    # {'titulo', 'objetivo', 'etapas': [...]}
        self._turno = 0
        if destino is not None:
            self.definir_arquivo(destino)

    def definir_arquivo(self, destino, salvo=None):
        caminho = Path(destino).resolve()
        anterior = caminho.with_name(caminho.stem + '.anterior' + caminho.suffix)
        existe = caminho.exists() if salvo is None else bool(salvo)
        self.arquivo = {
            'caminho': str(caminho),
            'pasta': str(caminho.parent),
            'backup': str(anterior) if anterior.exists() else '',
            'existe': existe,
        }
        if salvo is True:
            self.config['tem_alteracoes_nao_salvas'] = False

    def atualizar_ambiente(self, provedor=None, modelo=None, **extras):
        if provedor is not None:
            self.provedor = str(provedor)
        if modelo is not None:
            self.modelo = str(modelo)
        for chave, valor in extras.items():
            if chave in self.config and valor is not None:
                self.config[chave] = valor

    def registrar_telemetria(self, tokens=0, duracao=0.0):
        tokens = int(tokens or 0)
        duracao = float(duracao or 0.0)
        self.config['ultimo_tokens'] = tokens
        self.config['ultima_duracao'] = round(duracao, 2)
        self.config['total_tokens'] = int(self.config.get('total_tokens') or 0) + tokens

    def registrar_decisao(self, chave, valor, origem='sessao'):
        chave = str(chave).strip()
        valor = str(valor).strip()
        if not chave or not valor:
            return
        self.decisoes = [d for d in self.decisoes if d['chave'] != chave]
        self.decisoes.append({
            'chave': chave,
            'valor': valor,
            'turno': self._turno,
            'origem': str(origem),
        })
        del self.decisoes[:-MAX_DECISOES]

    def registrar_falha(self, origem, mensagem):
        texto = str(mensagem or '').strip()[:200]
        if not texto:
            return
        item = {'origem': str(origem or 'agente'), 'mensagem': texto, 'turno': self._turno}
        self.falhas = [f for f in self.falhas if (f['origem'], f['mensagem']) != (item['origem'], item['mensagem'])]
        self.falhas.append(item)
        del self.falhas[:-MAX_FALHAS]

    def adicionar_regra(self, texto, origem='professor'):
        limpo = re.sub(r'\s+', ' ', str(texto or '').strip().rstrip('.'))
        if not limpo:
            return None
        chave = _simples(limpo)
        self.regras = [r for r in self.regras if _simples(r['texto']) != chave]
        item = {'texto': limpo[:240], 'origem': str(origem), 'turno': self._turno}
        self.regras.append(item)
        del self.regras[:-MAX_REGRAS]
        return item['texto']

    def remover_regra(self, alvo):
        texto = str(alvo or '').strip()
        if not texto:
            return None
        if texto.isdigit():
            idx = int(texto)
            if 1 <= idx <= len(self.regras):
                return self.regras.pop(idx - 1)['texto']
            return None
        buscado = _simples(texto)
        for i, r in enumerate(self.regras):
            if buscado in _simples(r['texto']):
                return self.regras.pop(i)['texto']
        return None

    def aplicar_comando_regra(self, pedido):
        """Interpreta comandos naturais para adicionar/remover regras persistentes da aula."""
        bruto = str(pedido or '').strip()
        if not bruto:
            return None
        f = _simples(bruto)
        m_rem = _REMOVER_REGRA.match(f)
        if m_rem:
            alvo = m_rem.group(1).strip()
            removida = self.remover_regra(alvo)
            if removida:
                return 'Regra removida: "%s".' % removida
            return 'Não encontrei a regra "%s". Use "quais regras estão ativas?" para listar.' % alvo
        m_add = _ADICIONAR_REGRA.match(bruto)
        if m_add:
            salva = self.adicionar_regra(m_add.group(1))
            if salva:
                return 'Regra guardada para toda a aula (%d ativa(s)): "%s".' % (len(self.regras), salva)
        if _REGRA_SEMPRE_NUNCA.match(f):
            salva = self.adicionar_regra(bruto)
            if salva:
                return 'Regra guardada para toda a aula (%d ativa(s)): "%s".' % (len(self.regras), salva)
        return None

    def salvar_checkpoint(self, nome, ndjson, slides_count=0):
        rotulo = re.sub(r'\s+', '-', str(nome or '').strip())[:48]
        if not rotulo:
            raise ValueError('Informe um nome para o checkpoint.')
        item = {
            'nome': rotulo,
            'ndjson': str(ndjson),
            'slides': int(slides_count),
            'criado_em': datetime.datetime.now().strftime('%Y-%m-%d %H:%M:%S'),
        }
        self.checkpoints[rotulo] = item
        while len(self.checkpoints) > MAX_CHECKPOINTS:
            antigo = next(iter(self.checkpoints))
            del self.checkpoints[antigo]
        return item

    def obter_checkpoint(self, nome):
        alvo = re.sub(r'\s+', '-', str(nome or '').strip())
        if alvo in self.checkpoints:
            return self.checkpoints[alvo]
        baixo = alvo.lower()
        for k, v in self.checkpoints.items():
            if k.lower() == baixo:
                return v
        return None

    def listar_checkpoints(self):
        if not self.checkpoints:
            return 'Nenhum checkpoint salvo nesta sessão. Use "/checkpoint <nome>" para criar um.'
        linhas = ['Checkpoints salvos nesta sessão (%d):' % len(self.checkpoints)]
        for item in self.checkpoints.values():
            linhas.append('- %s (%d slide(s), criado em %s)' % (item['nome'], item['slides'], item['criado_em']))
        return '\n'.join(linhas)

    def definir_plano(self, objetivo, etapas, titulo=''):
        self.plano = {
            'titulo': str(titulo or '').strip(),
            'objetivo': str(objetivo or '').strip(),
            'etapas': [
                {
                    'indice': i,
                    'titulo': str(e.get('titulo') or e.get('categoria') or ('Slide %d' % i)),
                    'categoria': str(e.get('categoria') or ''),
                    'objetivo': str(e.get('objetivo') or ''),
                    'blocos': list(e.get('blocos') or ['titulo', 'texto']),
                    'criterio': str(e.get('criterio') or 'Slide completo, claro e sem blocos vazios.'),
                    'estado': str(e.get('estado') or 'pendente'),
                    'erro': str(e.get('erro') or ''),
                }
                for i, e in enumerate(etapas, 1)
            ],
        }

    def atualizar_etapa_plano(self, indice, estado, erro=''):
        if not self.plano:
            return
        for etapa in self.plano['etapas']:
            if etapa['indice'] == indice:
                etapa['estado'] = str(estado)
                etapa['erro'] = str(erro or '')
                break

    def registrar_episodio(self, pedido, estado, mudou, ferramentas=(), erros=(),
                           slides_depois=0, diagnostico=None):
        self._turno += 1
        if mudou:
            self.config['tem_alteracoes_nao_salvas'] = True
        erros_limpos = [str(e).strip()[:200] for e in erros if str(e).strip()]
        for erro in erros_limpos:
            self.registrar_falha('execucao', erro)
        resumo_verif = ''
        if isinstance(diagnostico, dict):
            resumo_verif = str(diagnostico.get('resumo') or '')
            for item in (diagnostico.get('erros') or [])[:4]:
                self.registrar_falha(item.get('regra') or 'verificacao', item.get('mensagem') or '')
        self.episodios.append({
            'turno': self._turno,
            'pedido': str(pedido or '').strip()[:240],
            'estado': str(estado or ''),
            'mudou': bool(mudou),
            'ferramentas': [str(f) for f in ferramentas][:12],
            'erros': erros_limpos[:6],
            'slides_depois': int(slides_depois),
            'verificacao': resumo_verif,
        })
        del self.episodios[:-MAX_EPISODIOS]

    def limpar(self):
        self.decisoes.clear()
        self.regras.clear()
        self.checkpoints.clear()
        self.episodios.clear()
        self.falhas.clear()
        self.plano = None
        self._turno = 0
        self.config['ultimo_tokens'] = 0
        self.config['ultima_duracao'] = 0.0
        self.config['total_tokens'] = 0

    def _info_arquivo_atual(self):
        if not self.arquivo:
            return None
        caminho = Path(self.arquivo['caminho'])
        anterior = caminho.with_name(caminho.stem + '.anterior' + caminho.suffix)
        existe = caminho.exists()
        self.arquivo['existe'] = existe
        self.arquivo['backup'] = str(anterior) if anterior.exists() else ''
        if existe:
            try:
                st = caminho.stat()
                self.arquivo['tamanho'] = st.st_size
                self.arquivo['modificado'] = datetime.datetime.fromtimestamp(st.st_mtime).strftime('%Y-%m-%d %H:%M:%S')
            except OSError:
                pass
        return self.arquivo

    def responder_arquivo(self):
        info = self._info_arquivo_atual()
        if not info:
            return ('Esta sessão está só na memória do servidor e ainda não foi salva em um arquivo local. '
                    'Use "Salvar" no editor (ou /salvar no terminal) para gravar em disco.')
        if info['existe']:
            detalhe = ''
            if info.get('tamanho') is not None:
                detalhe = ' (%s' % _formatar_tamanho(info['tamanho'])
                if info.get('modificado'):
                    detalhe += ', salvo em %s' % info['modificado']
                detalhe += ')'
            linhas = [
                'Arquivo da aula: %s%s' % (info['caminho'], detalhe),
                'Pasta: %s' % info['pasta'],
            ]
            if info['backup']:
                linhas.append('Cópia anterior: %s' % info['backup'])
            if self.config.get('tem_alteracoes_nao_salvas'):
                linhas.append('Atenção: há alterações recentes em memória ainda não gravadas.')
            return '\n'.join(linhas)
        return '\n'.join([
            'O arquivo ainda não foi gravado em disco.',
            'Quando houver slides, será salvo em: %s' % info['caminho'],
            'Pasta: %s' % info['pasta'],
        ])

    def _listar_projetos_salvos(self):
        achados = []
        raiz = self.config.get('raiz_projetos')
        if raiz:
            pasta_proj = Path(raiz) / 'projetos'
            if pasta_proj.is_dir():
                for deck in sorted(pasta_proj.glob('*/deck.ndjson')):
                    achados.append('%s (%s)' % (deck.parent.name, deck.resolve()))
        base_local = Path(self.arquivo['pasta']) if self.arquivo else Path.cwd()
        if base_local.is_dir():
            for arq in sorted(base_local.glob('*.ndjson')):
                if arq.name.endswith('.anterior.ndjson'):
                    continue
                item = '%s (%s)' % (arq.name, arq.resolve())
                if item not in achados:
                    achados.append(item)
        if not achados:
            return 'Não encontrei nenhuma aula .ndjson salva nesta pasta nem em projetos/.'
        linhas = ['Aulas salvas encontradas (%d):' % len(achados)]
        for item in achados[:20]:
            linhas.append('- ' + item)
        if len(achados) > 20:
            linhas.append('- … (+%d outra(s))' % (len(achados) - 20))
        return '\n'.join(linhas)

    def responder(self, pedido, projeto=None):
        """Responde consultas simbólicas sobre a sessão, ambiente e arquivos sem acionar o modelo."""
        f = _simples(pedido).strip()
        if not f:
            return None

        # 1. Verificação estrutural explícita da aula
        if projeto is not None and _PERGUNTA_VERIFICACAO.match(f):
            diag = verificador.verificar(projeto)
            return verificador.formatar_relatorio(diag)

        # 1b. Histórico da conversa e contagem de turnos (antes da busca genérica por "onde ... salvo")
        if _PERGUNTA_HISTORICO.search(f):
            arq_sess = self.config.get('arquivo_sessao') or ''
            linhas = ['Turnos registrados nesta sessão: %d.' % len(self.episodios)]
            if arq_sess:
                linhas.append('Histórico e memória salvos em: %s' % arq_sess)
            return '\n'.join(linhas)

        # 2. Localização do arquivo salvo / pasta / backup
        if not _PEDE_CONTEUDO_SLIDE.search(f) and (
            _ONDE_AULA.match(f) or (_PERGUNTA_LOCAL.search(f) and _ALVO_ARQUIVO.search(f))
        ):
            return self.responder_arquivo()

        # 3. Estado de salvamento / tamanho / alterações pendentes
        if not _PEDE_CONTEUDO_SLIDE.search(f) and _PERGUNTA_STATUS_ARQ.search(f):
            info = self._info_arquivo_atual()
            if not info:
                return 'Esta sessão ainda não está vinculada a um arquivo em disco.'
            if not info['existe']:
                return 'O arquivo %s ainda não foi gravado em disco.' % info['caminho']
            tam = _formatar_tamanho(info['tamanho']) if info.get('tamanho') is not None else 'tamanho desconhecido'
            mod = info.get('modificado') or 'horário desconhecido'
            pend = 'Há alterações em memória não salvas.' if self.config.get('tem_alteracoes_nao_salvas') else 'Todas as alterações estão salvas em disco.'
            return 'Arquivo %s: %s, última gravação em %s. %s' % (info['caminho'], tam, mod, pend)

        # 4. Passos de desfazer e backup
        if not _PEDE_CONTEUDO_SLIDE.search(f) and _PERGUNTA_DESFAZER.search(f):
            passos = int(self.config.get('passos_desfazer') or 0)
            info = self._info_arquivo_atual()
            partes = ['Há %d passo(s) disponíveis para desfazer.' % passos]
            if info and info.get('backup'):
                partes.append('Cópia anterior em disco: %s.' % info['backup'])
            else:
                partes.append('Não há arquivo .anterior de backup em disco no momento.')
            return ' '.join(partes)

        # 5. Como abrir no editor do Nuwell
        if _PERGUNTA_ABRIR.search(f):
            url = self.config.get('url_editor') or 'http://127.0.0.1:5190'
            info = self._info_arquivo_atual()
            dica = ' Digite "/abrir" para abrir direto no navegador.' if self.config.get('modo_cli') else ''
            arq = (' e abra/importe %s' % info['caminho']) if info else ''
            return 'Para ver a aula no editor do Nuwell, acesse %s%s.%s' % (url, arq, dica)

        # 6. Listar arquivos da pasta atual
        if _PERGUNTA_ARQUIVOS_PASTA.search(f):
            pasta = Path(self.arquivo['pasta']) if self.arquivo else Path.cwd()
            try:
                itens = recursos.listar_arquivos_locais('.', raiz=pasta)
            except ValueError as erro:
                return str(erro)
            if not itens:
                return 'Nenhum arquivo encontrado em %s.' % pasta
            nomes = [i['nome'] + ('/' if i['dir'] else '') for i in itens[:25]]
            return 'Arquivos em %s:\n- %s' % (pasta, '\n- '.join(nomes))

        # 7. Material anexado
        if _PERGUNTA_ANEXO.search(f):
            anexo = self.config.get('anexo_nome') or ''
            if anexo:
                return 'Material anexado para o próximo pedido: %s.' % anexo
            return 'Nenhum material de apoio está anexado no momento. Use "/anexar <arquivo>" para anexar.'

        # 8. Projetos / aulas já salvos
        if _PERGUNTA_PROJETOS.search(f):
            return self._listar_projetos_salvos()

        # 9. Modelo, provedor e Ollama
        if not _PEDE_CONTEUDO_SLIDE.search(f) and _PERGUNTA_MODELO_ENV.search(f):
            linhas = [
                'Provedor ativo: %s' % (self.provedor or 'não informado'),
                'Modelo ativo: %s' % (self.modelo or 'não informado'),
            ]
            if self.config.get('url_ollama'):
                linhas.append('Endereço do Ollama: %s' % self.config['url_ollama'])
            return '\n'.join(linhas)

        # 10. Configurações atuais da sessão (temperatura, contexto, pensamento, escopo)
        if not _PEDE_CONTEUDO_SLIDE.search(f) and _PERGUNTA_CONFIG.search(f):
            c = self.config
            pensar = 'ligado' if c['pensar'] is True else ('desligado' if c['pensar'] is False else 'padrão')
            escopo = 'todos os slides' if c.get('modo_todos') else 'apenas o slide atual'
            linhas = [
                'Configurações atuais da sessão:',
                '- Provedor / modelo: %s · %s' % (self.provedor or '-', self.modelo or '-'),
                '- Escopo de edição: %s' % escopo,
            ]
            if c.get('temperatura') is not None:
                linhas.append('- Temperatura: %.2f' % float(c['temperatura']))
            if c.get('contexto') is not None:
                linhas.append('- Contexto: %d tokens' % int(c['contexto']))
            if c.get('max_voltas') is not None:
                linhas.append('- Limite de voltas: %d' % int(c['max_voltas']))
            linhas.append('- Modo de pensamento: %s' % pensar)
            if c.get('modo_pdf'):
                linhas.append('- Modo PDF: %s' % c['modo_pdf'])
            return '\n'.join(linhas)

        # 11. Telemetria (tokens e duração)
        if not _PEDE_CONTEUDO_SLIDE.search(f) and _PERGUNTA_TOKENS.search(f):
            ult_tok = int(self.config.get('ultimo_tokens') or 0)
            tot_tok = int(self.config.get('total_tokens') or 0)
            dur = float(self.config.get('ultima_duracao') or 0.0)
            if not tot_tok and not dur:
                return 'Nenhuma execução com modelo foi contabilizada nesta sessão ainda.'
            return 'Última execução: %.1fs e %d token(s). Acumulado na sessão: %d token(s).' % (dur, ult_tok, tot_tok)

        # 12. Decisões guardadas
        if _PERGUNTA_DECISOES.search(f):
            if not self.decisoes:
                return 'Nenhuma decisão ou preferência foi registrada nesta sessão ainda.'
            linhas = ['Decisões guardadas nesta sessão:']
            for d in self.decisoes:
                linhas.append('- %s = %s (origem: %s, turno %d)' % (d['chave'], d['valor'], d['origem'], d['turno']))
            return '\n'.join(linhas)

        # 12b. Regras persistentes da aula
        if _PERGUNTA_REGRAS.search(f):
            if not self.regras:
                return ('Nenhuma regra persistente ativa nesta sessão. '
                        'Diga "lembre que..." ou use "/regra <texto>" para definir uma.')
            linhas = ['Regras ativas para esta aula (%d):' % len(self.regras)]
            for i, r in enumerate(self.regras, 1):
                linhas.append('  %d. %s' % (i, r['texto']))
            return '\n'.join(linhas)

        # 12c. Checkpoints nomeados
        if _PERGUNTA_CHECKPOINTS.search(f):
            return self.listar_checkpoints()

        # 14. Comandos do terminal (quando no modo CLI)
        if self.config.get('modo_cli') and _PERGUNTA_COMANDOS_CLI.search(f):
            return (
                'Comandos principais do terminal:\n'
                '- /plano <tema|continuar>: planeja e monta um slide por vez (ou retoma etapas pendentes).\n'
                '- /testar <pedido>, /aplicar, /descartar: simula edição em rascunho isolado antes de salvar.\n'
                '- /checkpoint [nome] e /voltar <nome>: salva e restaura pontos nomeados da aula.\n'
                '- /regra [texto|remover X]: define regras persistentes para toda a aula.\n'
                '- /verificar e /memoria: audita erros estruturais e mostra fatos da sessão.\n'
                '- /modelo [nº|nome|baratos], /anexar <arq>, /web <busca>, /ler <url>, /pdf <arq>.\n'
                '- /diff, /desfazer, /salvar [arq], /exportar md|ndjson, /abrir, /ajuda.'
            )

        # 15. O que mudou recentemente
        if _PERGUNTA_MUDANCAS.match(f):
            alterados = [e for e in self.episodios if e['mudou']]
            if not alterados:
                return 'Nenhuma alteração foi aplicada nos slides nesta sessão ainda.'
            ultimos = alterados[-3:]
            linhas = ['Últimas alterações registradas nesta sessão:']
            for ep in ultimos:
                ferr = ', '.join(ep['ferramentas']) if ep['ferramentas'] else 'edição direta'
                linhas.append('- Turno %d ("%s"): %s (%d slide(s)).' % (
                    ep['turno'], ep['pedido'][:80], ferr, ep['slides_depois']))
            return '\n'.join(linhas)

        # 16. Últimos erros registrados
        if _PERGUNTA_ERROS.match(f):
            if not self.falhas:
                return 'Não há erros registrados nesta sessão.'
            linhas = ['Últimos erros registrados nesta sessão:']
            for fl in self.falhas[-5:]:
                linhas.append('- [%s] %s' % (fl['origem'], fl['mensagem']))
            return '\n'.join(linhas)

        # 17. Estado do plano ativo (geral ou o que falta/falhou)
        if _PERGUNTA_PLANO.match(f):
            if not self.plano:
                return 'Não há nenhum plano multi-slide ativo nesta sessão. Use "/plano <tema>" para criar um.'
            etapas = self.plano['etapas']
            if re.search(r'\b(falta|faltam|falharam|pendentes)\b', f):
                restantes = [e for e in etapas if e['estado'] != 'concluido']
                if not restantes:
                    return 'Todas as %d etapa(s) do plano "%s" já foram concluídas.' % (len(etapas), self.plano['objetivo'])
                linhas = ['Etapas pendentes ou com falha no plano "%s" (%d de %d):' % (
                    self.plano['objetivo'], len(restantes), len(etapas))]
                for et in restantes:
                    extra = (' — ' + et['erro']) if et['erro'] else ''
                    linhas.append('  %d. [%s] %s%s' % (et['indice'], et['estado'], et['titulo'], extra))
                if self.config.get('modo_cli'):
                    linhas.append('Use "/plano continuar" para executar apenas essas etapas.')
                return '\n'.join(linhas)
            linhas = ['Plano atual: %s' % self.plano['objetivo']]
            for et in etapas:
                extra = (' — ' + et['erro']) if et['erro'] else ''
                linhas.append('  %d. [%s] %s%s' % (et['indice'], et['estado'], et['titulo'], extra))
            return '\n'.join(linhas)

        return None

    def resumo_para_prompt(self, projeto=None, maximo=1100):
        """Projeção compacta de fatos verificados para o sistema/compactação do agente."""
        linhas = []
        info = self._info_arquivo_atual()
        if info:
            situacao = 'salvo' if info['existe'] else 'ainda não gravado'
            linhas.append('Arquivo da aula no disco: %s (%s).' % (info['caminho'], situacao))
        if self.regras:
            linhas.append('Regras persistentes do professor (siga sempre): ' + '; '.join(r['texto'] for r in self.regras[-8:]) + '.')
        if self.decisoes:
            pares = ', '.join('%s=%s' % (d['chave'], d['valor']) for d in self.decisoes[-6:])
            linhas.append('Decisões da sessão: %s.' % pares)
        if self.plano:
            feitas = sum(1 for e in self.plano['etapas'] if e['estado'] == 'concluido')
            linhas.append('Plano ativo ("%s"): %d/%d etapa(s) concluída(s).' % (
                self.plano['objetivo'][:80], feitas, len(self.plano['etapas'])))
        if self.falhas:
            recentes = '; '.join('%s: %s' % (f['origem'], f['mensagem'][:90]) for f in self.falhas[-3:])
            linhas.append('Erros recentes a evitar: %s.' % recentes)
            dicas = []
            for fl in self.falhas:
                dica = _DICAS_CORRETIVAS.get(fl.get('origem'))
                if dica and dica not in dicas:
                    dicas.append(dica)
            if dicas:
                linhas.append('Prevenção de erros recorrentes: ' + ' '.join(dicas[-3:]))
        if projeto is not None and hasattr(projeto, 'dados_para_consulta'):
            diag = verificador.verificar(projeto)
            if diag['erros']:
                linhas.append('Defeitos pendentes na aula: %s.' % '; '.join(
                    e['mensagem'][:90] for e in diag['erros'][:3]))
        texto = '\n'.join(linhas)
        return texto if len(texto) <= maximo else texto[:maximo] + ' […cortado]'

    def formatar_estado(self, projeto=None):
        """Relatório legível completo para `/memoria` no terminal."""
        linhas = ['Memória simbólica da sessão:']
        info = self._info_arquivo_atual()
        if info:
            linhas.append('  Arquivo:   %s (%s)' % (info['caminho'], 'salvo' if info['existe'] else 'ainda não salvo'))
            if info['backup']:
                linhas.append('  Anterior:  %s' % info['backup'])
        else:
            linhas.append('  Arquivo:   (somente em memória)')
        if self.provedor or self.modelo:
            linhas.append('  Ambiente:  %s · %s' % (self.provedor or '-', self.modelo or '-'))
        linhas.append('  Turnos:    %d registrado(s)' % len(self.episodios))
        if self.config.get('total_tokens'):
            linhas.append('  Tokens:    %d acumulado(s) (último: %d em %.1fs)' % (
                self.config['total_tokens'], self.config['ultimo_tokens'], self.config['ultima_duracao']))
        if self.regras:
            linhas.append('  Regras:    %d ativa(s)' % len(self.regras))
            for i, r in enumerate(self.regras[-5:], 1):
                linhas.append('    %d. %s' % (i, r['texto']))
        if self.decisoes:
            linhas.append('  Decisões:  ' + ', '.join('%s=%s' % (d['chave'], d['valor']) for d in self.decisoes[-8:]))
        if self.checkpoints:
            linhas.append('  Checkpoints: ' + ', '.join(self.checkpoints.keys()))
        if self.plano:
            feitas = sum(1 for e in self.plano['etapas'] if e['estado'] == 'concluido')
            linhas.append('  Plano:     %s (%d/%d)' % (self.plano['objetivo'], feitas, len(self.plano['etapas'])))
        if self.falhas:
            linhas.append('  Falhas recentes:')
            for fl in self.falhas[-5:]:
                linhas.append('    - [%s] %s' % (fl['origem'], fl['mensagem']))
        if projeto is not None:
            diag = verificador.verificar(projeto)
            linhas.append('  Qualidade: %s' % diag['resumo'])
        return '\n'.join(linhas)

    def para_dict(self):
        return {
            'arquivo': self.arquivo,
            'provedor': self.provedor,
            'modelo': self.modelo,
            'config': dict(self.config),
            'turno': self._turno,
            'decisoes': list(self.decisoes),
            'regras': list(self.regras),
            'checkpoints': dict(self.checkpoints),
            'episodios': list(self.episodios),
            'falhas': list(self.falhas),
            'plano': self.plano,
        }

    @classmethod
    def de_dict(cls, dados, destino=None):
        mem = cls(destino=destino)
        if not isinstance(dados, dict):
            return mem
        mem.provedor = str(dados.get('provedor') or '')
        mem.modelo = str(dados.get('modelo') or '')
        if isinstance(dados.get('config'), dict):
            for k, v in dados['config'].items():
                if k in mem.config:
                    mem.config[k] = v
        mem._turno = int(dados.get('turno') or 0)
        if isinstance(dados.get('decisoes'), list):
            mem.decisoes = [
                d for d in dados['decisoes']
                if isinstance(d, dict) and 'chave' in d and 'valor' in d
            ][-MAX_DECISOES:]
        if isinstance(dados.get('regras'), list):
            mem.regras = [
                r for r in dados['regras']
                if isinstance(r, dict) and 'texto' in r
            ][-MAX_REGRAS:]
        if isinstance(dados.get('checkpoints'), dict):
            for k, v in list(dados['checkpoints'].items())[-MAX_CHECKPOINTS:]:
                if isinstance(v, dict) and 'ndjson' in v:
                    mem.checkpoints[str(k)] = dict(v)
        if isinstance(dados.get('episodios'), list):
            mem.episodios = [
                e for e in dados['episodios']
                if isinstance(e, dict) and 'pedido' in e
            ][-MAX_EPISODIOS:]
        if isinstance(dados.get('falhas'), list):
            mem.falhas = [
                f for f in dados['falhas']
                if isinstance(f, dict) and 'mensagem' in f
            ][-MAX_FALHAS:]
        if isinstance(dados.get('plano'), dict) and isinstance(dados['plano'].get('etapas'), list):
            mem.plano = dados['plano']
        if destino is None and isinstance(dados.get('arquivo'), dict) and dados['arquivo'].get('caminho'):
            mem.arquivo = dict(dados['arquivo'])
        return mem
