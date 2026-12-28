"""Cria uma atividade sintética pelo MCP e captura cada etapa no navegador. Na raiz do repositório:

./scripts/teste-memoria-limitada.sh harness/.venv-mcp/bin/python -B harness/testes/fumaca_mcp.py PASTA_DAS_IMAGENS
"""
import asyncio
import base64
import json
import os
import sys
from pathlib import Path

from mcp import ClientSession, StdioServerParameters
from mcp.client.stdio import stdio_client

HARNESS = Path(__file__).resolve().parents[1]
AMBIENTE = ('PATH', 'XDG_RUNTIME_DIR', 'DBUS_SESSION_BUS_ADDRESS', 'NUWELL_TEST_MEMORY_LIMITED', 'NODE_OPTIONS')
PEDIDO = dict(
    titulo='Reflexão em um espelho', cena='opt-cena-reflexao',
    previsao='O espelho vai girar 30°. Quanto o raio refletido vai girar? Anote sua previsão.',
    observacao='Localize o laser, o espelho e os dois anteparos.',
    interpretacao='Compare o giro medido com a sua previsão e explique a diferença.',
    etapas=[
        dict(nome='Antes do giro', foco=['p4'], vista={'zoom': 240}, destaque=r'$\theta_i$',
             nota=r'Meça $\theta_i$ entre o raio incidente e a normal.'),
        dict(nome='Depois do giro', foco=['p4'], vista={'zoom': 150}, params={'p4': {'giro': 50}},
             nota=r'Meça o giro do raio, $\Delta\theta_r$. Em qual anteparo ele chega?'),
    ])
# slide, passo, etapa esperada da cena
CAPTURAS = [(1, 0, None), (2, 0, 1), (2, 1, 2), (2, 2, 3), (3, 0, None)]


async def chamar(sessao, nome, **argumentos):
    resposta = await sessao.call_tool(nome, argumentos)
    assert not resposta.isError, resposta.content[0].text
    return resposta.content


async def main(pasta):
    pasta.mkdir(parents=True, exist_ok=True)
    servidor = StdioServerParameters(command=sys.executable, args=['-B', '-m', 'harness.mcp_local'], cwd=str(HARNESS),
                                     env={k: os.environ[k] for k in AMBIENTE if k in os.environ})
    async with stdio_client(servidor) as (leitura, escrita), ClientSession(leitura, escrita) as sessao:
        await sessao.initialize()
        print((await chamar(sessao, 'aplicar', comando='criar_experimento', argumentos=PEDIDO))[0].text)
        assert not json.loads((await chamar(sessao, 'revisar'))[0].text)['alertas']
        for slide, passo, etapa in CAPTURAS:
            texto, imagem = await chamar(sessao, 'capturar', slide=slide, passo=passo)
            dados = json.loads(texto.text)
            print(json.dumps(dados, ensure_ascii=False))
            (pasta / f'slide{slide}-passo{passo}.png').write_bytes(base64.b64decode(imagem.data))
            assert imagem.mimeType == 'image/png' and dados['slide'] == slide
            assert dados['cenas'] == ([{'etapa': etapa, 'pronta': True}] if etapa else [])
            assert not dados['formulasPendentes'] and not dados['cartoesCortados'] and not dados['falhas']
            assert not any(b['rolagem'] for b in dados['blocos'])
        fora = await sessao.call_tool('capturar', {'slide': 2, 'passo': 9})
        assert fora.isError and 'do passo 0 ao 2' in fora.content[0].text, fora.content
    print('Captura pelo MCP confirmada.')


if __name__ == '__main__':
    asyncio.run(main(Path(sys.argv[1])))
