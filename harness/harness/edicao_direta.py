"""Pedidos explícitos de estrutura e movimento que têm uma única operação válida."""
import re

from .catalogo.animacao import ENTRADAS, MODOS, TRANSICOES
from .precisao import _simples


def exportacao(frase):
    return re.fullmatch(r'(?:por favor,? )?(?:exporte|exportar|baixe|baixar|salve|salvar|gere|gerar) '
                        r'(?:(?:a |o |os )?(?:apresentacao|aula|slides|projeto|arquivo) )?'
                        r'(?:(?:em|como|para|um|o) )?(?:pdf|html)[.!]*',
                        _simples(frase.strip()))


def comando(projeto, frase):
    citados = re.findall(r'["“]([^"”]+)["”]', frase)
    f = _simples(re.sub(r'["“][^"”]+["”]', '@', frase.strip())).rstrip('.! ')
    f = re.sub(r'^por favor,? ', '', f)
    estrutura = re.fullmatch(r'(duplique|duplicar|remova|apague|exclua) (?:o )?slide (\d+)', f)
    if estrutura:
        acao = 'duplicar_slide' if estrutura[1].startswith('dup') else 'remover_slide'
        return acao, {'slide': estrutura[2]}

    deslocar = re.fullmatch(r'(?:mova|mover|coloque) (?:o )?slide (\d+) para (?:a )?posicao (\d+)', f)
    if deslocar:
        if not 1 <= int(deslocar[2]) <= len(projeto.resumo()['slides']):
            raise ValueError('A posição de destino não existe na apresentação.')
        return 'mover', {'slide': deslocar[1], 'posicao': int(deslocar[2])}

    local = r' (?:do|no|para o) slide \d+| (?:deste|neste) slide'
    simples = re.sub(local, '', f, count=1)
    if len(citados) == 1 and re.fullmatch(r'(?:mude|altere|troque) o titulo para @', simples):
        titulos = [b for b in projeto.blocos_do_slide() if b['T'] == 'titulo']
        if len(titulos) == 1:
            return 'alterar_bloco', {'bloco': titulos[0]['i'], 'dados': {'titulo': citados[0]}}
    adicionar = re.fullmatch(r'(?:adicione|insira|inclua) (?:uma? )?(caixa|texto)(?: com o texto)? @', simples)
    if adicionar and len(citados) == 1:
        return 'adicionar_bloco', {'tipo': adicionar[1], 'dados': {'texto': citados[0]}}
    alterar = re.fullmatch(r'(?:altere|mude|troque) o (titulo|texto) do bloco (\d+) para @', simples)
    if alterar and len(citados) == 1:
        blocos = projeto.blocos_do_slide()
        indice = int(alterar[2])
        if not 1 <= indice <= len(blocos):
            raise ValueError(f'Não existe bloco {indice} nesse slide.')
        return 'alterar_bloco', {'bloco': blocos[indice - 1]['i'], 'dados': {alterar[1]: citados[0]}}
    remover = re.fullmatch(r'(?:remova|apague|exclua) (?:o )?bloco (\d+)', simples)
    mover = re.fullmatch(r'(?:mova|mover|coloque) (?:o )?bloco (\d+) para (?:a )?posicao (\d+)', simples)
    if remover or mover:
        blocos = projeto.blocos_do_slide()
        indice = int((remover or mover)[1])
        if not 1 <= indice <= len(blocos):
            raise ValueError(f'Não existe bloco {indice} nesse slide.')
        args = {'bloco': blocos[indice - 1]['i']}
        if remover:
            return 'remover_bloco', args
        if not 1 <= int(mover[2]) <= len(blocos):
            raise ValueError('A posição de destino não existe no slide.')
        return 'mover', dict(args, posicao=int(mover[2]))

    if simples == f:
        return None
    efeito = re.fullmatch(r'(?:aplique|use|coloque|mude|altere|defina|ative|desative|remova) (?:a )?'
                          r'(transicao|animacao)(?: (?:para |em |de )?(.+))?', simples)
    if efeito:
        tipo, valor = efeito.groups()
        desligar = simples.startswith(('desative ', 'remova '))
        if tipo == 'transicao':
            nome = 'none' if desligar else TRANSICOES.get(valor)
            if nome:
                return 'configurar_slide', {'config': {'transicao': {'transition': nome}}}
        else:
            modo = 'static' if desligar else MODOS.get(valor)
            if modo:
                return 'animacao_do_slide', {'modo': modo}
            if valor in ENTRADAS:
                return 'animacao_do_slide', {'modo': 'reveal', 'entrada': ENTRADAS[valor]}
    return None
