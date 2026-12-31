"""OpenRouter, DeepSeek e o servidor Strata local (API no formato da OpenAI).

O resto do harness continua falando "Ollama": aqui se traduz o pedido e a resposta.
A chave nunca aparece em mensagem de erro nem em evento. O Strata é local e usa a chave
padrão `strata-local`, salvo quando o servidor foi iniciado com outra.
"""
import http.client
import json
import os
import re
import socket
from urllib.parse import urlsplit

from .ollama import ErroOllama, ErroSemPensamento, _derrubar

PROVEDORES = {
    'openrouter': {'nome': 'OpenRouter', 'url': 'https://openrouter.ai/api/v1', 'variavel': 'NUWELL_OPENROUTER_URL'},
    'deepseek': {'nome': 'DeepSeek', 'url': 'https://api.deepseek.com', 'variavel': 'NUWELL_DEEPSEEK_URL'},
    'strata': {'nome': 'Strata', 'url': 'http://127.0.0.1:8080/v1', 'variavel': 'NUWELL_STRATA_URL'},
}
MAX_RESPOSTA = 16 * 1024 * 1024
CHAVE_STRATA = 'strata-local'
# Provedores que falam pelo servidor local do Strata: o formato do pedido é o do OpenRouter (json_schema),
# o pensamento vem em `reasoning_content` e o esforço é `reasoning_effort`.
_LOCAIS = frozenset({'strata'})
# Respostas de servidores OpenAI-compatible quando o modelo não aceita o modo de pensamento.
_SEM_PENSAMENTO = re.compile(
    r'(?:does\s+not|doesn\'t|do\s+not)\s+support\s+(?:thinking|reasoning)'
    r'|(?:thinking|reasoning)(?:\s+effort)?\s+(?:is\s+)?(?:not\s+supported|unsupported)'
    r'|unsupported\s+(?:thinking|reasoning)', re.I)


def _preco_por_milhao(valor):
    try:
        numero = float(valor)
        return round(numero * 1_000_000, 4) if numero >= 0 else None
    except (TypeError, ValueError):
        return None


class ClienteExterno:
    formato_fixo = True

    def __init__(self, provedor, chave, espera=300.0, espera_curta=20.0):
        self.provedor = provedor
        self.nome = PROVEDORES[provedor]['nome']
        self.url = (os.environ.get(PROVEDORES[provedor]['variavel']) or PROVEDORES[provedor]['url']).rstrip('/')
        chave = chave or ''
        if provedor in _LOCAIS:
            chave = chave or os.environ.get('NUWELL_STRATA_KEY') or CHAVE_STRATA
        self._chave = chave
        self.espera, self.espera_curta = espera, espera_curta
        self._lista = None
        self._sem_pensamento = set()

    def _pedir(self, caminho, corpo=None, cancelamento=None, raiz=False):
        if not self._chave:
            raise ErroOllama('Falta a sua chave de API do %s. Informe-a nas opções do assistente.' % self.nome)
        partes = urlsplit(self.url)
        base = re.sub(r'/v1/?$', '', partes.path) if raiz else partes.path
        classe = http.client.HTTPSConnection if partes.scheme == 'https' else http.client.HTTPConnection
        conexao = classe(partes.hostname, partes.port, timeout=self.espera if corpo else self.espera_curta)
        sock = None
        try:
            conexao.connect()
            sock = conexao.sock
            if cancelamento:
                cancelamento.vigiar(sock)
            conexao.request('POST' if corpo else 'GET', base + caminho,
                            json.dumps(corpo).encode() if corpo else None,
                            {'Authorization': 'Bearer ' + self._chave, 'Content-Type': 'application/json'})
            resposta = conexao.getresponse()
            dados = resposta.read(MAX_RESPOSTA)
            if cancelamento:
                cancelamento.conferir()
            if resposta.status != 200:
                raise self._erro(resposta.status, dados)
            return json.loads(dados)
        except (OSError, http.client.HTTPException, ValueError) as erro:
            if cancelamento:
                cancelamento.conferir()
            if isinstance(erro, socket.timeout):
                raise ErroOllama('O %s demorou demais para responder.' % self.nome)
            if self.provedor in _LOCAIS:
                raise ErroOllama('Não foi possível falar com o %s em %s. Verifique se o servidor está rodando.' % (self.nome, self.url))
            raise ErroOllama('Não foi possível falar com o %s. Verifique a internet e tente de novo.' % self.nome)
        finally:
            if cancelamento and sock is not None:
                cancelamento.soltar(sock)
                _derrubar(sock)
            conexao.close()

    def _erro(self, status, dados):
        frases = {401: 'O %s recusou a sua chave de API.', 402: 'A sua conta no %s está sem créditos.',
                  403: 'O %s não autorizou este pedido para a sua chave.',
                  429: 'O %s limitou os pedidos. Espere um pouco e tente de novo.'}
        if status in frases:
            return ErroOllama(frases[status] % self.nome)
        try:
            texto = str(json.loads(dados)['error']['message'])
        except (ValueError, KeyError, TypeError):
            texto = ''
        texto = texto.replace(self._chave, '***')
        if _SEM_PENSAMENTO.search(texto):
            return ErroSemPensamento('O %s não aceitou o modo de pensamento: %s' % (self.nome, texto[:200]))
        return ErroOllama('O %s devolveu o erro %d. %s' % (self.nome, status, texto[:200]))

    def liberar_gpu(self):
        """Pede ao Strata que descarregue o modelo do modelo desta conexão, sem parar o servidor."""
        if self.provedor != 'strata':
            return None
        return self._pedir('/unload?wait=1', {'controle': 'unload'}, raiz=True)

    def _formato_inesperado(self):
        return ErroOllama('O %s respondeu em um formato inesperado.' % self.nome)

    def versao(self):
        # /models do OpenRouter é público: quem confere a chave é /key.
        if self.provedor == 'openrouter':
            self._pedir('/key')
        else:
            self.modelos()
        return self.nome

    def modelos(self):
        if self._lista is None:
            saida = []
            try:
                for m in self._pedir('/models').get('data') or []:
                    suporta = m.get('supported_parameters')  # o DeepSeek não informa; os dele aceitam ferramentas
                    if suporta is None or 'tools' in suporta:
                        preco = m.get('pricing') or {}
                        entrada = _preco_por_milhao(preco.get('prompt'))
                        saida_p = _preco_por_milhao(preco.get('completion'))
                        item = {'nome': str(m['id']), 'tamanho': 0, 'ferramentas': True,
                                'pensa': self.provedor in _LOCAIS and str(m['id']) not in self._sem_pensamento,
                                've': 'image' in ((m.get('architecture') or {}).get('input_modalities') or [])}
                        if entrada is not None and saida_p is not None:
                            item['preco_entrada'] = entrada
                            item['preco_saida'] = saida_p
                        saida.append(item)
            except (AttributeError, KeyError, TypeError):
                raise self._formato_inesperado()
            self._lista = sorted(saida, key=lambda m: m['nome'])
        return self._lista

    def capacidades(self, modelo, chave=None):
        ve = any(m['nome'] == modelo and m.get('ve') for m in self.modelos())
        pensa = self.provedor in _LOCAIS and modelo not in self._sem_pensamento
        return ['completion', 'tools'] + (['thinking'] if pensa else []) + (['vision'] if ve else [])

    def _marcar_sem_pensamento(self, modelo):
        if not modelo:
            return
        self._sem_pensamento.add(modelo)
        for item in self._lista or []:
            if item.get('nome') == modelo:
                item['pensa'] = False

    def chat(self, corpo, cancelamento):
        """Um pedaço só, no formato do Ollama.

        Se o modelo recusar o modo de pensamento, a mesma chamada é repetida sem ele.
        """
        cancelamento.conferir()
        modelo = str(corpo.get('model') or '')
        pedido = self._traduzir(corpo)
        try:
            resposta = self._pedir('/chat/completions', pedido, cancelamento)
        except ErroSemPensamento:
            if (self.provedor not in _LOCAIS or modelo in self._sem_pensamento
                    or pedido.get('reasoning_effort') in (None, 'none')):
                raise
            self._marcar_sem_pensamento(modelo)
            resposta = self._pedir('/chat/completions', self._traduzir(corpo), cancelamento)
        try:
            escolha = resposta['choices'][0]
            mensagem = escolha['message']
            chamadas = [{'function': {'name': c['function']['name'],
                                      'arguments': c['function'].get('arguments') or '{}'}}
                        for c in mensagem.get('tool_calls') or []]
            texto = mensagem.get('content') or ''
            pensamento = mensagem.get('reasoning_content') or ''
            cortado = escolha.get('finish_reason') == 'length'
            uso = resposta.get('usage')
        except (AttributeError, KeyError, IndexError, TypeError):
            raise self._formato_inesperado()
        if 'format' in corpo:  # alguns modelos cercam o JSON com ```
            texto = texto.strip().removeprefix('```json').removeprefix('```').removesuffix('```').strip()
        saida = {'content': texto, 'tool_calls': chamadas}
        if pensamento:
            saida['thinking'] = pensamento
        yield {'message': saida, 'done': True,
               'done_reason': 'length' if cortado else 'stop', **({'uso': uso} if uso else {})}

    def _traduzir(self, corpo):
        mensagens, pendentes, n = [], [], 0
        for m in corpo['messages']:
            if m['role'] == 'assistant' and m.get('tool_calls'):
                chamadas = []
                for c in m['tool_calls']:
                    n += 1
                    pendentes.append('c%d' % n)
                    args = c['function'].get('arguments')
                    chamadas.append({'id': 'c%d' % n, 'type': 'function', 'function': {
                        'name': c['function']['name'],
                        'arguments': args if isinstance(args, str) else json.dumps(args, ensure_ascii=False)}})
                mensagens.append({'role': 'assistant', 'content': m.get('content') or '', 'tool_calls': chamadas})
            elif m['role'] == 'tool' and pendentes:
                mensagens.append({'role': 'tool', 'tool_call_id': pendentes.pop(0), 'content': m['content']})
            else:
                conteudo = m.get('content') or ''
                if m.get('images'):  # no Ollama vão à parte; aqui, dentro do conteúdo
                    conteudo = [{'type': 'text', 'text': conteudo}] + [
                        {'type': 'image_url', 'image_url': {'url': 'data:image/jpeg;base64,' + i}} for i in m['images']]
                mensagens.append({'role': 'user' if m['role'] == 'tool' else m['role'], 'content': conteudo})
        opcoes = corpo.get('options') or {}
        saida = {'model': corpo['model'], 'messages': mensagens, 'stream': False,
                 'temperature': opcoes.get('temperature', 0.5), 'max_tokens': opcoes.get('num_predict', 2048)}
        if corpo.get('tools'):
            saida['tools'] = corpo['tools']
        if corpo.get('esforco') and self.provedor == 'openrouter':
            saida['reasoning'] = {'effort': corpo['esforco']}
        if self.provedor in _LOCAIS:
            if str(corpo.get('model') or '') in self._sem_pensamento:
                saida['reasoning_effort'] = 'none'
            else:
                esforco = corpo.get('esforco')
                if esforco:
                    saida['reasoning_effort'] = esforco
                elif corpo.get('think') is not None:  # o Qwen4 aceita "none", "low", "high" e "xhigh"
                    saida['reasoning_effort'] = 'high' if corpo['think'] else 'none'
        formato = corpo.get('format')
        if formato:
            if self.provedor == 'openrouter' or self.provedor in _LOCAIS:
                saida['response_format'] = {'type': 'json_schema',
                                            'json_schema': {'name': 'resposta', 'schema': formato}}
            else:  # o DeepSeek garante JSON, não o esquema: ele vai escrito no prompt
                saida['response_format'] = {'type': 'json_object'}
                primeira = mensagens[0]
                primeira['content'] += '\n\nResponda em JSON neste esquema: ' + json.dumps(formato, ensure_ascii=False)
        return saida
