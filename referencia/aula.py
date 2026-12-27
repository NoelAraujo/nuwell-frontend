"""Harness com um comando por bloco: o modelo local monta uma aula chamando as ferramentas uma a uma."""
import json, os, subprocess, sys, time, urllib.request
from pathlib import Path
import harness

AQUI = Path(__file__).parent
MODELO = os.environ.get('MODELO', 'qwen3:8b')
MAX_VOLTAS = 20
PEDIDO = ('Crie uma aula curta sobre busca em largura: um slide que explica a ideia com texto e lista, um slide com código em Python, '
          'um slide com um grafo de 8 vértices e a atividade no grafo, e um slide com um quiz.')

S = {'type': 'string'}
L = {'type': 'array', 'items': S}
def funcao(nome, descricao, campos, obrigatorios):
    return {'type': 'function', 'function': {'name': nome, 'description': descricao,
            'parameters': {'type': 'object', 'properties': campos, 'required': obrigatorios}}}

FERRAMENTAS = [
    funcao('novo_slide', 'Começa um slide novo. Os blocos seguintes entram nele.', {'categoria': S}, ['categoria']),
    funcao('adicionar_texto', 'Parágrafo de texto.', {'texto': S}, ['texto']),
    funcao('adicionar_lista', 'Lista de tópicos.', {'titulo': S, 'itens': L, 'ordenada': {'type': 'boolean'}}, ['itens']),
    funcao('adicionar_equacao', 'Equação em LaTeX.', {'latex': S, 'legenda': S}, ['latex']),
    funcao('adicionar_codigo', 'Trecho de código.', {'linguagem': S, 'codigo': S, 'titulo': S}, ['linguagem', 'codigo']),
    funcao('adicionar_tabela', 'Tabela.', {'cabecalhos': L, 'linhas': {'type': 'array', 'items': L}}, ['cabecalhos', 'linhas']),
    funcao('adicionar_linha_do_tempo', 'Linha do tempo.', {'eventos': {'type': 'array', 'items': {'type': 'object', 'properties': {'quando': S, 'titulo': S, 'texto': S}, 'required': ['quando', 'titulo']}}}, ['eventos']),
    funcao('adicionar_quiz', 'Pergunta de múltipla escolha com uma correta.', {'pergunta': S, 'opcoes': L, 'indiceCorreto': {'type': 'integer', 'description': 'Começa em 0.'}}, ['pergunta', 'opcoes', 'indiceCorreto']),
    funcao('adicionar_votacao', 'Votação sem resposta certa.', {'pergunta': S, 'opcoes': L}, ['pergunta', 'opcoes']),
    funcao('adicionar_resposta_aberta', 'Pergunta de resposta escrita.', {'pergunta': S}, ['pergunta']),
    funcao('adicionar_grafo_com_atividade', harness.FERRAMENTA['function']['description'] + ' Já cria o slide.',
           harness.FERRAMENTA['function']['parameters']['properties'], harness.FERRAMENTA['function']['parameters']['required']),
]
TIPO = {'adicionar_texto': ('texto', None), 'adicionar_lista': ('lista', None), 'adicionar_equacao': ('equacao', None),
        'adicionar_codigo': ('codigo', None), 'adicionar_tabela': ('tabela', None), 'adicionar_linha_do_tempo': ('timeline', None),
        'adicionar_quiz': ('atividade', 'quiz'), 'adicionar_votacao': ('atividade', 'votacao'), 'adicionar_resposta_aberta': ('atividade', 'resposta-aberta')}


class Aula:
    def __init__(self):
        self.slides = []  # cada um: {'categoria', 'blocos': [(tipo, dados)]}

    def texto(self, slides):
        registros = [{'f': 'nuwell/deck/1', 'v': 3, 't': 'Aula gerada no computador'}]
        for n, slide in enumerate((s for s in slides if s['blocos']), 1):
            ids = ['b%d' % i for i in range(1, len(slide['blocos']) + 1)]
            registros.append({'i': 's%07d' % n, 'T': 'slide', 'd': {'categoria': slide['categoria'], 'rodape': ''},
                              'g': {'base': 'coluna', 'areas': [[i] for i in ids], 'linhas': [1] * len(ids), 'colunas': [1], 'rolagem': True}})
            for i, (tipo, dados) in zip(ids, slide['blocos']):
                if tipo == 'grafos':
                    registros.append({'i': i, 'T': tipo, 'd': dados})
                elif dados.get('modalidade') == 'sequencia-grafo':
                    registros.append({'i': i, 'T': tipo, 'd': {**dados, 'referencias': [ids[0]]}})
                else:
                    registros.append({'i': i, 'T': tipo, 'd': dados})
        return '\n'.join(json.dumps(r, ensure_ascii=False) for r in registros) + '\n'

    def executar(self, nome, args):
        """Aplica um comando. Só guarda se a aula inteira continuar válida; senão levanta o erro."""
        novo = json.loads(json.dumps(self.slides))
        if nome == 'novo_slide':
            self.slides = novo + [{'categoria': str(args['categoria'])[:80], 'blocos': []}]
            return
        if nome == 'adicionar_grafo_com_atividade':
            registros = [json.loads(x) for x in harness.montar(args).splitlines()]
            novo.append({'categoria': 'Grafos', 'blocos': [['grafos', registros[2]['d']], ['atividade', registros[3]['d']]]})
        elif nome in TIPO:
            if not novo:
                raise ValueError('Chame novo_slide antes.')
            tipo, modalidade = TIPO[nome]
            dados = {**args, **({'modalidade': modalidade} if modalidade else {})}
            novo[-1]['blocos'].append([tipo, dados])
        else:
            raise ValueError('Ferramenta desconhecida: %s' % nome)
        harness.nuwell.validar_offline(self.texto(novo))
        self.slides = novo


def chat(mensagens):
    corpo = {'model': MODELO, 'messages': mensagens, 'tools': FERRAMENTAS, 'stream': False, 'think': False, 'options': {'num_ctx': 8192, 'temperature': 0.5}}
    pedido = urllib.request.Request('http://127.0.0.1:11434/api/chat', json.dumps(corpo).encode(), {'Content-Type': 'application/json'})
    with urllib.request.urlopen(pedido, timeout=600) as resposta:
        return json.load(resposta)['message']


def rodar(n):
    aula, erros, inicio = Aula(), [], time.time()
    mensagens = [{'role': 'system', 'content': 'Você monta aulas chamando as ferramentas. Escreva em português do Brasil, com frases completas. Quando terminar, responda sem chamar ferramentas.'},
                 {'role': 'user', 'content': PEDIDO}]
    for volta in range(1, MAX_VOLTAS + 1):
        msg = chat(mensagens)
        mensagens.append(msg)
        chamadas = msg.get('tool_calls') or []
        if not chamadas:
            break
        for chamada in chamadas:
            nome, args = chamada['function']['name'], chamada['function']['arguments']
            try:
                aula.executar(nome, args)
                resposta = 'ok'
            except Exception as erro:  # volta para o modelo corrigir
                resposta = 'Erro: %s' % str(erro)[:400]
                erros.append([nome, str(erro)[:200]])
            mensagens.append({'role': 'tool', 'tool_name': nome, 'content': resposta})
    arquivo = AQUI / ('aula-%s-%d.ndjson' % (MODELO.replace(':', '-'), n))
    arquivo.write_text(aula.texto(aula.slides), encoding='utf-8')
    return {'modelo': MODELO, 'voltas': volta, 'segundos': round(time.time() - inicio, 1), 'erros': erros,
            'slides': [[d.get('modalidade', t) for t, d in s['blocos']] for s in aula.slides if s['blocos']], 'arquivo': str(arquivo),
            'ollama_ps': subprocess.run(['ollama', 'ps'], capture_output=True, text=True).stdout.strip().split('\n')[1:]}


if __name__ == '__main__':
    for n in range(1, int(sys.argv[1]) + 1):
        print(json.dumps(rodar(n), ensure_ascii=False), flush=True)
