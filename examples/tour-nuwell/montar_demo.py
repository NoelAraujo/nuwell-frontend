#!/usr/bin/env python3
"""Gera `deck.ndjson` do tour público "Tour do Nuwell: Sistema Solar".

O conteúdo é 100% autoral em pt-BR. Os números vêm da tabela compartilhada do
tema de astronomia; as quatro imagens são de domínio público da NASA e estão
creditadas em `CREDITOS.md`.

Uso:
    python3 montar_demo.py > proposta.ndjson
    cp proposta.ndjson deck.ndjson
    python3 nuwell.py --servidor http://127.0.0.1:5199 conferir --arquivo proposta.ndjson
"""
import json
import sys

RODAPE = "Tour do Nuwell · Sistema Solar"
registros = []


def slide(n, categoria, secao, grade, notas=None, **extra):
    d = {"categoria": categoria, "secao": secao, "rodape": RODAPE, **extra}
    if notas:
        d["notes"] = notas
    registros.append({"i": "s%07d" % n, "T": "slide", "d": d, "g": grade})


def bloco(i, tipo, dados, aparencia=None):
    r = {"i": i, "T": tipo, "d": dados}
    if aparencia:
        r["aparencia"] = aparencia
    registros.append(r)


def coluna(*ids, linhas=None):
    return {"base": "coluna", "colunas": [1], "linhas": linhas or [1] * len(ids),
            "areas": [[i] for i in ids], "rolagem": True}


def titulo(texto):
    bloco("titulo", "titulo", {"semSubtitulo": True, "titulo": texto})


def figura(id_, arquivo, alt, legenda, fonte):
    bloco(id_, "figura", {
        "tipo": "imagem",
        "imagem": "imagens/" + arquivo,
        "alt": alt,
        "legenda": legenda,
        "fonte": fonte,
        "estiloLegenda": "academica",
    })


registros.append({"f": "nuwell/deck/1", "v": 3, "t": "Tour do Nuwell: Sistema Solar",
                  "m": {"autor": "Equipe Nuwell",
                        "assunto": "Uma volta pelo Sol, pelos planetas e pelas leis do movimento orbital",
                        "idioma": "pt-BR"},
                  "sw": 1920, "sh": 1080, "ap": {"raio": 0.8, "espaco": 1, "margem": 4}})

# 1 — capa
slide(1, "CAPA", "Abertura",
      {"base": "center", "colunas": [1], "linhas": [1], "areas": [["capa"]]},
      "Boas-vindas. O tour apresenta o Sistema Solar e os blocos do Nuwell: texto, imagem, "
      "equação, tabela com gráfico, linha do tempo, código e quiz.",
      semRotulos=True)
bloco("capa", "dinamico", {
    "titulo": "Tour do Nuwell: Sistema Solar",
    "subtitulo": "Uma volta pelo Sol, pelos planetas e pelas leis que explicam suas órbitas",
    "estilo": "aurora", "paleta": "oceano", "velocidade": 1,
})

# 2 — roteiro + figura do Sol
slide(2, "ROTEIRO", "Abertura",
      {"base": "split", "colunas": [1.12, 0.88], "linhas": [0.18, 1],
       "areas": [["titulo", "titulo"], ["roteiro", "fig-sol"]]},
      "O roteiro mostra a ordem das paradas. A figura do Sol abre a conversa sobre escala e luz.")
titulo("O que este tour percorre")
bloco("roteiro", "lista", {"titulo": "Seis paradas", "ordenada": True, "itens": [
    "\\textbf{O Sol} e a escala do Sistema Solar",
    "\\textbf{Os planetas rochosos} e suas órbitas",
    "\\textbf{Os gigantes gasosos} e seus anéis",
    "\\textbf{A terceira lei}: período e distância",
    "\\textbf{A equação da elipse}: do tempo à posição",
    "\\textbf{Prática}: código em Python e quiz"]})
figura("fig-sol", "sol.jpg",
       "Disco solar em tons de laranja e vermelho, com detalhes brilhantes da atmosfera",
       "A atmosfera do Sol vista em luz ultravioleta extrema.",
       "Fonte: NASA/GSFC/Solar Dynamics Observatory")

# 3 — texto, caixa e figura da Terra
slide(3, "ESCALA", "1. O Sol e a escala",
      {"base": "split", "colunas": [1.15, 0.85], "linhas": [0.18, 1, 0.75],
       "areas": [["titulo", "titulo"], ["texto-escala", "fig-terra"], ["caixa-escala", "fig-terra"]]},
      "A comparação da bola de futebol ajuda a perceber quanto do Sistema Solar é espaço vazio.")
titulo("Uma distância que cabe em números")
bloco("texto-escala", "texto", {"texto":
    "A luz do Sol leva cerca de oito minutos para chegar à Terra. A distância média entre os dois "
    "corpos é de aproximadamente 1,496·10⁸ km — uma unidade astronômica (UA).\n\n"
    "Em uma escala em que o Sol tem o tamanho de uma bola de futebol, a Terra fica a cerca de "
    "24 metros e teria o tamanho de uma conta de 2 mm. Quase todo o resto é espaço vazio."})
bloco("caixa-escala", "caixa", {
    "titulo": "Regra de bolso",
    "texto": "A UA é a régua do Sistema Solar. Os planetas desta tabela vão de 0,387 UA a "
             "9,537 UA; os corpos mais distantes conhecidos chegam a dezenas ou centenas de UA.",
    "estilo": "exemplo", "visual": "sublinhado"})
figura("fig-terra", "terra.jpg",
       "Planeta Terra visto do espaço, com oceanos azuis, continentes e nuvens brancas",
       "A Terra é o terceiro planeta a contar do Sol.",
       "Fonte: NASA")

# 4 — equação da terceira lei + citação
slide(4, "MOVIMENTO", "2. Leis do movimento",
      coluna("titulo", "lei-tres", "citacao-lei", linhas=[0.22, 1, 0.7]),
      "A equação vale para o movimento orbital em torno do Sol, com T em anos e a em UA.")
titulo("A terceira lei do movimento planetário")
bloco("lei-tres", "equacao", {
    "latex": "T^{2} = a^{3}",
    "legenda": "Com o período $T$ em anos e a distância média $a$ em unidades astronômicas. "
               "Dobrar a distância multiplica o período por cerca de $2{,}8$."})
bloco("citacao-lei", "citacao", {
    "texto": "Quando a distância cresce, o período cresce mais rápido ainda: a órbita fica maior "
             "e o planeta passa mais tempo para completá-la.",
    "fonte": "Síntese do tour"})

# 5 — tabela de planetas com gráfico + indicadores
slide(5, "DADOS", "2. Leis do movimento",
      {"base": "columns", "colunas": [1.5, 1], "linhas": [0.2, 1, 1],
       "areas": [["titulo", "titulo"], ["tab-planetas", "ind-ua"], ["tab-planetas", "ind-sol"]]},
      "Os valores da tabela são os mesmos usados em todos os exemplos do tema. O gráfico usa a "
      "coluna do período orbital.")
titulo("Seis planetas em números")
bloco("tab-planetas", "tabela", {
    "cabecalhos": ["Planeta", "a (UA)", "Período (anos)", "Excentricidade", "Raio (km)", "Massa (10²⁴ kg)"],
    "linhas": [
        ["Mercúrio", "0,387", "0,241", "0,206", "2440", "0,330"],
        ["Vênus", "0,723", "0,615", "0,007", "6052", "4,87"],
        ["Terra", "1,000", "1,000", "0,017", "6371", "5,97"],
        ["Marte", "1,524", "1,881", "0,093", "3390", "0,642"],
        ["Júpiter", "5,203", "11,86", "0,049", "69911", "1898"],
        ["Saturno", "9,537", "29,45", "0,057", "58232", "568"],
    ],
    "estilo": {"compacta": True},
    "grafico": {"tipo": "barras", "ativo": True, "visao": "ambos", "colunaX": 0,
                "series": [2], "serie": 2, "titulo": "Período orbital (anos)",
                "legenda": False, "mostrarValores": True, "proporcaoPainel": 46}})
bloco("ind-ua", "indicador", {
    "valor": "1,496·10⁸", "unidade": " km", "legenda": "uma unidade astronômica (UA)"})
bloco("ind-sol", "indicador", {
    "valor": "1,989·10³⁰", "unidade": " kg", "legenda": "massa do Sol"})

# 6 — equação da elipse + caixa
slide(6, "ÓRBITAS", "3. A forma das órbitas",
      coluna("titulo", "eq-orbita", "caixa-orbita", linhas=[0.22, 1, 0.75]),
      "A equação é implícita: na prática, o valor de E é obtido por aproximações sucessivas.")
titulo("Do tempo à posição na elipse")
bloco("eq-orbita", "equacao", {
    "latex": "M = E - e\\,\\sin E",
    "legenda": "A anomalia média $M$ cresce com o tempo. A anomalia excêntrica $E$ dá a posição "
               "na elipse de excentricidade $e$; a diferença entre as duas é o que a equação resolve."})
bloco("caixa-orbita", "caixa", {
    "titulo": "Por que resolver essa equação?",
    "texto": "A relação é implícita: $E$ aparece dos dois lados. Resolvemos por aproximações "
             "sucessivas até que $E - e\\,\\sin E$ fique suficientemente próximo de $M$. "
             "Com $e = 0$ a órbita é circular e $E = M$.",
    "estilo": "exemplo", "visual": "sublinhado"})

# 7 — linha do tempo de missões, sem nomes de veículos
slide(7, "EXPLORAÇÃO", "4. Exploração",
      coluna("titulo", "linha-missoes", linhas=[0.22, 1]),
      "Os marcos são descritos pelo feito, sem nomes de veículos ou programas.")
titulo("Cinco marcos da exploração planetária")
bloco("linha-missoes", "timeline", {
    "eventos": [
        {"quando": "1962", "titulo": "Primeiro sobrevoo de Vênus",
         "texto": "Uma sonda passa a algumas dezenas de milhares de quilômetros do planeta e confirma que a superfície é muito quente."},
        {"quando": "1976", "titulo": "Primeiro pouso em Marte",
         "texto": "Duas naves gêmeas descem em segurança e enviam as primeiras fotos do solo marciano."},
        {"quando": "1979", "titulo": "Sobrevoos de Júpiter",
         "texto": "Duas sondas cruzam o cinturão de asteroides e revelam anéis finos e tempestades no maior planeta."},
        {"quando": "2004", "titulo": "Órbita em Saturno",
         "texto": "Uma sonda entra em órbita e passa mais de uma década estudando anéis, luas e atmosfera."},
        {"quando": "2012", "titulo": "Laboratório móvel em Marte",
         "texto": "Um veículo desce de rapel e começa a analisar rochas em busca de sinais de ambientes antigos."},
    ],
    "marcador": "losango"})

# 8 — código Python + caixa
slide(8, "CÓDIGO", "5. Prática",
      coluna("titulo", "cod-periodos", "caixa-periodos", linhas=[0.22, 1.35, 0.65]),
      "O bloco de código aceita destaque de linhas e execução quando a linguagem permite.")
titulo("Calcular períodos com uma potência")
bloco("cod-periodos", "codigo", {
    "linguagem": "python", "titulo": "periodos.py", "numeracao": True,
    "linhasDestacadas": [12, 13],
    "codigo": "# Terceira lei: T = a ** 1.5 (T em anos, a em UA)\n"
              "planetas = {\n"
              "    \"Mercúrio\": 0.387,\n"
              "    \"Vênus\": 0.723,\n"
              "    \"Terra\": 1.000,\n"
              "    \"Marte\": 1.524,\n"
              "    \"Júpiter\": 5.203,\n"
              "    \"Saturno\": 9.537,\n"
              "}\n\n"
              "for nome, a in planetas.items():\n"
              "    T = a ** 1.5\n"
              "    print(f\"{nome:9s} a={a:5.3f} UA  T={T:6.2f} anos\")\n"})
bloco("caixa-periodos", "caixa", {
    "titulo": "Confira os valores",
    "texto": "Marte: $1{,}524^{1{,}5} \\approx 1{,}88$ anos. Saturno: $9{,}537^{1{,}5} "
             "\\approx 29{,}45$ anos. Os valores arredondados coincidem com a tabela do slide 5.",
    "estilo": "exemplo"})

# 9 — dois gigantes gasosos com figuras
slide(9, "GIGANTES", "6. Os gigantes",
      {"base": "split", "colunas": [1, 1], "linhas": [0.2, 1],
       "areas": [["titulo", "titulo"], ["fig-jupiter", "fig-saturno"]]},
      "Compare as faixas de nuvens de Júpiter com os anéis de Saturno. As duas imagens são da NASA.")
titulo("Dois mundos de gás e nuvens")
figura("fig-jupiter", "jupiter.jpg",
       "Faixas de nuvens em tons de marrom e creme, com uma grande mancha oval avermelhada",
       "A Grande Mancha Vermelha é uma tempestade maior que a Terra.",
       "Fonte: NASA/JPL-Caltech/SwRI/MSSS")
figura("fig-saturno", "saturno.jpg",
       "Planeta Saturno com anéis finos e a sombra do planeta projetada sobre eles",
       "Os anéis são formados por gelo e rocha, de grãos a blocos de vários metros.",
       "Fonte: NASA/JPL/Space Science Institute")

# 10 — quiz
slide(10, "CHECAGEM", "7. Prática",
      coluna("titulo", "quiz-planetas", linhas=[0.22, 1.5]),
      "Peça à turma para justificar a ordem usando as distâncias da tabela.")
titulo("Quiz: a ordem a partir do Sol")
bloco("quiz-planetas", "atividade", {
    "modalidade": "quiz", "titulo": "Ordem dos planetas",
    "pergunta": "Qual sequência começa no planeta mais próximo do Sol e termina em Saturno?",
    "opcoes": [
        "Mercúrio, Vênus, Terra, Marte, Júpiter, Saturno",
        "Vênus, Mercúrio, Terra, Marte, Saturno, Júpiter",
        "Mercúrio, Terra, Vênus, Marte, Júpiter, Saturno",
        "Terra, Mercúrio, Vênus, Marte, Saturno, Júpiter",
    ],
    "indiceCorreto": 0})

# 11 — encerramento
slide(11, "ENCERRAMENTO", "Fechamento",
      coluna("titulo", "texto-fim", "caixa-fim", linhas=[0.22, 1, 0.75]),
      "Feche o tour convidando a turma a editar a tabela e executar o código.")
titulo("Continue a viagem")
bloco("texto-fim", "texto", {"texto":
    "Este tour usou apenas texto autoral e dados astronômicos públicos. Os números da tabela, "
    "as duas equações e o código em Python formam um kit para adaptar a sua aula.\n\n"
    "As imagens são de domínio público da NASA e estão creditadas em CREDITOS.md. "
    "Nenhuma delas sugere endosso da agência."})
bloco("caixa-fim", "caixa", {
    "titulo": "Para experimentar",
    "texto": "Abra o editor, altere uma célula da tabela e veja o gráfico se refazer. "
             "Depois, execute o código do slide 8 e compare os períodos calculados com os "
             "valores observados.",
    "estilo": "exemplo"})

sys.stdout.write("".join(json.dumps(r, ensure_ascii=False, separators=(",", ":")) + "\n"
                         for r in registros))
