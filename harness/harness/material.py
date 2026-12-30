"""Material do aluno (`d.material` de cada slide): só existe quando alguém pede.

Por padrão o professor recebe SOMENTE slides. O texto de estudo (explicações, exemplos resolvidos, exercícios
propostos com solução) é escrito apenas se:
  1. a opção "Material do aluno" estiver ligada no assistente gráfico (campo `material_aluno` do pedido HTTP)
     ou na linha de comando (`--material`); ou
  2. o professor escrever isso explicitamente no pedido ("com material do aluno", "inclua exercícios resolvidos"...).
Sem nenhum dos dois, a ferramenta `adicionar_material` nem é oferecida ao modelo e `configurar_slide` recusa `material`.
"""
import re
import unicodedata

CATEGORIAS = ('explicacao', 'exemplo', 'erro', 'cabecalho', 'exercicio', 'solucao')
LIMITE_NOTA = 6000

_PEDE = re.compile(
    r'material (do|para o|de estudo d[oa]|didatico d[oa]) (aluno|estudante)s?'
    r'|material (da|de) aula\b|material escrito|texto (do|para o) (aluno|estudante)'
    r'|apostila|notas de estudo|exercicios? (resolvidos?|propostos?|para casa|de casa)'
    r'|lista de exercicios|tarefa de casa|dever de casa|d\.material|campo material',
)
_NEGA = re.compile(r'\b(sem|nao (crie|faca|escreva|quero|inclua|precisa|use)|nada de|dispense)\b[^.;\n]{0,40}'
                   r'(material|apostila|exercicios?|lista de exercicios)')


def _simples(texto):
    return unicodedata.normalize('NFKD', texto).encode('ascii', 'ignore').decode().lower()


def pedido_explicito(frase):
    """O professor escreveu, com todas as letras, que quer o material do aluno."""
    f = _simples(frase or '')
    return bool(_PEDE.search(f)) and not _NEGA.search(f)


def liberado(frase, ligado=False):
    """Só a opção ligada ou o pedido explícito liberam. Qualquer outra coisa: só slides."""
    return bool(ligado) or pedido_explicito(frase)


SEM_MATERIAL = """
Material do aluno: DESLIGADO nesta execução. Entregue somente slides. Não escreva notas de estudo, exercícios para casa, \
gabaritos fora dos slides nem o campo material, e não use adicionar_material. Um quiz ou atividade pedido para a \
turma continua sendo um bloco do slide."""

COM_MATERIAL = """
Material do aluno: LIGADO. Além dos slides (que continuam do mesmo jeito, sem ganhar blocos extras por causa disso), \
escreva o texto de estudo de cada slide com a ferramenta adicionar_material (campo d.material do slide):
- Cada chamada cria UMA nota: slide (id ou número), categoria, texto e, se a nota explica um bloco, o id dele em bloco.
- Categorias: explicacao (parágrafo corrido), cabecalho (título de seção), exemplo (exercício RESOLVIDO), erro (erro comum), \
exercicio (exercício PROPOSTO para o aluno fazer em casa), solucao (resolução do exercicio logo antes).
- O texto aceita Markdown e LaTeX: matemática entre $...$ ou $$...$$, **negrito**, listas, tabelas.
- Exercício resolvido: enunciado e depois **Passo 1**, **Passo 2**... cada um com a conta em $$...$$ e a conclusão com unidade.
- Exercício proposto: nota exercicio com o enunciado e, em seguida, nota solucao com a resolução passo a passo e o resultado final. \
Refaça as contas antes de escrever; o gabarito precisa estar certo.
- Não copie o texto do slide: o material completa, aprofunda e treina. Uma ideia por nota, notas curtas.
- Material nunca cria slides novos nem muda os blocos existentes."""


def instrucoes(ligado):
    return COM_MATERIAL if ligado else SEM_MATERIAL


def conferir_nota(slide, categoria, texto, bloco, usados):
    """Valida os campos de uma nota e devolve o registro pronto. `ValueError` volta ao modelo."""
    if categoria not in CATEGORIAS:
        raise ValueError('categoria inválida "%s". Use: %s.' % (categoria, ', '.join(CATEGORIAS)))
    texto = str(texto or '').strip()
    if not texto:
        raise ValueError('Falta o texto da nota.')
    if len(texto) > LIMITE_NOTA:
        raise ValueError('A nota tem %d letras; o máximo é %d. Divida em duas notas.' % (len(texto), LIMITE_NOTA))
    if len(re.findall(r'(?<!\\)\$', re.sub(r'\$\$', '', texto))) % 2:
        raise ValueError('A nota tem um "$" sem par. Feche a fórmula ou escape o cifrão.')
    if bloco and bloco not in {b['i'] for b in slide['blocos']}:
        raise ValueError('O slide não tem o bloco "%s". Blocos: %s.' % (bloco, ', '.join(b['i'] for b in slide['blocos']) or 'nenhum'))
    n = 1
    while 'mat-%s-%d' % (slide['i'], n) in usados:
        n += 1
    nota = {'id': 'mat-%s-%d' % (slide['i'], n), 'cat': categoria, 'texto': texto}
    if bloco:
        nota['blockId'] = bloco
    return nota
