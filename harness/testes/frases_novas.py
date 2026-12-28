"""Segundo conjunto, escrito antes das travas e da nova tentativa. Uso: python3 -m testes.frases_novas MODELO [--detalhes]"""
from testes import frases as f

ORDEM = f.itens
NOVAS = {
    'titulo': ['Mude o nome da lista para "Planetas de rocha".', 'Na lista, o título correto é "Planetas de rocha".',
               'Escreva "Planetas de rocha" como título da lista.'],
    'trocar_item': ['Corrija o item Vênus para "Vênus, o mais quente".',
                    'O segundo da lista deve dizer "Vênus, o mais quente".',
                    'Reforce o item 2: "Vênus, o mais quente".'],
    'remover_item': ['Delete o item Terra.', 'Pode tirar o terceiro da lista.', 'Não quero a Terra nessa lista.'],
    'adicionar_item': ['Faltou "Ceres" na lista.', 'Acrescente "Ceres" aos planetas da lista.',
                       'Ponha "Ceres" como último item.'],
    'numerar': ['Troque os marcadores da lista por letras.', 'A lista deve ser a), b), c).',
                'Enumere com letras os itens.'],
    'trecho': ['Troque "giram" por "orbitam".', 'Corrija a palavra "giram" para "orbitam".',
               'No texto, "giram" deve ser "orbitam".'],
    'alinhar': ['Ponha o texto do parágrafo bem no centro.', 'Quero o parágrafo centrado.',
                'O parágrafo está à esquerda, leve para o centro.'],
    'cor_titulo': ['Deixe laranja o título da caixa.', 'A palavra Nota, que é o título da caixa, em laranja.',
                   'Mude para laranja a cor do título da caixa.'],
    'borda': ['Ponha um contorno vermelho em volta da caixa.', 'Quero a caixa com borda vermelha.',
              'Adicione uma borda vermelha à caixa.'],
    'letra': ['Deixe as letras maiores.', 'Os alunos do fundo não enxergam, amplie o texto.',
              'Suba um pouco o tamanho da fonte.'],
}
f.CASOS = {nome: (f.CASOS[nome][0], NOVAS[nome]) for nome in f.CASOS}

if __name__ == '__main__':
    f.main()
