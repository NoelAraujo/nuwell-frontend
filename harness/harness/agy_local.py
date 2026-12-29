"""Antigravity (`agy`) instalado no computador, com o login da pessoa, na mesma interface dos outros clientes.

Cada pedido é um processo `agy --print` numa pasta vazia, com as imagens ao lado. As permissões ficam no padrão:
sem ninguém para aprovar, ele não roda comandos nem escreve arquivos.
"""
import base64
import json
import os
import shutil
import tempfile

from .claude_local import _tipo, rodar
from .ollama import ErroOllama

MODELOS = ('gemini-4-neon', 'gemini-4-carbon', 'gemini-helium', 'gemini-4-hydrogen')
MAXIMO = 120_000  # o Linux recusa um argumento com mais de 128 KiB


class ClienteAgy:
    provedor = 'agy'
    nome = 'Antigravity'
    url = ''
    formato_fixo = True

    def versao(self):
        if not shutil.which('agy'):
            raise ErroOllama('O Antigravity (agy) não está instalado neste computador.')
        return self.nome

    def modelos(self):
        return [{'nome': n, 'tamanho': 0, 'ferramentas': False, 'pensa': True, 've': True} for n in MODELOS]

    def capacidades(self, modelo, chave=None):
        return ['completion', 'vision']

    def chat(self, corpo, cancelamento):
        cancelamento.conferir()
        self.versao()
        modelo = corpo['model']
        if modelo in MODELOS:  # o esforço faz parte do nome
            modelo += '-' + (corpo.get('esforco') or 'low')
        with tempfile.TemporaryDirectory(prefix='nuwell-agy-') as pasta:
            textos, fotos = [], []
            for m in corpo['messages']:
                for i in m.get('images') or []:
                    fotos.append('imagem-%d.%s' % (len(fotos) + 1, 'png' if _tipo(i) == 'image/png' else 'jpg'))
                    with open(os.path.join(pasta, fotos[-1]), 'wb') as f:
                        f.write(base64.b64decode(i))
                textos.append(m.get('content') or '')
            if fotos:
                textos.append('Imagens, na ordem: ' + ' '.join('@' + f for f in fotos))
            textos.append('Responda direto, só com o JSON pedido. Não crie arquivos nem rode comandos.')
            texto = '\n\n'.join(textos)
            if len(texto.encode()) > MAXIMO:
                raise ErroOllama('O pedido é grande demais para o Antigravity.')
            comando = ['agy', '--model', modelo, '--output-format', 'json', '--disable-slash-commands']
            if corpo.get('format'):
                comando += ['--json-schema', json.dumps(corpo['format'])]
            saida, falha = rodar(comando + ['--print', texto], pasta, None, '', cancelamento, self.nome)
        cancelamento.conferir()
        try:
            fim = json.loads(saida)
        except ValueError:
            fim = {}
        if fim.get('status') != 'SUCCESS':
            raise ErroOllama('O Antigravity não respondeu: %s' % str(fim.get('error') or falha)[-300:])
        uso, estruturado = fim.get('usage') or {}, fim.get('structured_output')
        conteudo = json.dumps(estruturado, ensure_ascii=False) if estruturado is not None else fim.get('response') or ''
        yield {'message': {'content': conteudo}, 'done': True, 'done_reason': 'stop', 'uso': {
            'prompt_tokens': uso.get('input_tokens') or 0, 'completion_tokens': uso.get('output_tokens') or 0, 'cost': 0}}
