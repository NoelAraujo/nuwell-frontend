"""Preferências de quem edita que ficam fora das Configurações globais: palco, mesa de
slides, painéis e biblioteca de projetos. O efeito de cada uma está no frontend, em
`lib/harness/preferencias/editor.ts`.

O idioma dos menus não entra aqui: é tratado em `assistente.svelte.ts`.
"""


def _opcao(nome, rotulo, onde, tipo, sinonimos, exemplos, **extra):
    return dict(id='editor.' + nome, rotulo=rotulo, onde=onde, escopo='editor', caminho=nome, tipo=tipo,
                sinonimos=sinonimos, exemplos=exemplos, **extra)


_MESA = 'Mesa de slides'
_PALCO = 'Palco › barra de ferramentas do slide'
_MARKDOWN = 'Painel Markdown'
_BIBLIOTECA = 'Biblioteca de projetos'

OPCOES = [
    # Mesa de slides (miniaturas)
    _opcao('mesa_visivel', 'mesa de slides', _MESA, 'liga',
           ['mesa de slides', 'barra de miniaturas', 'faixa de miniaturas', 'as miniaturas', 'miniaturas dos slides',
            'filmstrip'],
           [('Esconda as miniaturas.', False), ('Mostre a mesa de slides.', True)]),
    _opcao('mesa_maximizada', 'mesa de slides maximizada', _MESA, 'liga',
           ['mesa de slides maximizada', 'mesa de slides em tela cheia', 'miniaturas em tela cheia',
            'mesa de slides na altura maxima'],
           [('Ative a mesa de slides maximizada.', True), ('Desative a mesa de slides em tela cheia.', False)]),
    _opcao('miniaturas_tamanho', 'tamanho das miniaturas', _MESA + ' › Ferramentas da mesa', 'numero',
           ['tamanho das miniaturas', 'largura das miniaturas', 'miniaturas'],
           [('Mude o tamanho das miniaturas para 180.', 180), ('Aumente as miniaturas.', ('relativo', 16)),
            ('Diminua o tamanho das miniaturas.', ('relativo', -16))],
           minimo=100, maximo=220, passo=16, padrao=148),
    _opcao('miniaturas_titulos', 'títulos nas miniaturas', _MESA + ' › Ferramentas da mesa', 'liga',
           ['titulos nas miniaturas', 'titulos das miniaturas', 'titulo nas miniaturas',
            'titulos embaixo das miniaturas', 'titulos na mesa de slides'],
           [('Mostre os títulos nas miniaturas.', True), ('Tire os títulos das miniaturas.', False)]),

    # Palco
    _opcao('destaque_bloco', 'destaque do bloco selecionado', 'Configurações do slide › Destaque', 'liga',
           ['destaque do bloco selecionado', 'destaque de bloco', 'contorno do bloco selecionado',
            'destacar o bloco selecionado', 'contorno de selecao', 'borda de selecao', 'destaque da selecao'],
           [('Desligue o destaque do bloco selecionado.', False), ('Mostre o contorno de seleção.', True)]),
    _opcao('painel_estrutura', 'painel de estrutura', _PALCO + ' › Estrutura', 'liga',
           ['painel de estrutura', 'painel da estrutura', 'painel estrutura'],
           [('Mostre o painel de estrutura.', True), ('Esconda o painel de estrutura.', False)]),
    _opcao('cartao_anotacoes', 'cartão de anotações', _PALCO + ' › Anotações', 'liga',
           ['cartao de anotacoes', 'painel de anotacoes', 'cartao de notas', 'caixa de anotacoes do slide'],
           [('Mostre o cartão de anotações.', True), ('Esconda o painel de anotações.', False)]),

    # Painel Markdown
    _opcao('painel_markdown', 'painel Markdown', 'Cabeçalho › Markdown', 'liga',
           ['painel markdown', 'painel de markdown', 'editor markdown', 'editor de markdown'],
           [('Mostre o painel Markdown.', True), ('Esconda o editor de Markdown.', False)]),
    _opcao('markdown_modo', 'modo do painel Markdown', _MARKDOWN, 'escolha',
           ['modo do markdown', 'modo do painel markdown', 'markdown no modo', 'modo markdown'],
           [('Coloque o Markdown no modo completo.', 'completo'), ('Mude o modo do Markdown para limpo.', 'limpo')],
           valores={'limpo': 'limpo', 'completo': 'completo'}),
    _opcao('markdown_seguir_cursor', 'seguir o cursor no Markdown', _MARKDOWN, 'liga',
           ['seguir o cursor', 'seguir cursor', 'acompanhar o cursor'],
           [('Ative o seguir cursor.', True), ('Desative o acompanhar o cursor no Markdown.', False)]),
    _opcao('markdown_quebra_linha', 'quebra automática de linha no Markdown', _MARKDOWN, 'liga',
           ['quebra de linha no markdown', 'quebra automatica de linha no markdown',
            'quebra de linha do markdown', 'quebra automatica de linha do markdown'],
           [('Ative a quebra de linha no Markdown.', True),
            ('Desligue a quebra automática de linha do Markdown.', False)]),
    _opcao('markdown_arquivos', 'estrutura e arquivos do Markdown', _MARKDOWN, 'liga',
           ['arquivos do markdown', 'barra lateral do markdown', 'estrutura e arquivos',
            'arquivos no painel markdown'],
           [('Mostre a barra lateral do Markdown.', True), ('Esconda os arquivos do Markdown.', False)]),

    # Biblioteca de projetos
    _opcao('biblioteca_tema', 'tema da biblioteca de projetos', _BIBLIOTECA, 'escolha',
           ['tema da biblioteca', 'tema da biblioteca de projetos', 'tema dos projetos',
            'tema da tela de projetos'],
           [('Mude o tema da biblioteca de projetos para escuro.', 'dark'),
            ('Deixe o tema dos projetos claro.', 'light')],
           valores={'escuro': 'dark', 'claro': 'light'}),
    _opcao('biblioteca_exibicao', 'modo de exibição dos projetos', _BIBLIOTECA, 'escolha',
           ['biblioteca de projetos', 'exibicao dos projetos', 'visualizacao dos projetos',
            'exibicao das apresentacoes', 'projetos salvos'],
           [('Mostre a biblioteca de projetos em lista.', 'list'),
            ('Mude a exibição dos projetos para grade.', 'grid')],
           valores={'lista': 'list', 'grade': 'grid'}),
    _opcao('biblioteca_ordem', 'ordem dos projetos', _BIBLIOTECA + ' › Ordem', 'escolha',
           ['ordem dos projetos', 'ordene os projetos', 'ordenar os projetos', 'ordem das apresentacoes',
            'ordene as apresentacoes', 'ordem da biblioteca'],
           [('Ordene os projetos por nome.', 'name'), ('Mude a ordem das apresentações para mais slides.', 'slides'),
            ('Coloque a ordem dos projetos por mais recentes.', 'recent')],
           valores={'nome': 'name', 'alfabetica': 'name', 'recentes': 'recent', 'recente': 'recent',
                    'data': 'recent', 'mais slides': 'slides', 'quantidade de slides': 'slides',
                    'numero de slides': 'slides'}),
    _opcao('biblioteca_busca', 'modo de busca dos projetos', _BIBLIOTECA + ' › busca', 'escolha',
           ['busca dos projetos', 'busca de projetos', 'busca da biblioteca', 'busca nos projetos'],
           [('Mude a busca dos projetos para exata.', 'exact'),
            ('Use a busca de projetos aproximada.', 'fuzzy')],
           valores={'exata': 'exact', 'aproximada': 'fuzzy', 'fuzzy': 'fuzzy'}),
    _opcao('biblioteca_painel_esquerdo', 'painel lateral da biblioteca', _BIBLIOTECA, 'liga',
           ['painel esquerdo da biblioteca', 'painel lateral da biblioteca', 'menu lateral da biblioteca',
            'barra lateral da biblioteca', 'barra lateral dos projetos'],
           [('Esconda a barra lateral da biblioteca.', False), ('Mostre o painel lateral da biblioteca.', True)]),
    _opcao('registro_diagnostico', 'registro de diagnóstico', _BIBLIOTECA + ' › Diagnóstico', 'liga',
           ['registro de diagnostico', 'registrar diagnostico', 'registro do diagnostico'],
           [('Ative o registro de diagnóstico.', True), ('Desligue o registrar diagnóstico.', False)]),
]
