"""OpenRouter e DeepSeek (API no formato da OpenAI), com a mesma interface do cliente do Ollama.

O resto do harness continua falando "Ollama": aqui se traduz o pedido e a resposta.
A chave nunca aparece em mensagem de erro nem em evento.
"""
import http.client
import json
import os
import socket
from urllib.parse import urlsplit

from .ollama import ErroOllama, _derrubar

PROVEDORES = {
    'openrouter': {'nome': 'OpenRouter', 'url': 'https://openrouter.ai/api/v1', 'variavel': 'NUWELL_OPENROUTER_URL'},
    'deepseek': {'nome': 'DeepSeek', 'url': 'https://api.deepseek.com', 'variavel': 'NUWELL_DEEPSEEK_URL'},
}
MAX_RESPOSTA = 16 * 1024 * 1024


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
        self._chave = chave or ''
        self.espera, self.espera_curta = espera, espera_curta
        self._lista = None

    def _pedir(self, caminho, corpo=None, cancelamento=None):
        if not self._chave:
            raise ErroOllama('Falta a sua chave de API do %s. Informe-a nas opções do assistente.' % self.nome)
        partes = urlsplit(self.url)
        classe = http.client.HTTPSConnection if partes.scheme == 'https' else http.client.HTTPConnection
        conexao = classe(partes.hostname, partes.port, timeout=self.espera if corpo else self.espera_curta)
        sock = None
        try:
            conexao.connect()
            sock = conexao.sock
            if cancelamento:
                cancelamento.vigiar(sock)
            conexao.request('POST' if corpo else 'GET', partes.path + caminho,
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
        return ErroOllama('O %s devolveu o erro %d. %s' % (self.nome, status, texto.replace(self._chave, '***')[:200]))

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
                        item = {'nome': str(m['id']), 'tamanho': 0, 'ferramentas': True, 'pensa': False,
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
        return ['completion', 'tools'] + (['vision'] if ve else [])

    def chat(self, corpo, cancelamento):
        """Um pedaço só, no formato do Ollama."""
        cancelamento.conferir()
        resposta = self._pedir('/chat/completions', self._traduzir(corpo), cancelamento)
        try:
            escolha = resposta['choices'][0]
            mensagem = escolha['message']
            chamadas = [{'function': {'name': c['function']['name'],
                                      'arguments': c['function'].get('arguments') or '{}'}}
                        for c in mensagem.get('tool_calls') or []]
            texto = mensagem.get('content') or ''
            cortado = escolha.get('finish_reason') == 'length'
            uso = resposta.get('usage')
        except (AttributeError, KeyError, IndexError, TypeError):
            raise self._formato_inesperado()
        if 'format' in corpo:  # alguns modelos cercam o JSON com ```
            texto = texto.strip().removeprefix('```json').removeprefix('```').removesuffix('```').strip()
        yield {'message': {'content': texto, 'tool_calls': chamadas}, 'done': True,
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
        formato = corpo.get('format')
        if formato:
            if self.provedor == 'openrouter':
                saida['response_format'] = {'type': 'json_schema',
                                            'json_schema': {'name': 'resposta', 'schema': formato}}
            else:  # o DeepSeek garante JSON, não o esquema: ele vai escrito no prompt
                saida['response_format'] = {'type': 'json_object'}
                primeira = mensagens[0]
                primeira['content'] += '\n\nResponda em JSON neste esquema: ' + json.dumps(formato, ensure_ascii=False)
        return saida
