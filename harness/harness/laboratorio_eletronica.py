"""Gera uma aula de referência em um projeto existente por meio do nuwell.py."""
import argparse
import json
import math
import subprocess
import sys
import tempfile
from pathlib import Path

from . import pdfcircuito
from .extensoes.cena3d import ampliar_palco, chamar


def figura(codigo, legenda):
    return 'figura', dict(tipo='imagem', imagem='', tikz=codigo, tikzMotor='tex',
                          legenda=legenda, estiloLegenda='simples')


def quiz(pergunta, opcoes, correta):
    return 'atividade', dict(modalidade='quiz', pergunta=pergunta, opcoes=opcoes, indiceCorreto=correta)


def passos(*itens):
    return 'lista', dict(itens=list(itens))


def circuito(malha, medir=False):
    componentes, nos, desenho = pdfcircuito.montar(5, malha)
    if medir:
        componentes.append(dict(id='v', peca='elx-voltimetro', params={'escala': '10'}))
        nos.extend(['r1.b v.pos', 'f.neg v.neg'])
    dados = chamar('circuito', dict(componentes=componentes, ligacoes=nos))['dados']
    montagem = dados['montagem']
    if medir:
        # Começar pela leitura. Ao avançar, seguir os fios até a protoboard.
        etapas = montagem['etapas']
        etapas[0], etapas[1] = etapas[1], etapas[0]
    nomes = {'d1': 'D1 · LED', 'c1': 'C1 · 100 µF', 'r2': 'R2 · 2 kΩ', 'r3': 'R3 · 2 kΩ'}
    nomes['r1'] = r'$R_1=330\,\Omega$' if malha[0]['valor'] == 330 else r'$R_1=1\,\mathrm{k}\Omega$'
    for peca in componentes:
        ident = peca['id']
        if ident in nomes:
            montagem['marcas'].append(dict(
                tipo='pin', texto=nomes[ident], cor='#087F78' if ident == 'r1' else '#6346A5',
                ancoras=[dict(peca=ident, ponto=[0, 0, 16])],
                dx=0, dy=116 if ident == 'r2' else -110, etapas=[int(medir)]))
    return figura(desenho, 'Fonte de 5 V'), ('cena3d', dados)


def curva():
    pontos = ' '.join(f'({i/10:.1f},{4 * (1 - math.exp(-i/10)):.3f})' for i in range(51))
    return figura(r"""
\begin{tikzpicture}[x=1.5cm,y=1.1cm]
\definecolor{carga}{HTML}{087F78}
\definecolor{guia}{HTML}{7940B2}
\draw[->] (0,0) -- (5.55,0) node[right] {ms};
\draw[->] (0,0) -- (0,4.5) node[above] {$V_C$ (V)};
\draw[gray,dashed] (0,4) node[left]{5} -- (5,4);
\draw[guia,dashed,thick] (0,2.528) node[left]{$3{,}16$} -- (1,2.528) -- (1,0);
\draw[carga,line width=1.6pt] plot coordinates {""" + pontos + r"""};
\fill[guia] (1,2.528) circle (2.5pt) node[above left] {$\tau$};
\foreach \x/\t in {0/0,1/100,2/200,3/300,4/400,5/500} {\draw (\x,0) -- (\x,-0.08) node[below] {\small $\t$};}
\end{tikzpicture}""", "Carga ideal a partir de 0 V")


def aula(largura, altura):
    registros = [dict(f='nuwell/deck/1', v=3, t='Laboratório de eletrônica', sw=largura, sh=altura)]
    numero = 0

    def slide(titulo, esquerda, direita, instrucao):
        nonlocal numero
        numero += 1
        colunas = [50, 50]
        grade = dict(base='split', colunas=colunas, linhas=[1.3, 6.5, 1.6],
                     areas=[['b1', 'b1'], ['b2', 'b3'], ['b4', 'b4']])
        opcoes = dict(categoria=titulo, rodape='')
        registros.append(dict(i=f's{numero:07}', T='slide', d=opcoes, g=grade))
        for i, (tipo, dados) in enumerate([('titulo', dict(titulo=titulo)), esquerda, direita,
                                            ('texto', dict(texto=instrucao))], 1):
            registros.append(dict(i=f'b{i}', T=tipo, d=dados))

    def projetar(titulo, cena, notas=(), esquema=None):
        nonlocal numero
        numero += 1
        if notas:
            etapas = cena[1]['montagem']['etapas']
            for etapa, (nome, nota) in zip(etapas, notas, strict=True):
                etapa.update(nome=nome, nota=nota)
        pecas = [('titulo', dict(titulo=titulo)), *([esquema] if esquema else []), cena]
        blocos = [dict(i=f'b{i}', T=tipo, d=dados) for i, (tipo, dados) in enumerate(pecas, 1)]
        tela = dict(i=f's{numero:07}', T='slide', d=dict(categoria=titulo, rodape=''), blocos=blocos)
        ampliar_palco(tela)
        tela.pop('blocos')
        registros.extend([tela, *blocos])

    r1 = dict(peca='resistor', valor=1000)
    r2 = dict(peca='resistor', valor=2000)
    esquema, led = circuito([dict(peca='resistor', valor=330), dict(peca='led')])
    projetar('Onde o resistor encontra o LED?', led, [
        ('Encontre o nó', r'Aponte a ligação entre $R_1$ e o ânodo de $D_1$ na placa.'),
        ('Mude uma conexão', 'O LED continua aceso se você mover uma perna para outro furo da mesma tira?'),
    ], esquema)
    slide('A corrente muda depois do LED?',
          passos('A mesma tira mantém a conexão. Uma tira isolada abre a malha.',
                 'Considere uma queda de 2 V no LED. Sobram 3 V no resistor de 330 Ω.'),
          quiz('Qual é a corrente antes e depois do LED?', ['9,1 mA e 0 mA', '9,1 mA nos dois lados', '15,2 mA nos dois lados'], 1),
          'Justifique sua resposta pela conservação da carga.')
    esquema, placa = circuito([r1, r2])
    slide('Qual tensão aparece na junção?', esquema,
          quiz('Qual é a tensão de saída sem carga entre a junção de R1 e R2 e o negativo da fonte?',
               ['1,67 V', '2,50 V', '3,33 V'], 2),
          'Use a corrente comum aos dois resistores para prever a queda em R2.')
    projetar('Onde ligar as pontas?', placa, [
        ('Antes de medir', r'Indique os dois furos para medir a tensão em $R_2$.'),
        ('Voltímetro em paralelo', r'Ligue a ponta positiva à junção e a negativa ao retorno da fonte. Selecione a escala de $10\,\mathrm V$ em corrente contínua.'),
    ])
    projetar('Quanto marca o voltímetro?', circuito([r1, r2], True)[1], [
        ('Faça a leitura', 'Registre a posição do ponteiro em volts. Quanto ela difere da sua previsão?'),
        ('Confira as pontas', r'A tensão ideal é $V_2=5\cdot\frac{2}{3}\approx 3{,}33\,\mathrm V$. A queda de $1{,}67\,\mathrm V$ corresponde a $R_1$.'),
        ('Acrescente uma carga', r'O voltímetro já conduz uma pequena corrente. O que muda se ligarmos mais $2\,\mathrm{k}\Omega$ em paralelo com $R_2$?'),
    ])
    esquema, carga = circuito([r1, {'paralelo': [[r2], [r2]]}], True)
    projetar('Por que a saída caiu?', carga, [
        ('Confira a previsão', 'Compare a nova leitura com a anterior. Quanto a saída caiu?'),
        ('Localize o novo ramo', r'$R_2$ e $R_3$ compartilham os dois nós. Em paralelo, equivalem a $1\,\mathrm{k}\Omega$.'),
        ('Resistências iguais', r'Com dois trechos iguais, $V_2=\frac{5}{2}\,\mathrm V$. Por que a fonte continua em $5\,\mathrm V$?'),
    ], esquema)
    esquema, rc = circuito([r1, dict(peca='capacitor', valor=100)])
    projetar('Quanto tempo leva a carga?', rc, [
        ('Confira a polaridade', 'Qual terminal do capacitor está ligado ao retorno da fonte?'),
        ('Antes de ligar', r'Calcule $\tau=RC$ com $1\,\mathrm{k}\Omega$ e $100\,\mu\mathrm F$. Partindo de zero, estime $V_C(\tau)$.'),
    ], esquema)
    slide('Um τ significa carga completa?', curva(),
          passos('Leia no eixo horizontal o instante em que a curva alcança 3,16 V.',
                 'Em 100 ms a tensão alcança 63,2% do degrau de 5 V.',
                 'Em 500 ms a tensão chega a cerca de 4,97 V.'),
          'Para observar também a descarga, vamos alternar a entrada entre 0 e 5 V.')
    slide('O capacitor acompanha a onda quadrada?',
          passos('Segundo ensaio com capacitor de 1 µF e gerador de 100 Hz no lugar da fonte contínua.',
                 'Cada semiciclo dura 5 ms. Com 1 kΩ, τ vale 1 ms. Com 4,7 kΩ, vale 4,7 ms.'),
          quiz('Partindo de 0 V, quando a tensão supera 4,5 V na primeira subida?',
               ['Só com 1 kΩ', 'Só com 4,7 kΩ', 'Nos dois casos'], 0),
          'Compare o tempo disponível com τ. Anote sua previsão para cada resistência.')
    projetar('Compare os dois canais', ('cena3d', dict(cena='elx-cena-rc')))
    slide('Até onde vai a primeira subida?',
          ('equacao', dict(latex=r'V_C(t)=5\left(1-e^{-t/\tau}\right)\,\mathrm V')),
          ('tabela', dict(cabecalhos=['Resistor', 'τ', 'Pico inicial'],
                          linhas=[['1 kΩ', '1 ms', '4,97 V'], ['4,7 kΩ', '4,7 ms', '3,27 V']])),
          'O cálculo parte de 0 V e usa 5 ms de carga. Qual resistor permitiu superar 4,5 V?')
    slide('Por que o próximo pico é maior?',
          passos('Com 4,7 kΩ, a descarga também dura apenas 5 ms.',
                 'Use o mínimo de CH2 que você anotou nos ciclos seguintes.'),
          quiz('O que acontece antes da próxima subida?',
               ['O capacitor conserva parte da carga.', 'A fonte passa de 5 V.', 'A resistência diminui.'], 0),
          'Explique como a tensão inicial altera o pico seguinte.')
    return registros


def main():
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument('projeto', type=Path)
    parser.add_argument('--base', required=True, help='Revisão de nuwell.py listar')
    args = parser.parse_args()
    comando = [sys.executable, str(args.projeto / 'nuwell.py')]
    tela = json.loads(subprocess.check_output([*comando, 'monitor']))
    with tempfile.NamedTemporaryFile('w', encoding='utf-8') as arquivo:
        for item in aula(tela['largura'], tela['altura']):
            print(json.dumps(item, ensure_ascii=False), file=arquivo)
        arquivo.flush()
        subprocess.run([*comando, 'aplicar', '--arquivo', arquivo.name, '--base', args.base], check=True)


if __name__ == '__main__':
    main()
