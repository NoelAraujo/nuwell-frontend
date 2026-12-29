"""Codex instalado no computador, com o login do ChatGPT da pessoa, na mesma interface dos outros clientes.

Cada pedido é um processo `codex exec` numa pasta vazia, só leitura, sem as configurações e sem guardar a conversa.
"""
import base64
import json
import os
import shutil
import tempfile

from .claude_local import _tipo, rodar
from .ollama import ErroOllama

MODELOS = ('gpt-6-luna', 'gpt-6.1-terra', 'gpt-6.2-sol', 'gpt-6.3-astra')


def estrito(esquema):
    """O Codex exige todos os campos: os opcionais passam a aceitar null."""
    if isinstance(esquema, list):
        return [estrito(e) for e in esquema]
    if not isinstance(esquema, dict):
        return esquema
    novo = {k: estrito(v) for k, v in esquema.items() if k != 'properties'}
    if 'properties' in esquema:
        pedidos = esquema.get('required') or ()
        novo['properties'] = {n: estrito(v) if n in pedidos else {'anyOf': [estrito(v), {'type': 'null'}]}
                              for n, v in esquema['properties'].items()}
        novo.update(required=list(esquema['properties']), additionalProperties=False)
    return novo


def sem_nulos(valor):
    if isinstance(valor, dict):
        return {k: sem_nulos(v) for k, v in valor.items() if v is not None}
    return [sem_nulos(v) for v in valor] if isinstance(valor, list) else valor


class ClienteCodex:
    provedor = 'codex'
    nome = 'Codex'
    url = ''
    formato_fixo = True

    def versao(self):
        if not shutil.which('codex'):
            raise ErroOllama('O Codex não está instalado neste computador.')
        return self.nome

    def modelos(self):
        return [{'nome': n, 'tamanho': 0, 'ferramentas': False, 'pensa': True, 've': True} for n in MODELOS]

    def capacidades(self, modelo, chave=None):
        return ['completion', 'vision']

    def chat(self, corpo, cancelamento):
        cancelamento.conferir()
        self.versao()
        with tempfile.TemporaryDirectory(prefix='nuwell-codex-') as pasta:
            comando = ['codex', 'exec', '-m', corpo['model'], '-c', 'model_reasoning_effort="%s"' % (corpo.get('esforco') or 'low'),
                       '--sandbox', 'read-only', '--skip-git-repo-check', '--ephemeral', '--ignore-user-config', '--json']
            if corpo.get('format'):
                with open(os.path.join(pasta, 'esquema.json'), 'w', encoding='utf-8') as f:
                    json.dump(estrito(corpo['format']), f)
                comando += ['--output-schema', f.name]
            textos, fotos = [], 0
            for m in corpo['messages']:
                for i in m.get('images') or []:
                    fotos += 1
                    with open(os.path.join(pasta, 'imagem-%d.%s' % (fotos, 'png' if _tipo(i) == 'image/png' else 'jpg')), 'wb') as f:
                        f.write(base64.b64decode(i))
                    comando += ['-i', f.name]
                textos.append(m.get('content') or '')
            textos.append('Responda direto, só com o JSON pedido. Não rode comandos.')
            saida, falha = rodar(comando + ['-'], pasta, None, '\n\n'.join(textos), cancelamento, self.nome)
        cancelamento.conferir()
        texto, uso, erro = None, None, ''
        for linha in saida.splitlines():
            if not linha.startswith('{'):
                continue
            r = json.loads(linha)
            if r.get('type') == 'item.completed' and r['item'].get('type') == 'agent_message':
                texto = r['item']['text']
            elif r.get('type') == 'turn.completed':
                uso = r.get('usage') or {}
            elif r.get('type') in ('error', 'turn.failed'):
                erro = str(r.get('message') or r.get('error'))
        if texto is None or uso is None:
            raise ErroOllama('O Codex não respondeu: %s' % (erro or falha)[-300:])
        if corpo.get('format'):
            try:
                texto = json.dumps(sem_nulos(json.loads(texto)), ensure_ascii=False)
            except ValueError:
                pass  # quem pediu tenta ler o JSON com mais tolerância
        yield {'message': {'content': texto}, 'done': True, 'done_reason': 'stop', 'uso': {
            'prompt_tokens': uso.get('input_tokens') or 0, 'completion_tokens': uso.get('output_tokens') or 0, 'cost': 0}}
