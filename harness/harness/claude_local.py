"""Claude Code instalado no computador, com o login da pessoa, na mesma interface dos outros clientes.

Cada pedido é um processo `claude -p` sem ferramentas, sem memória e sem acesso ao projeto.
"""
import json
import os
import re
import shutil
import subprocess
import tempfile
import time

from .ollama import ErroOllama

ESPERA = 600
MODELOS = ('haiku', 'sonnet', 'opus')


def rodar(comando, pasta, ambiente, entrada, cancelamento, nome):
    """(saída, erros) do programa; morre se a pessoa cancelar ou se passar do prazo."""
    with subprocess.Popen(comando, cwd=pasta, env=ambiente, stdin=subprocess.PIPE, stdout=subprocess.PIPE,
                          stderr=subprocess.PIPE, text=True) as processo:
        limite = time.monotonic() + ESPERA
        while True:
            try:
                return processo.communicate(entrada, timeout=.5)
            except subprocess.TimeoutExpired:
                entrada = None
                if cancelamento.cancelado or time.monotonic() > limite:
                    processo.kill()
                    cancelamento.conferir()
                    raise ErroOllama('O %s demorou demais para responder.' % nome)


class ClienteClaude:
    provedor = 'claude'
    nome = 'Claude Code'
    url = ''
    formato_fixo = True

    def versao(self):
        if not shutil.which('claude'):
            raise ErroOllama('O Claude Code não está instalado neste computador.')
        return self.nome

    def modelos(self):
        return [{'nome': n, 'tamanho': 0, 'ferramentas': False, 'pensa': True, 've': True} for n in MODELOS]

    def capacidades(self, modelo, chave=None):
        return ['completion', 'vision']

    def chat(self, corpo, cancelamento):
        cancelamento.conferir()
        self.versao()
        sistema, conteudo = '', []
        for m in corpo['messages']:
            if m['role'] == 'system':
                sistema += m['content']
                continue
            conteudo += [{'type': 'image', 'source': {'type': 'base64', 'media_type': _tipo(i), 'data': i}}
                         for i in m.get('images') or []]
            conteudo.append({'type': 'text', 'text': m.get('content') or ''})
        comando = ['claude', '-p', '--model', corpo['model'], '--tools', '', '--strict-mcp-config',
                   '--setting-sources', 'project', '--no-session-persistence', '--input-format', 'stream-json',
                   '--output-format', 'stream-json', '--verbose', '--effort', corpo.get('esforco') or 'low']
        if corpo.get('format'):
            comando += ['--json-schema', json.dumps(corpo['format'])]
        ambiente = {k: v for k, v in os.environ.items() if not re.match('CLAUDE|AI_AGENT', k)}
        ambiente['CLAUDE_CODE_MAX_OUTPUT_TOKENS'] = '64000'
        with tempfile.TemporaryDirectory(prefix='nuwell-claude-') as pasta:
            with open(os.path.join(pasta, 'sistema.txt'), 'w', encoding='utf-8') as f:
                f.write(sistema)
            comando += ['--system-prompt-file', f.name]
            entrada = json.dumps({'type': 'user', 'message': {'role': 'user', 'content': conteudo}}) + '\n'
            saida, falha = rodar(comando, pasta, ambiente, entrada, cancelamento, self.nome)
        cancelamento.conferir()
        fim = {}
        for linha in saida.splitlines():
            if linha.startswith('{'):
                r = json.loads(linha)
                fim = r if r.get('type') == 'result' else fim
        if not fim or fim.get('is_error'):
            raise ErroOllama('O Claude Code não respondeu: %s' % str(fim.get('result') or falha)[-300:])
        uso = fim.get('usage') or {}
        estruturado = fim.get('structured_output')
        texto = json.dumps(estruturado, ensure_ascii=False) if estruturado is not None else fim.get('result') or ''
        yield {'message': {'content': texto}, 'done': True, 'done_reason': 'stop', 'uso': {
            'prompt_tokens': sum(uso.get(k) or 0 for k in ('input_tokens', 'cache_creation_input_tokens', 'cache_read_input_tokens')),
            'completion_tokens': uso.get('output_tokens') or 0, 'cost': fim.get('total_cost_usd') or 0}}


def _tipo(b64):
    return 'image/png' if b64.startswith('iVBOR') else 'image/jpeg'
