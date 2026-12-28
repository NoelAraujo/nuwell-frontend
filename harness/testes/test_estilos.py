"""Cada ajuste de estilo, de cada bloco, precisa ser aceito pelo validador do Nuwell."""
import unittest

from harness.blocos import ESTILOS, EXEMPLOS, Projeto


def valor(parametro, nome):
    if 'enum' in parametro:
        return parametro['enum'][-1]
    if parametro['type'] == 'boolean':
        return True
    if parametro['type'] in ('number', 'integer'):
        return 1 if nome == 'etapa' else parametro.get('maximum', parametro.get('minimum', 1) + 1)
    return 'azul' if 'cor' in nome.lower() else 'viridis'


def projeto(tipo):
    p = Projeto()
    p.executar('novo_slide', {'categoria': 'x'})
    dados = EXEMPLOS.get(tipo) or {}
    if tipo == 'atividade':  # tempo e envio de imagem valem para resposta aberta
        dados = {'modalidade': 'resposta-aberta', 'pergunta': 'Por quê?'}
    p.executar('adicionar_bloco', {'tipo': tipo, 'dados': dados})
    return p


class Estilos(unittest.TestCase):
    def test_todos_os_ajustes(self):
        falhas = []
        for tipo, campos in ESTILOS.items():
            try:
                base = projeto(tipo)
            except Exception as erro:  # sem exemplo para criar o bloco
                falhas.append('%s: não criou (%s)' % (tipo, str(erro)[:90]))
                continue
            for nome, (_, parametro) in campos.items():
                try:
                    projeto(tipo).executar('estilo_' + tipo, {'bloco': base.slides[0]['blocos'][0]['i'],
                                                              nome: valor(parametro, nome)})
                except Exception as erro:
                    falhas.append('%s.%s: %s' % (tipo, nome, str(erro)[:110]))
        self.assertEqual([], falhas, '\n' + '\n'.join(falhas))

    def test_gerais(self):
        p = projeto('caixa')
        bloco = p.slides[0]['blocos'][0]['i']
        p.executar('aparencia_bloco', {'bloco': bloco, 'borda': 'vermelho', 'alinhamento': 'centro',
                                       'alinhamento_vertical': 'meio', 'cor_secundaria': '#000000', 'espaco': 1})
        p.executar('fundo_do_slide', {'cor': 'azul escuro', 'opacidade': 0.8})
        p.executar('animacao_do_slide', {'modo': 'reveal', 'entrada': 'zoom', 'velocidade': 1})
        p.executar('texto_do_slide', {'escala': 1.3, 'espacamento': 'airy'})
        p.executar('aparencia_da_aula', {'cor_de_destaque': 'verde', 'margem': 2, 'cantos_arredondados': 1,
                                         'espaco_entre_blocos': 1, 'escala_do_conteudo': 1.2})


if __name__ == '__main__':
    unittest.main()
