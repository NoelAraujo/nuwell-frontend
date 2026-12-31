import hashlib
import tempfile
import unittest
from pathlib import Path
from unittest.mock import Mock, patch

from harness import agente
from harness.blocos import Projeto
from harness.ollama import Cancelamento
from harness.projeto_url import ErroProjeto, ProjetoPorURL


class ProjetoVinculado(unittest.TestCase):
    def test_resolve_pasta_do_workspace_e_salva_com_revisao(self):
        projeto = Projeto()
        projeto.executar('novo_slide', {'categoria': 'Definições'})
        projeto.executar('adicionar_texto', {'texto': 'Original'})
        original = projeto.ndjson()
        revisao = hashlib.sha256(original.encode()).hexdigest()
        with tempfile.TemporaryDirectory() as pasta:
            arquivo = Path(pasta) / 'deck.ndjson'
            arquivo.write_text(original, encoding='utf-8')
            dados = [
                {'apresentacoes': [{'id': 'sistemas-lineares', 'caminho': pasta}]},
                {'texto': original, 'revisao': revisao},
                {'revisao': 'nova-revisao'},
            ]
            with patch.object(ProjetoPorURL, '_pedir', side_effect=dados) as api:
                vinculo = ProjetoPorURL('http://127.0.0.1:5190/editor?projeto=sistemas-lineares')
                self.assertEqual(vinculo.caminho, arquivo)
                self.assertEqual(vinculo.arquivos()['deck'], str(arquivo))
                projeto.executar('adicionar_texto', {'texto': 'Nova definição'})
                vinculo.salvar(projeto.ndjson())
            api.assert_called_with('/api/projetos/sistemas-lineares', {'texto': projeto.ndjson(), 'revisao': revisao})
            self.assertEqual(vinculo.revisao, 'nova-revisao')

    def test_rejeita_url_hospedada_antes_de_acessar_redes_ou_arquivos(self):
        with patch.object(ProjetoPorURL, '_pedir') as api:
            with self.assertRaisesRegex(ErroProjeto, 'editor local'):
                ProjetoPorURL('https://nuwell.example/editor?projeto=sistemas-lineares')
        api.assert_not_called()

    def test_agente_web_nao_pode_reiniciar_servicos(self):
        with patch('harness.rede.reiniciar') as reiniciar:
            estado = agente.executar(Projeto(), 'Reinicie o backend.', 'simulado',
                                     lambda *_, **__: None, Cancelamento(), None)
        self.assertEqual(estado, 'erro')
        reiniciar.assert_not_called()

    def test_consulta_de_arquivos_responde_sem_modelo(self):
        vinculo = Mock()
        vinculo.arquivos.return_value = {'deck': '/pasta/deck.ndjson', 'auxiliares': ['nuwell.py'],
                                         'edicao': 'Use ver_campos.'}
        eventos = []
        estado = agente.executar(Projeto(), 'Quais são os arquivos deste projeto?', 'simulado',
                                 lambda tipo, **dados: eventos.append((tipo, dados)), Cancelamento(), None,
                                 projeto_vinculado=vinculo)
        self.assertEqual(estado, 'concluido')
        self.assertIn('/pasta/deck.ndjson', next(d['texto'] for t, d in eventos if t == 'resposta'))
