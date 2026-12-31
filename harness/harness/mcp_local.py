"""Servidor local de autoria Nuwell. Transporte stdio, uma aula em memória."""
import base64
import json
import os
import subprocess
import time
from pathlib import Path

from mcp.server.fastmcp import FastMCP, Image

from . import autoria
from .blocos import Projeto, _NOMES

servidor = FastMCP('Nuwell')
projeto = Projeto()
ESPERA_DO_LOCK = 75
RAIZ = Path(__file__).resolve().parents[2]
COMANDOS = {'novo_slide', 'adicionar_titulo', 'adicionar_texto', 'adicionar_bloco',
            'adicionar_lista', 'alterar_bloco', 'configurar_slide',
            'cena3d_catalogo', 'cena3d_circuito', 'cena3d_circuitikz', 'cena3d_montar',
            'cena3d_etapa', 'criar_experimento', 'criar_deducao', 'criar_pergunta', 'descrever_bloco',
            'remover_bloco', 'remover_slide', 'mover', 'configurar_aula', 'colorir', 'aparencia_bloco',
            'ver_campos', 'definir_campo', 'dividir_slide', 'duplicar_slide', 'estilizar_blocos',
            'formatar_trecho', 'formatar_trecho_em_slides', 'anotar_equacao', 'procurar_opcoes', 'grafico_da_equacao'}


def salvar():
    """Com NUWELL_AUTORIA_SAIDA, cada edição válida também fica nesse arquivo."""
    destino = os.environ.get('NUWELL_AUTORIA_SAIDA')
    if destino:
        parcial = Path(destino + '.parcial')
        parcial.write_text(projeto.ndjson(), encoding='utf-8')
        parcial.replace(destino)


@servidor.tool()
def padroes() -> dict:
    """Consulta estratégias pedagógicas para planejar, visualizar e revisar."""
    return autoria.PADROES


@servidor.tool()
def consultar() -> dict:
    """Lista os slides da sessão e os comandos de autoria disponíveis."""
    return {'aula': projeto.resumo(), 'comandos': {
        nome: _NOMES.get(nome, 'Os argumentos são os dados do bloco titulo: titulo e, se quiser, subtitulo.')
        for nome in sorted(COMANDOS)}}


@servidor.tool()
def aplicar(comando: str, argumentos: dict) -> str:
    """Executa um comando do harness na sessão em memória."""
    if comando not in COMANDOS:
        raise ValueError('Consulte os comandos disponíveis.')
    if comando == 'adicionar_titulo':
        comando, argumentos = 'adicionar_bloco', {'tipo': 'titulo', 'dados': argumentos}
    antes = autoria.fragmentados(projeto)
    resposta = projeto.executar(comando, argumentos)
    salvar()
    # Quem não chama revisar também precisa saber, e na hora em que dá para juntar os blocos.
    novos = [m for m in autoria.fragmentados(projeto) if m not in antes]
    return '\n'.join([resposta, *('Atenção: ' + m for m in novos)])


@servidor.tool()
def revisar() -> dict:
    """Mostra alertas estruturais e pontos para revisão humana."""
    return autoria.revisar(projeto)


@servidor.tool()
def carregar(ndjson: str) -> dict:
    """Substitui a aula em memória pelo NDJSON fornecido pelo cliente."""
    global projeto
    if len(ndjson.encode()) > 8 * 1024 * 1024:
        raise ValueError('O deck excede 8 MB.')
    projeto = Projeto(ndjson)
    salvar()
    return projeto.resumo()


@servidor.tool()
def exportar() -> str:
    """Devolve o NDJSON validado da sessão para abrir no Nuwell."""
    return projeto.ndjson()


@servidor.tool()
def capturar(slide: int, passo: int | None = None) -> list:
    """Retorna PNG e diagnóstico. Passo zero mostra o estado inicial da apresentação.

    Sem passo, o slide aparece completo. O diagnóstico informa o último passo, fórmulas que não foram
    convertidas, letra pequena demais, textos cortados e falhas de carregamento."""
    if not 1 <= slide <= len(projeto.slides) or (passo is not None and not 0 <= passo <= 500):
        raise ValueError('Informe um slide existente e um passo entre 0 e 500.')
    entrada = json.dumps({'deck': projeto.ndjson(), 'slide': slide, 'passo': passo})
    limite = time.monotonic() + ESPERA_DO_LOCK
    while True:
        feito = subprocess.run([str(RAIZ / 'scripts/teste-memoria-limitada.sh'), 'node',
                                'scripts/ferramentas/harness-captura.mjs'], cwd=RAIZ, input=entrada,
                               capture_output=True, text=True, timeout=90,
                               # A unidade systemd se encerra antes de o cliente desistir e libera o lock.
                               env={**os.environ, 'TEST_TIMEOUT_SEC': '80'})
        # Outra verificação do computador pode estar com o limitador: espera a vez.
        if feito.returncode != 75 or time.monotonic() > limite:
            break
        time.sleep(1)
    if feito.returncode == 75:
        raise ValueError('O limitador de memória está ocupado. Tente depois que a verificação terminar.')
    if feito.returncode:
        raise ValueError(feito.stderr[-1600:] or 'A captura falhou.')
    dados = autoria.ler_captura(feito.stdout)
    imagem = Image(data=base64.b64decode(dados.pop('png')), format='png')
    return [json.dumps(dados, ensure_ascii=False), imagem]


if __name__ == '__main__':
    servidor.run(transport='stdio')
