#!/usr/bin/env python3
"""Edite o deck desta pasta usando a validação e as revisões do Nuwell local.

Por padrão tudo roda OFFLINE, direto no disco. Com --servidor URL (ou NUWELL_URL),
a validação e a gravação passam pelo editor; se o servidor falhar, o comando falha.

A validação offline lê `deck.schema.json` (gerado do codec do editor) e acrescenta
as regras que o schema não expressa. Campo novo do editor entra pelo schema.
"""

import argparse
import contextlib
import hashlib
import json
import math
import os
from pathlib import Path
import re
import stat
import sys
import tempfile
from urllib.error import HTTPError, URLError
from urllib.parse import quote
from urllib.request import Request, urlopen

PASTA = Path(__file__).resolve().parent
DECK = PASTA / "deck.ndjson"
ESQUEMA = PASTA / "deck.schema.json"
TRAVA = PASTA / ".deck.lock"
# Versão mínima das marcas `x-nuwell-*` que a validação offline precisa no schema.
VERSAO_DO_ESQUEMA_OFFLINE = 1
MAX_BYTES = 8 * 1024 * 1024
FORMATO = "nuwell/deck/1"
VERSAO = 3


def falhar(mensagem):
    raise ValueError(mensagem)


def ler_texto(arquivo):
    dados = Path(arquivo).read_bytes()
    if len(dados) > MAX_BYTES:
        falhar("O arquivo excede 8 MB.")
    return dados.decode("utf-8")


def ler_json(texto):
    return json.loads(texto, parse_constant=lambda valor: falhar("Número JSON inválido: " + valor))


def revisao(texto):
    return hashlib.sha256(texto.encode("utf-8")).hexdigest()


def separar_linhas(texto):
    partes = texto.split("\n")
    linhas = [parte + "\n" for parte in partes[:-1]]
    return linhas + [partes[-1]] if partes[-1] else linhas


def registros(texto):
    linhas = separar_linhas(texto)
    itens = []
    for indice, linha in enumerate(linhas):
        if not linha.strip():
            if any(resto.strip() for resto in linhas[indice + 1:]):
                falhar("Linha em branco no meio do deck.")
            continue
        item = ler_json(linha.lstrip("\ufeff") if indice == 0 else linha)
        if not isinstance(item, dict):
            falhar("Cada linha deve ser um objeto JSON.")
        itens.append((indice, item))
    if not itens or itens[0][1].get("f") != FORMATO:
        falhar("Cabeçalho Nuwell ausente ou inválido.")
    versao = itens[0][1].get("v")
    if type(versao) is not int or versao != VERSAO:
        falhar(f"Cabeçalho exige v{VERSAO}; o deck declara {json.dumps(versao)}. "
               f"Migre o deck para v{VERSAO} no editor antes de usar este script.")
    return linhas, itens


def selecionar(itens, slide_id, bloco_id=None):
    atual = None
    for indice, item in itens[1:]:
        if item.get("T") == "slide":
            atual = item.get("i")
            if atual == slide_id and bloco_id is None:
                return indice, item
        elif atual == slide_id and item.get("i") == bloco_id:
            return indice, item
    falhar("Slide ou bloco não encontrado. Use listar para conferir os IDs.")


def pedido(servidor, caminho, dados=None, metodo=None):
    corpo = None if dados is None else json.dumps(dados, ensure_ascii=False, allow_nan=False).encode("utf-8")
    req = Request(servidor.rstrip("/") + caminho, data=corpo, method=metodo,
                  headers={"Content-Type": "application/json"})
    try:
        with urlopen(req, timeout=20) as resposta:
            return ler_json(resposta.read().decode("utf-8"))
    except HTTPError as erro:
        try:
            detalhe = ler_json(erro.read().decode("utf-8")).get("erro", str(erro))
        except (ValueError, UnicodeError):
            detalhe = str(erro)
        falhar("HTTP %s: %s" % (erro.code, detalhe))
    except URLError as erro:
        falhar("O servidor %s não respondeu (%s). Abra o Nuwell local, ou retire --servidor/NUWELL_URL para gravar offline."
               % (servidor, erro.reason))


def gravar_atomico(destino, texto, modo, antes_de_trocar=None):
    """Temporário na mesma pasta, fsync e rename: o leitor vê o arquivo antigo ou o novo."""
    temporario = None
    try:
        with tempfile.NamedTemporaryFile(mode="wb", dir=destino.parent, prefix=".deck-tmp-", delete=False) as arquivo:
            temporario = arquivo.name
            arquivo.write(texto.encode("utf-8"))
            arquivo.flush()
            os.fsync(arquivo.fileno())
        os.chmod(temporario, modo)
        if antes_de_trocar:
            antes_de_trocar()
        os.replace(temporario, destino)
        temporario = None
        if os.name == "posix":
            pasta = os.open(destino.parent, os.O_RDONLY)
            try:
                os.fsync(pasta)
            finally:
                os.close(pasta)
    finally:
        if temporario and os.path.exists(temporario):
            os.unlink(temporario)


def backup(texto):
    gravar_atomico(Path(str(DECK) + ".backup"), texto, stat.S_IMODE(os.stat(DECK).st_mode))


@contextlib.contextmanager
def trava():
    """Serializa duas execuções do script. O editor não usa esta trava: contra ele vale a revisão."""
    with open(TRAVA, "a+b") as arquivo:
        if os.name == "nt":
            import msvcrt
            arquivo.seek(0)
            msvcrt.locking(arquivo.fileno(), msvcrt.LK_LOCK, 1)
            try:
                yield
            finally:
                arquivo.seek(0)
                msvcrt.locking(arquivo.fileno(), msvcrt.LK_UNLCK, 1)
        else:
            import fcntl
            fcntl.flock(arquivo.fileno(), fcntl.LOCK_EX)
            yield


def gravar_offline(proposto, base):
    destino = Path(os.path.realpath(DECK))
    with trava():
        def conferir_revisao():
            if revisao(ler_texto(destino)) != base:
                falhar("A revisão mudou. Leia o deck atual antes de preparar outra alteração.")
        atual = ler_texto(destino)
        conferir_revisao()
        backup(atual)
        gravar_atomico(destino, proposto, stat.S_IMODE(os.stat(destino).st_mode), conferir_revisao)
    return revisao(proposto)


# --- Validação offline ------------------------------------------------------
# 1. `deck.schema.json` cobre forma, tipos, enums, limites e campos desconhecidos.
# 2. As funções abaixo cobrem o que o schema não expressa (src/lib/deck/ndjson.ts,
#    `parsear` e `validar`, e os `validarDados*` dos blocos).
# scripts/nuwell-offline.test.mjs compara as duas validações por mutação.

CHAVES_DO_ESQUEMA = {
    "$schema", "$id", "$defs", "$ref", "$comment", "title", "description", "type", "required",
    "properties", "additionalProperties", "dependentRequired", "enum", "const", "pattern",
    "minLength", "maxLength", "minimum", "maximum", "exclusiveMinimum", "items", "prefixItems",
    "minItems", "maxItems", "uniqueItems", "oneOf", "anyOf", "allOf", "if", "then",
}


def eh_numero(valor):
    return isinstance(valor, (int, float)) and not isinstance(valor, bool)


def eh_inteiro(valor):
    return eh_numero(valor) and (isinstance(valor, int) or valor.is_integer())


TIPOS_JSON = {
    "object": lambda v: isinstance(v, dict),
    "array": lambda v: isinstance(v, list),
    "string": lambda v: isinstance(v, str),
    "boolean": lambda v: isinstance(v, bool),
    "number": eh_numero,
    "integer": eh_inteiro,
    "null": lambda v: v is None,
}
NOMES_DOS_TIPOS = {"object": "um objeto", "array": "uma lista", "string": "texto", "boolean": "booleano",
                   "number": "número", "integer": "número inteiro", "null": "null"}


def regex_do_esquema(padrao):
    """`$` do JavaScript é o fim do texto; o do Python também aceitaria antes de um \n final."""
    saida, na_classe, indice = [], False, 0
    while indice < len(padrao):
        letra = padrao[indice]
        if letra == "\\":
            par = padrao[indice:indice + 2]
            # `\d` do JavaScript é só ASCII.
            saida.append(("0-9" if na_classe else "[0-9]") if par == "\\d" else par)
            indice += 2
            continue
        if letra == "[":
            na_classe = True
        elif letra == "]":
            na_classe = False
        saida.append("\\Z" if letra == "$" and not na_classe else letra)
        indice += 1
    return "".join(saida)


def mesmo_valor(a, b):
    return isinstance(a, bool) == isinstance(b, bool) and a == b


def erro_do_esquema(valor, regra, raiz, caminho):
    """Primeiro problema de `valor` segundo o subconjunto de JSON Schema usado, ou None."""
    estranhas = [chave for chave in regra if chave not in CHAVES_DO_ESQUEMA and not chave.startswith("x-")]
    if estranhas:
        falhar("deck.schema.json usa \"%s\", que este nuwell.py não sabe conferir. Atualize o nuwell.py "
               "ou use --servidor URL." % estranhas[0])
    if "$id" in regra:  # um subesquema com $id próprio resolve os $ref a partir de si
        raiz = regra
    if "$ref" in regra:
        alvo = raiz
        for parte in regra["$ref"].lstrip("#/").split("/"):
            alvo = alvo[parte]
        erro = erro_do_esquema(valor, alvo, raiz, caminho)
        if erro:
            return erro
    tipo = regra.get("type")
    if tipo and not TIPOS_JSON[tipo](valor):
        return "%s precisa ser %s." % (caminho, NOMES_DOS_TIPOS[tipo])
    if "const" in regra and not mesmo_valor(valor, regra["const"]):
        return "%s precisa ser %s." % (caminho, json.dumps(regra["const"], ensure_ascii=False))
    if "enum" in regra and not any(mesmo_valor(valor, item) for item in regra["enum"]):
        return "%s precisa ser um de: %s." % (caminho, ", ".join(json.dumps(v, ensure_ascii=False) for v in regra["enum"]))
    if isinstance(valor, str):
        if "minLength" in regra and len(valor) < regra["minLength"]:
            return "%s precisa ter ao menos %d caracteres." % (caminho, regra["minLength"])
        if "maxLength" in regra and len(valor) > regra["maxLength"]:
            return "%s aceita no máximo %d caracteres." % (caminho, regra["maxLength"])
        if "pattern" in regra and not re.search(regex_do_esquema(regra["pattern"]), valor):
            return "%s está fora do formato aceito." % caminho
    if eh_numero(valor):
        if "minimum" in regra and valor < regra["minimum"]:
            return "%s precisa ser no mínimo %s." % (caminho, regra["minimum"])
        if "maximum" in regra and valor > regra["maximum"]:
            return "%s precisa ser no máximo %s." % (caminho, regra["maximum"])
        if "exclusiveMinimum" in regra and valor <= regra["exclusiveMinimum"]:
            return "%s precisa ser maior que %s." % (caminho, regra["exclusiveMinimum"])
    if isinstance(valor, list):
        if "minItems" in regra and len(valor) < regra["minItems"]:
            return "%s precisa ter ao menos %d itens." % (caminho, regra["minItems"])
        if "maxItems" in regra and len(valor) > regra["maxItems"]:
            return "%s aceita no máximo %d itens." % (caminho, regra["maxItems"])
        if regra.get("uniqueItems") and len({json.dumps(v, sort_keys=True) for v in valor}) != len(valor):
            return "%s não pode repetir itens." % caminho
        prefixo = regra.get("prefixItems", [])
        for indice, item in enumerate(valor):
            sub = prefixo[indice] if indice < len(prefixo) else regra.get("items")
            if sub is not None:
                erro = erro_do_esquema(item, sub, raiz, "%s[%d]" % (caminho, indice))
                if erro:
                    return erro
    if isinstance(valor, dict):
        for campo in regra.get("required", []):
            if campo not in valor:
                return "falta o campo %s.%s." % (caminho, campo)
        for campo, exigidos in regra.get("dependentRequired", {}).items():
            if campo in valor and any(outro not in valor for outro in exigidos):
                return "%s.%s exige também: %s." % (caminho, campo, ", ".join(exigidos))
        propriedades = regra.get("properties", {})
        extras = regra.get("additionalProperties", True)
        for campo, item in valor.items():
            sub = propriedades.get(campo)
            if sub is None:
                if extras is False:
                    return "campo desconhecido: %s.%s." % (caminho, campo)
                sub = extras if isinstance(extras, dict) else None
            if sub is not None:
                erro = erro_do_esquema(item, sub, raiz, "%s.%s" % (caminho, campo))
                if erro:
                    return erro
    if "oneOf" in regra:
        erros = [erro_do_esquema(valor, sub, raiz, caminho) for sub in regra["oneOf"]]
        if erros.count(None) != 1:
            # A mensagem mais comprida costuma ser a da alternativa que foi mais fundo.
            detalhes = [e for e in erros if e]
            return max(detalhes, key=len) if None not in erros else "%s combina com mais de uma forma aceita." % caminho
    if "anyOf" in regra:
        erros = [erro_do_esquema(valor, sub, raiz, caminho) for sub in regra["anyOf"]]
        if None not in erros:
            return max(erros, key=len)
    for sub in regra.get("allOf", []):
        erro = erro_do_esquema(valor, sub, raiz, caminho)
        if erro:
            return erro
    if "if" in regra and erro_do_esquema(valor, regra["if"], raiz, caminho) is None and "then" in regra:
        return erro_do_esquema(valor, regra["then"], raiz, caminho)
    return None


def carregar_esquema():
    try:
        esquema = ler_json(ler_texto(ESQUEMA))
    except FileNotFoundError:
        falhar("deck.schema.json não está ao lado do nuwell.py; sem ele não há validação offline.")
    if esquema.get("x-nuwell-offline", 0) < VERSAO_DO_ESQUEMA_OFFLINE:
        falhar("deck.schema.json é antigo demais para validar offline. Atualize o pacote da apresentação "
               "(nuwell.py e deck.schema.json juntos) ou use --servidor URL.")
    por_tipo = {}
    for ramo in esquema["oneOf"]:
        tipo = ramo.get("properties", {}).get("T", {}).get("const")
        por_tipo[tipo] = ramo  # None é o cabeçalho
    return esquema, por_tipo


def conferir_valores(valor, caminho, profundidade=0):
    """Número infinito (1e999) e surrogate solto passam pelo json do Python e quebrariam o editor."""
    if profundidade > 100:
        return "%s tem aninhamento demais." % caminho
    if isinstance(valor, float) and not math.isfinite(valor):
        return "%s precisa ser um número finito." % caminho
    if isinstance(valor, str) and any("\ud800" <= letra <= "\udfff" for letra in valor):
        return "%s contém surrogate isolado." % caminho
    if isinstance(valor, (dict, list)):
        pares = valor.items() if isinstance(valor, dict) else enumerate(valor)
        for chave, item in pares:
            erro = conferir_valores(item, "%s.%s" % (caminho, chave), profundidade + 1)
            if erro:
                return erro
    return None


def erro_da_grade(grade, blocos):
    colunas, linhas, areas = grade["colunas"], grade["linhas"], grade["areas"]
    if len(areas) != len(linhas):
        return "g.areas tem %d linhas, mas g.linhas tem %d." % (len(areas), len(linhas))
    for indice, linha in enumerate(areas):
        if len(linha) != len(colunas):
            return "g.areas[%d] tem %d nomes; são %d colunas." % (indice, len(linha), len(colunas))
    caixas = {}
    for l, linha in enumerate(areas):
        for c, nome in enumerate(linha):
            if nome != ".":
                caixa = caixas.setdefault(nome, [c, c + 1, l, l + 1])
                caixa[0], caixa[1] = min(caixa[0], c), max(caixa[1], c + 1)
                caixa[2], caixa[3] = min(caixa[2], l), max(caixa[3], l + 1)
    for nome, (c0, c1, l0, l1) in caixas.items():
        if any(areas[l][c] != nome for l in range(l0, l1) for c in range(c0, c1)):
            return "g.areas: o bloco \"%s\" não forma um retângulo." % nome
        if nome not in blocos:
            return "g.areas usa \"%s\", que não é bloco deste slide." % nome
    vagas = grade.get("vagas", [])
    for i, vaga in enumerate(vagas):
        if len(vaga) != 4 or vaga["c1"] <= vaga["c0"] or vaga["l1"] <= vaga["l0"] \
                or vaga["c1"] > len(colunas) or vaga["l1"] > len(linhas):
            return "g.vagas[%d] fica fora da grade." % i
        if any(areas[int(l)][int(c)] != "." for l in range(int(vaga["l0"]), int(vaga["l1"]))
               for c in range(int(vaga["c0"]), int(vaga["c1"]))):
            return "g.vagas[%d] cobre uma célula ocupada." % i
        if any(o["c0"] < vaga["c1"] and vaga["c0"] < o["c1"] and o["l0"] < vaga["l1"] and vaga["l0"] < o["l1"]
               for o in vagas[:i]):
            return "g.vagas[%d] se sobrepõe a outra." % i
    if vagas and grade.get("rolagem"):
        return "g.vagas: grade com rolagem não tem áreas reservadas."
    return None


def profundidade_dos_itens(itens, nivel=0):
    return nivel > 16 or any(profundidade_dos_itens(i["filhos"], nivel + 1) for i in itens if "filhos" in i)


def erro_atividade(d, ident):
    modalidade = d.get("modalidade")
    if ident in d.get("referencias", []):
        return "d.referencias não pode referenciar o próprio bloco."
    if modalidade in ("quiz", "votacao"):
        if "opcoes" not in d:
            return "falta o campo d.opcoes."
        if modalidade == "quiz" and not 0 <= d.get("indiceCorreto", -1) < len(d["opcoes"]):
            return "d.indiceCorreto precisa ser um índice de d.opcoes."
        proibidos = ["permiteTexto", "permiteImagem", "maxCaracteres", "gabarito"] + (["indiceCorreto"] if modalidade == "votacao" else [])
    elif modalidade == "sequencia-grafo":
        proibidos = ["opcoes", "indiceCorreto", "permiteTexto", "permiteImagem", "maxCaracteres"]
    else:
        proibidos = ["opcoes", "indiceCorreto", "gabarito"]
        if d.get("permiteTexto") is False and d.get("permiteImagem") is not True:
            return "d precisa permitir texto ou imagem."
    for campo in proibidos:
        if campo in d:
            return "d.%s não existe na modalidade %s." % (campo, modalidade)
    return None


def erro_figura_modelo(modelo):
    camera = modelo["camera"]
    direcao = [a - p for a, p in zip(camera["alvo"], camera["posicao"])]
    cima = camera["cima"]
    cruz = [direcao[1] * cima[2] - direcao[2] * cima[1], direcao[2] * cima[0] - direcao[0] * cima[2],
            direcao[0] * cima[1] - direcao[1] * cima[0]]
    if any(math.hypot(*v) < 1e-8 for v in (direcao, cima, cruz)):
        return "d.figuraModelo.camera não define uma vista válida."
    ids, total = set(), 0
    for indice, elemento in enumerate(modelo["elementos"]):
        onde = "d.figuraModelo.elementos[%d]" % indice
        if elemento["id"] in ids:
            return onde + ".id está repetido."
        ids.add(elemento["id"])
        origem = elemento.get("origem")
        if origem and origem[1] < origem[0]:
            return onde + ".origem está invertida."
        if elemento["tipo"] == "traco":
            pontos = [p for trecho in elemento["trechos"] for p in trecho["pontos"]]
            total += len(pontos)
        else:
            pontos = [elemento["pos"]] if "pos" in elemento else []
        if modelo["dimensao"] == 2:
            if elemento["tipo"] == "esfera":
                return onde + ": esferas exigem uma figura 3D."
            if any(abs(p[2]) > 1e-8 for p in pontos + ([elemento["desloc"]] if "desloc" in elemento else [])):
                return onde + ": geometria 2D precisa ficar em z=0."
    if total > 10000:
        return "d.figuraModelo passa do limite total de pontos."
    return None


def alvos_conhecidos(texto):
    """Alvos de anotação que o editor já tinha aceitado no deck atual."""
    conhecidos = set()
    for _, item in registros(texto)[1][1:]:
        try:
            for alvo in item["d"]["anotacoesEquacao"]["alvos"]:
                conhecidos.add(chave_do_alvo(item["d"].get("latex", ""), alvo))
        except (KeyError, TypeError):
            continue
    return conhecidos


def chave_do_alvo(latex, alvo):
    return json.dumps([latex, alvo.get("seletor")], sort_keys=True)


def erro_anotacoes(documento, latex, conhecidos, pendencias):
    ids, alvos = set(), {}
    for indice, alvo in enumerate(documento["alvos"]):
        onde = "d.anotacoesEquacao.alvos[%d]" % indice
        if alvo["id"] in ids:
            return onde + ".id está repetido."
        ids.add(alvo["id"])
        alvos[alvo["id"]] = alvo
    for indice, alvo in enumerate(documento["alvos"]):
        onde = "d.anotacoesEquacao.alvos[%d].seletor" % indice
        seletor = alvo.get("seletor")
        if seletor is None:
            return "falta o campo %s." % onde
        tipo = seletor["tipo"]
        if tipo == "pendente":
            if not seletor["motivo"].strip():
                return onde + ".motivo precisa ter texto."
            continue
        if tipo in ("trecho", "matriz"):
            inicio, fim = int(seletor["inicio"]), int(seletor["fim"])
            if not 0 <= inicio < fim <= len(latex):
                return onde + ": inicio/fim fora do latex."
            if latex[inicio:fim] != seletor["latex"]:
                return onde + ".latex não corresponde ao intervalo inicio/fim da fonte."
        else:
            matriz = alvos.get(seletor["matriz"])
            if not matriz or matriz.get("seletor", {}).get("tipo") != "matriz":
                return onde + ".matriz precisa referenciar um alvo do tipo matriz."
            if any(not eixo[0] < eixo[1] for eixo in (seletor["linhas"], seletor["colunas"])):
                return onde + ": intervalo de linhas ou colunas inválido."
        if conhecidos is not None and chave_do_alvo(latex, alvo) not in conhecidos:
            pendencias.append(onde)
    for grupo in ("comentarios", "marcas"):
        for indice, item in enumerate(documento.get(grupo, [])):
            onde = "d.anotacoesEquacao.%s[%d]" % (grupo, indice)
            if item["id"] in ids:
                return onde + ".id está repetido."
            ids.add(item["id"])
            if item["alvo"] not in alvos:
                return onde + ".alvo não referencia um alvo existente."
            if item.get("tipo") == "rotulo" and not item.get("rotulo", "").strip():
                return onde + ".rotulo é obrigatório."
    return None


def erro_formas(d):
    """Referências entre elementos e índices de passo do bloco formas."""
    passos, ids, formas = d.get("passos", 1), set(), set()
    for campo in ("formas", "ligacoes"):
        for indice, item in enumerate(d.get(campo, [])):
            onde = "d.%s[%d]" % (campo, indice)
            if item["id"] in ids:
                return "%s.id repetido." % onde
            ids.add(item["id"])
            if campo == "formas":
                formas.add(item["id"])
                base = item.get("base", {})
                if base.get("forma") == "livre" and "desenho" not in base:
                    return "%s: desenho livre precisa de desenho." % onde
            elif item["de"] not in formas or item["para"] not in formas:
                return '%s: "de" e "para" precisam apontar para formas existentes.' % onde
            if item.get("nasce", 0) >= passos:
                return "%s.nasce fora dos passos." % onde
            for chave in item.get("mud", {}):
                if not re.fullmatch(r"[1-9][0-9]?", chave) or int(chave) >= passos:
                    return '%s.mud: passo "%s" inválido.' % (onde, chave)
    return None


def valores_de_cena3d_validos(mapa):
    """Mesma regra de `ehMapaDeValores` em blocos/cena3d/modelo.ts."""
    return isinstance(mapa, dict) and all(
        isinstance(v, (bool, str)) and (not isinstance(v, str) or len(v.encode("utf-16-le")) <= 2 * 4000)
        or (isinstance(v, (int, float)) and not isinstance(v, bool))
        for v in mapa.values()
    )


def erro_montagem_cena3d(montagem):
    onde = "d.montagem"
    pecas, marcas, etapas = montagem["pecas"], montagem["marcas"], montagem["etapas"]
    ids = {p["id"] for p in pecas}
    if len(ids) != len(pecas):
        return onde + ".pecas repete um id."
    if not etapas:
        return onde + ".etapas precisa ter pelo menos uma etapa."
    for i, marca in enumerate(marcas):
        ancoras = marca["ancoras"]
        if len(ancoras) < (1 if marca["tipo"] == "pin" else 2):
            return "%s.marcas[%d] tem poucas âncoras." % (onde, i)
        if any(a["peca"] not in ids or len(a["ponto"]) != 3 for a in ancoras):
            return "%s.marcas[%d] tem âncora inválida." % (onde, i)
        campos_do_fluxo = ("efeito", "largura", "densidade", "velocidade", "idaEVolta")
        if marca["tipo"] == "fluxo" and (len(ancoras) != 2 or any(campo not in marca for campo in campos_do_fluxo)):
            return "%s.marcas[%d]: fluxo incompleto." % (onde, i)
    for i, etapa in enumerate(etapas):
        params = etapa.get("params", {})
        if any(id_ not in ids for id_ in [*etapa.get("foco", []), *params]):
            return "%s.etapas[%d] cita peça inexistente." % (onde, i)
        if not all(valores_de_cena3d_validos(v) for v in params.values()):
            return "%s.etapas[%d].params tem valor inválido." % (onde, i)
    if not all(valores_de_cena3d_validos(p.get("params", {})) for p in pecas):
        return onde + ".pecas tem parâmetro inválido."
    return None


def erro_cena3d(d, cenas):
    """Regras cruzadas de blocos/cena3d/modelo.ts; `cenas` vem do schema (x-nuwell-cenas)."""
    montagem = d.get("montagem")
    if montagem:
        erro = erro_montagem_cena3d(montagem)
        if erro:
            return erro
        etapas = [e["nome"] for e in montagem["etapas"]]
    else:
        cena = d.get("cena", "")
        achada = next((c for c in cenas if c["id"] == cena), None)
        if cena and not achada:
            return 'd.cena: cena desconhecida "%s". Use cena3d --listar.' % cena
        etapas = achada["etapas"] if achada else []
    if d.get("etapa", 0) >= max(1, len(etapas)):
        return "d.etapa: a cena tem %d etapas." % len(etapas)
    return None


def erro_artigo(d):
    """Regras cruzadas de src/lib/blocos/artigo/modelo.ts."""
    paginas = d.get("paginas", [])
    ids_paginas = set()
    for i, p in enumerate(paginas):
        pid = p["id"]
        if pid in ids_paginas:
            return 'd.paginas[%d]: id repetido "%s".' % (i, pid)
        ids_paginas.add(pid)
    destaques = d.get("destaques", [])
    ids_destaques = set()
    for i, dest in enumerate(destaques):
        did = dest["id"]
        if did in ids_destaques:
            return 'd.destaques[%d]: id repetido "%s".' % (i, did)
        ids_destaques.add(did)
        if dest["pagina"] not in ids_paginas:
            return 'd.destaques[%d].pagina: página inexistente "%s".' % (i, dest["pagina"])
        area = dest["area"]
        if area["x"] + area["largura"] > 1.0001 or area["y"] + area["altura"] > 1.0001:
            return "d.destaques[%d].area: retângulo ultrapassa os limites [0, 1] da página." % i
    if d.get("passoInicial", 0) > len(destaques):
        return "d.passoInicial: passo inicial maior que a quantidade de destaques."
    return None


def erro_pos(pos):
    if not isinstance(pos, list) or len(pos) != 4:
        return "pos precisa ser uma lista de 4 números [x, y, w, h]."
    if not all(eh_numero(v) and math.isfinite(v) for v in pos):
        return "pos precisa conter 4 números finitos."
    x, y, w, h = pos
    if not (0 <= x <= 100 and 0 <= y <= 100):
        return "pos: x e y devem estar entre 0 e 100."
    if not (0 < w <= 100 and 0 < h <= 100):
        return "pos: w e h devem ser maiores que 0 e no máximo 100."
    return None


def erro_semantico(item, ramo, conhecidos, pendencias):
    """Regras de um bloco (já aprovado pelo schema) que o schema não expressa."""
    if "pos" in item:
        erro = erro_pos(item["pos"])
        if erro:
            return erro
    if "pinned" in item and not isinstance(item["pinned"], bool):
        return "pinned precisa ser booleano."
    tipo, d = item["T"], item["d"]
    if tipo == "tabela" and ("cabecalhos" in d or "linhas" in d):
        largura = len(d.get("cabecalhos", []))
        linhas = d.get("linhas", [])
        if linhas and not largura:
            return "d.linhas exige d.cabecalhos."
        for indice, linha in enumerate(linhas):
            if len(linha) != largura:
                return "d.linhas[%d] tem %d colunas; o cabeçalho tem %d." % (indice, len(linha), largura)
    if tipo == "codigo":
        total = len(d.get("codigo", "").split("\n"))
        if any(linha > total for linha in d.get("linhasDestacadas", [])):
            return "d.linhasDestacadas precisa conter inteiros entre 1 e %d." % total
    if tipo == "atividade":
        return erro_atividade(d, item["i"])
    if tipo == "timeline" and d.get("destaque", 0) > max(0, len(d.get("eventos", [])) - 1):
        return "d.destaque passa do último evento."
    if tipo == "grafos":
        vertices = d.get("vertices", [])
        ids = {v["id"] for v in vertices}
        if len(ids) != len(vertices):
            return "d.vertices repete um id."
        for campo in ("origem", "destino"):
            # Destino vazio: a busca percorre tudo.
            if campo in d and d[campo] not in (ids or {""}) and not (campo == "destino" and d[campo] == ""):
                return "d.%s aponta para um vértice inexistente." % campo
        pares = set()
        for i, aresta in enumerate(d.get("arestas", [])):
            a, b = aresta["de"], aresta["para"]
            if a == b or a not in ids or b not in ids:
                return "d.arestas[%d] tem extremos inválidos." % i
            par = (a, b) if d.get("dirigido", True) else tuple(sorted((a, b)))
            if par in pares:
                return "d.arestas[%d] repete uma ligação." % i
            pares.add(par)
    if tipo == "cena3d":
        erro = erro_cena3d(d, ramo["properties"]["d"].get("x-nuwell-cenas", []))
        if erro:
            return erro
    if tipo == "formas":
        erro = erro_formas(d)
        if erro:
            return erro
    if tipo == "titulo" and "formatacao" in d:
        return "d.formatacao é interno do editor e não vai ao arquivo."
    if tipo == "lista" and profundidade_dos_itens(d.get("estrutura", [])):
        return "d.estrutura excede 16 níveis."
    if tipo == "caixa" and any(profundidade_dos_itens(p.get("estrutura", [])) for p in d.get("conteudo", [])):
        return "d.conteudo excede 16 níveis."
    if tipo == "comparacao":
        ids = [a["id"] for a in d.get("anotacoes", [])]
        if len(set(ids)) != len(ids):
            return "d.anotacoes repete um id."
    if tipo == "dinamico":
        paletas = ramo["properties"]["d"].get("x-nuwell-paletas", {})
        nome = d.get("paleta", "aurora")
        if "cores" in d and nome != "custom":
            cores = d["cores"]
            lidas = {"fundo": cores["fundo"].lower(), "manchas": [c.lower() for c in cores["manchas"]]}
            if lidas != paletas.get(nome):
                return "d.cores diverge da paleta \"%s\"; use a paleta \"custom\" para cores próprias." % nome
    if tipo == "objeto3d":
        camera = {**ramo["properties"]["d"].get("x-nuwell-camera", {}), **d.get("camera", {})}
        if not camera["zoomMin"] <= camera["distancia"] <= camera["zoomMax"]:
            return "d.camera: é preciso zoomMin <= distancia <= zoomMax."
        ids = [r.get("id") for r in d.get("rotulos", [])]
        if len(set(ids)) != len(ids):
            return "d.rotulos repete um id."
    if tipo == "dispositivo" and "secundaria" in d.get("telas", {}) and d.get("aparelho") != "conjunto":
        return "d.telas.secundaria só é aceita no aparelho conjunto."
    if tipo == "artigo":
        return erro_artigo(d)
    if tipo == "figura":
        if len(d.get("mermaid", "").encode("utf-16-le")) > 100000:
            return "d.mermaid aceita no máximo 50000 caracteres."
        if "figuraModelo" in d:
            return erro_figura_modelo(d["figuraModelo"])
    if tipo == "equacao" and "anotacoesEquacao" in d:
        return erro_anotacoes(d["anotacoesEquacao"], d.get("latex", ""), conhecidos, pendencias)
    return None


def validar_offline(texto, conhecidos=None):
    """Valida um deck inteiro. `conhecidos` são os alvos de anotação do deck atual: alvo novo ou
    alterado é recusado, porque só o editor sabe se ele é um nó selecionável da equação.
    Sem `conhecidos` (conferir o próprio deck), os alvos não são cobrados."""
    esquema, por_tipo = carregar_esquema()
    linhas = separar_linhas(texto.lstrip("\ufeff"))
    while linhas and not linhas[-1].strip():
        linhas.pop()
    if not linhas:
        falhar("O arquivo está vazio: falta o cabeçalho.")
    itens = []
    for numero, linha in enumerate(linhas, 1):
        if not linha.strip():
            falhar("Linha %d: linha em branco no meio do arquivo." % numero)
        try:
            item = ler_json(linha)
        except (ValueError, RecursionError) as erro:
            falhar("Linha %d: não é JSON (%s)." % (numero, erro))
        if not isinstance(item, dict):
            falhar("Linha %d: cada linha precisa ser um objeto." % numero)
        itens.append(item)

    def exigir(erro, onde):
        if erro:
            falhar("%s: %s" % (onde, erro))

    cabecalho = itens[0]
    versao = cabecalho.get("v")
    if cabecalho.get("f") != FORMATO:
        falhar("Linha 1, campo f: esperava \"%s\"." % FORMATO)
    if not eh_inteiro(versao) or versao != VERSAO:
        falhar("Linha 1, campo v: só a v%d é aceita; o deck declara %s." % (VERSAO, json.dumps(versao)))
    exigir(conferir_valores(cabecalho, "cabeçalho") or erro_do_esquema(cabecalho, por_tipo[None], esquema, "cabeçalho"),
           "Linha 1")

    slides, pendencias = [], []
    for numero, item in enumerate(itens[1:], 2):
        tipo, ident = item.get("T"), item.get("i")
        if not isinstance(tipo, str) or not isinstance(ident, str) or not ident:
            falhar("Linha %d: todo item precisa dos textos \"T\" e \"i\"." % numero)
        if tipo not in por_tipo:
            falhar("Linha %d, bloco \"%s\", campo T: tipo de bloco desconhecido (\"%s\")." % (numero, ident, tipo))
        if tipo == "slide":
            onde = "Linha %d, slide %s" % (numero, ident)
            if ident == "s0000000" or any(s["i"] == ident for s in slides):
                falhar(onde + ", campo i: id de slide inválido ou repetido.")
        else:
            if not slides:
                falhar("Linha %d: bloco \"%s\" antes de qualquer slide." % (numero, ident))
            onde = "Linha %d, slide %s, bloco \"%s\"" % (numero, slides[-1]["i"], ident)
        exigir(conferir_valores(item, "item") or erro_do_esquema(item, por_tipo[tipo], esquema, "item"), onde)
        if tipo == "slide":
            dinamico = item.get("d", {}).get("fundo", {}).get("dinamico", {})
            if "cores" in dinamico and dinamico.get("paleta") != "custom":
                falhar(onde + ", campo d.fundo.dinamico: cores só é aceito com a paleta \"custom\".")
            slides.append({"i": ident, "g": item["g"], "onde": onde, "blocos": set()})
            continue
        if ident in slides[-1]["blocos"]:
            falhar(onde + ", campo i: id de bloco repetido no slide.")
        slides[-1]["blocos"].add(ident)
        exigir(erro_semantico(item, por_tipo[tipo], conhecidos, pendencias), onde)
        if pendencias:
            falhar("%s, campo %s: alvo de anotação novo ou alterado; a validação offline não confere se ele é um "
                   "nó da equação. Use --servidor URL." % (onde, pendencias[0]))
    if not slides:
        falhar("O deck precisa de ao menos um slide.")
    for slide in slides:
        exigir(erro_da_grade(slide["g"], slide["blocos"]), slide["onde"])
    return {"ok": True, "titulo": cabecalho["t"], "slides": len(slides)}


# --- Bloco de lista ---------------------------------------------------------
# Espelha src/lib/blocos/lista/opcoes.ts e src/lib/block-studio/lista/modelo.ts.

# Quando a lista pode ficar na horizontal. Mantenha igual a LIMITES_LISTA_HORIZONTAL
# em src/lib/blocos/lista/opcoes.ts (um teste do editor confere os dois).
LIMITES_LISTA_HORIZONTAL = {"caracteres_por_item": 15, "itens_minimos": 2}
NIVEL_MAXIMO_LISTA = 2
ESPACO_ITENS_PADRAO = 0.3
OPCOES_LISTA = {
    "estiloNumero": ("1.", "1)", "a)", "A.", "i."),
    "marcador": ("ponto", "traco", "seta", "check", "nenhum"),
    "tamanhoTitulo": ("menor", "igual", "maior"),
    "disposicao": ("vertical", "horizontal"),
    "separador": ("barra", "ponto", "espaco"),
    "solucoes": ("cada", "fim", "ocultas"),
}
# Valor padrão de cada opção: escolher o padrão apaga a chave, como faz o estúdio.
PADROES_LISTA = {"estiloNumero": "1.", "inicio": 1, "marcador": "ponto", "tamanhoTitulo": "maior",
                 "disposicao": "vertical", "separador": "barra", "colunas": 1, "solucoes": "cada"}
COR_CSS = re.compile(r"^(?:#(?:[0-9a-f]{3}|[0-9a-f]{4}|[0-9a-f]{6}|[0-9a-f]{8})|rgba?\([\d\s.,%]+\)|hsla?\([\d\s.,%]+\))$", re.I)
COR_HARMONIA = re.compile(r"^var\(--harmonia-(?:text|background|annotation|wheel)-[0-3]\)$")
MARCADOR_COLADO = re.compile(r"^(?:[-*+•–→✓▪◦]|\d{1,3}[.)]|[a-zA-Z][.)]|[ivxlcdmIVXLCDM]{1,6}[.)])\s+")
TERMO = re.compile(r"^\[([^\]]*)\]\s*")
SOLUCAO = re.compile(r"^>\s?")


def cor_css_ou_harmonia(valor):
    return isinstance(valor, str) and bool(COR_CSS.match(valor) or COR_HARMONIA.match(valor))


def esboco_para_linhas(texto):
    r"""Um item por linha; o recuo (tab = 4 espaços) vira nível; "- ", "1." e afins somem;
    "[Termo] texto" põe o termo antes do item (como \item[Termo] no LaTeX); uma linha
    "> resposta" (com qualquer recuo) é a solução do item de cima."""
    brutas = [linha for linha in texto.replace("\r\n", "\n").replace("\r", "\n").split("\n") if linha.strip()]
    larguras = [len(re.match(r"^[ \t]*", linha).group(0).replace("\t", "    ")) for linha in brutas]
    # Linha de solução não é item: o recuo dela não cria nível.
    degraus = sorted(set(largura for linha, largura in zip(brutas, larguras) if not SOLUCAO.match(linha.strip())))
    linhas, anterior = [], -1
    for linha, largura in zip(brutas, larguras):
        if SOLUCAO.match(linha.strip()):
            if not linhas:
                falhar("A solução \"%s\" vem antes de qualquer item; ponha-a logo abaixo do item." % linha.strip())
            if "solucao" in linhas[-1]:
                falhar("O item \"%s\" tem duas linhas de solução; use uma só." % linhas[-1]["texto"])
            linhas[-1]["solucao"] = SOLUCAO.sub("", linha.strip(), count=1).strip()
            continue
        nivel = max(0, min(degraus.index(largura), anterior + 1, NIVEL_MAXIMO_LISTA))
        anterior = nivel
        conteudo = MARCADOR_COLADO.sub("", linha.strip(), count=1).strip()
        item = {"nivel": nivel}
        termo = TERMO.match(conteudo)
        if termo:
            item["rotulo"] = termo.group(1).strip()
            conteudo = conteudo[termo.end():]
        item["texto"] = conteudo.strip()
        linhas.append(item)
    return linhas


def linhas_para_arvore(linhas, subitens_numerados=False):
    raiz, pilha = [], [(-1, None)]
    for linha in linhas:
        while pilha[-1][0] >= linha["nivel"]:
            pilha.pop()
        item = {"texto": linha["texto"]}
        if "rotulo" in linha:
            item["rotulo"] = linha["rotulo"]
        if "solucao" in linha:
            item["solucao"] = linha["solucao"]
        pai = pilha[-1][1]
        if pai is None:
            raiz.append(item)
        else:
            pai.setdefault("filhos", []).append(item)
            if subitens_numerados:
                pai["ordenadaFilhos"] = True
        pilha.append((linha["nivel"], item))
    return raiz


def tamanho_visivel(texto):
    """Como opcoes.ts: sem $, chaves, ^ e _; cada comando LaTeX conta como um caractere."""
    texto = re.sub(r"\\(?:textcolor|colorbox)\s*\{[^{}]*\}\s*\{", "{", texto)
    texto = re.sub(r"\\(?:textbf|emph|textit|underline|texttt)\s*\{", "{", texto)
    texto = re.sub(r"\\[a-zA-Z]+", "x", texto)
    texto = re.sub(r"[${}^_]", "", texto)
    return len(re.sub(r"\s+", " ", texto).strip())


def tem_solucoes(itens):
    return any((item.get("solucao") or "").strip() or tem_solucoes(item.get("filhos")) for item in itens or [])


def motivo_sem_horizontal(dados, limites=None):
    limites = limites or LIMITES_LISTA_HORIZONTAL
    itens = dados.get("estrutura") or [{"texto": texto} for texto in dados.get("itens", [])]
    if len(itens) < limites["itens_minimos"]:
        return "a horizontal precisa de pelo menos %d itens" % limites["itens_minimos"]
    if any(item.get("filhos") for item in itens):
        return "a horizontal não tem subitens"
    if dados.get("solucoes") != "ocultas" and tem_solucoes(dados.get("estrutura")):
        return "a caixa da solução fica ao lado do item; com soluções a lista fica na vertical"
    for indice, item in enumerate(itens, 1):
        texto = ((item.get("rotulo") or "") + " " + item["texto"]).strip() if item.get("rotulo") else item["texto"]
        tamanho = tamanho_visivel(texto)
        if tamanho > limites["caracteres_por_item"]:
            return "o item %d tem %d caracteres; o limite é %d" % (indice, tamanho, limites["caracteres_por_item"])
    return None


def numero_ou_falha(valor, nome, minimo, maximo, inteiro=False):
    if isinstance(valor, bool) or not isinstance(valor, (int, float)) or (inteiro and not isinstance(valor, int)) \
            or not minimo <= valor <= maximo:
        falhar("%s precisa ser %s de %s a %s." % (nome, "um inteiro" if inteiro else "um número", minimo, maximo))


def validar_lista(dados, aparencia):
    """Erros recusam (o editor recusaria também); avisos explicam o que o slide vai mostrar."""
    for campo, valores in OPCOES_LISTA.items():
        if campo in dados and dados[campo] not in valores:
            falhar("%s precisa ser um de: %s." % (campo, ", ".join(valores)))
    if "inicio" in dados:
        numero_ou_falha(dados["inicio"], "inicio", 0, 999, inteiro=True)
    if "espacoTitulo" in dados:
        numero_ou_falha(dados["espacoTitulo"], "espacoTitulo", 0, 2)
    if "colunas" in dados and dados["colunas"] not in (1, 2):
        falhar("colunas precisa ser 1 ou 2.")
    for campo in ("corMarcador",):
        if campo in dados and not cor_css_ou_harmonia(dados[campo]):
            falhar("%s precisa ser uma cor CSS (#rrggbb, rgb(), hsl()) ou token var(--harmonia-...)." % campo)
    for campo in ("corTexto", "corSecundaria"):
        if campo in aparencia and not cor_css_ou_harmonia(aparencia[campo]):
            falhar("%s precisa ser uma cor CSS ou token var(--harmonia-...)." % campo)
    if "espaco" in aparencia:
        numero_ou_falha(aparencia["espaco"], "espaco", 0, 2)
    if aparencia.get("alinhamento") not in (None, "left", "center", "right", "justify"):
        falhar("alinhamento da lista precisa ser left, center, right ou justify.")
    itens = dados.get("itens", [])
    if not isinstance(itens, list) or not all(isinstance(item, str) for item in itens):
        falhar("itens precisa ser uma lista de textos.")
    if "estrutura" in dados and [item.get("texto") for item in dados["estrutura"]] != itens:
        falhar("itens precisa repetir os textos de primeiro nível de estrutura.")
    avisos = []
    horizontal = dados.get("disposicao") == "horizontal"
    motivo = motivo_sem_horizontal(dados) if horizontal else None
    if motivo:
        avisos.append("Lista marcada como horizontal, mas o slide mostra na vertical: " + motivo + ".")
    if aparencia.get("alinhamento") == "right" and not (horizontal and not motivo) \
            and (dados.get("ordenada") or dados.get("marcador", "ponto") != "nenhum"):
        avisos.append("À direita com pontos ou números um embaixo do outro deixa os marcadores desencontrados; "
                      "o estúdio só oferece isso na horizontal ou com marcador nenhum.")
    return avisos


def montar_lista(args, dados=None, aparencia=None):
    """Aplica as opções da linha de comando sobre dados/aparência existentes (ou novos)."""
    dados = dict(dados or {"titulo": "", "itens": []})
    aparencia = dict(aparencia or {})

    def opcao(campo, valor):
        if valor is None:
            return
        if PADROES_LISTA.get(campo) == valor:
            dados.pop(campo, None)
        else:
            dados[campo] = valor

    if args.titulo is not None:
        dados["titulo"] = args.titulo
    if args.itens_arquivo is not None:
        linhas = esboco_para_linhas(ler_texto(args.itens_arquivo))
        arvore = linhas_para_arvore(linhas, args.subitens == "numeros")
        dados["itens"] = [item["texto"] for item in arvore]
        precisa = "estrutura" in dados or any(linha["nivel"] or "rotulo" in linha or "solucao" in linha for linha in linhas)
        if precisa:
            dados["estrutura"] = arvore
        else:
            dados.pop("estrutura", None)
    elif args.subitens is not None and "estrutura" in dados:
        def marcar(itens):
            for item in itens:
                if item.get("filhos"):
                    if args.subitens == "numeros":
                        item["ordenadaFilhos"] = True
                    else:
                        item.pop("ordenadaFilhos", None)
                    marcar(item["filhos"])
        marcar(dados["estrutura"])
    if args.numeros:
        dados["ordenada"] = True
    if args.pontos:
        dados.pop("ordenada", None)
    opcao("estiloNumero", args.estilo_numero)
    opcao("inicio", args.inicio)
    opcao("marcador", args.marcador)
    opcao("tamanhoTitulo", args.tamanho_titulo)
    opcao("colunas", args.colunas)
    opcao("disposicao", args.direcao)
    opcao("separador", args.separador)
    opcao("solucoes", args.solucoes)
    if args.espaco_titulo is not None:
        dados["espacoTitulo"] = args.espaco_titulo
    if args.cor_marcador is not None:
        if args.cor_marcador == "":
            dados.pop("corMarcador", None)
        else:
            dados["corMarcador"] = args.cor_marcador
    for campo, valor in (("corTexto", args.cor_texto), ("corSecundaria", args.cor_titulo)):
        if valor == "":
            aparencia.pop(campo, None)
        elif valor is not None:
            aparencia[campo] = valor
    if args.espaco_itens is not None:
        if abs(args.espaco_itens - ESPACO_ITENS_PADRAO) < 1e-9:
            aparencia.pop("espaco", None)
        else:
            aparencia["espaco"] = args.espaco_itens
    if args.alinhamento is not None:
        if args.alinhamento == "left":
            aparencia.pop("alinhamento", None)
        else:
            aparencia["alinhamento"] = args.alinhamento
    # Como o editor: valor padrão não vai para o arquivo (título vazio, lista vazia).
    if dados.get("titulo") == "":
        dados.pop("titulo")
    if dados.get("itens") == []:
        dados.pop("itens")
    avisos = validar_lista(dados, aparencia)
    if dados.get("solucoes") in ("fim", "ocultas") and not tem_solucoes(dados.get("estrutura")):
        avisos.append("--solucoes não muda nada: nenhum item tem solução (linha \"> resposta\" no esboço).")
    return dados, aparencia, avisos


def opcoes_de_lista(parser):
    parser.add_argument("--bloco", required=True, help="ID do bloco de lista ([a-z][a-z0-9-]*).")
    parser.add_argument("--slide", help="Slide do bloco. Sem ele, só imprime o registro (para montar uma proposta).")
    parser.add_argument("--titulo", help="Título da lista (\"\" deixa sem título).")
    parser.add_argument("--itens-arquivo", type=Path,
                        help="Esboço: um item por linha; recuo vira subitem; \"[Termo] texto\" põe um termo antes do item; "
                             "\"> resposta\" logo abaixo é a solução do item.")
    tipo = parser.add_mutually_exclusive_group()
    tipo.add_argument("--numeros", action="store_true", help="Itens numerados.")
    tipo.add_argument("--pontos", action="store_true", help="Itens com marcador (padrão).")
    parser.add_argument("--estilo-numero", choices=OPCOES_LISTA["estiloNumero"])
    parser.add_argument("--inicio", type=int, help="Primeiro número (padrão 1).")
    parser.add_argument("--marcador", choices=OPCOES_LISTA["marcador"], help="Símbolo dos itens com pontos.")
    parser.add_argument("--subitens", choices=("pontos", "numeros"), help="Marcador de todos os subitens.")
    parser.add_argument("--cor-marcador", help="Cor do ponto/número (\"\" volta ao padrão).")
    parser.add_argument("--tamanho-titulo", choices=OPCOES_LISTA["tamanhoTitulo"], help="Comparado ao texto dos itens.")
    parser.add_argument("--espaco-titulo", type=float, help="Espaço abaixo do título, em em (0 a 2).")
    parser.add_argument("--colunas", type=int, choices=(1, 2))
    parser.add_argument("--direcao", choices=OPCOES_LISTA["disposicao"], help="horizontal: itens lado a lado.")
    parser.add_argument("--separador", choices=OPCOES_LISTA["separador"], help="Entre os itens na horizontal.")
    parser.add_argument("--solucoes", choices=OPCOES_LISTA["solucoes"],
                        help="Quando as soluções aparecem: cada (logo depois do item, padrão), fim (depois de todos), ocultas.")
    parser.add_argument("--espaco-itens", type=float, help="Espaço entre itens, em em (0 a 2; padrão 0.3).")
    parser.add_argument("--alinhamento", choices=("left", "center", "right", "justify"))
    parser.add_argument("--cor-texto", help="Cor dos itens (\"\" volta ao tema).")
    parser.add_argument("--cor-titulo", help="Cor do título (\"\" volta ao tema).")


# --- Bloco de linha do tempo -----------------------------------------------
# Espelha src/lib/blocos/timeline/modelo.ts; estado temporário nunca é gravado.
PADROES_TIMELINE = {
    "orientacao": "horizontal", "escala": "uniforme", "detalhe": True,
    "marcador": "circulo", "estilo": "classico", "cor": "var(--deck-ink)",
    "destaque": 0, "revelacao": "foco", "visaoLinha": "trechos", "transicao": "deslizar",
}
LIMITES_TIMELINE = {"quando": 200, "titulo": 500, "texto": 4000, "alt": 500}
PADRAO_LINHA_TIMELINE = re.compile(r"^[a-zA-Z0-9][a-zA-Z0-9_-]{0,63}$")
PADRAO_IMAGEM_PROJETO = re.compile(r"^(?:imagens/[^/\\]+|/api/projetos/[^/\\]+/imagens/[^/\\]+)$")


def montar_timeline(args, dados=None):
    dados = dict(dados or {})
    if args.eventos_arquivo:
        dados["eventos"] = ler_json(ler_texto(args.eventos_arquivo))
    if getattr(args, "linha", None) is not None:
        if args.linha == "":
            dados.pop("linha", None)
        else:
            dados["linha"] = args.linha
    mapa_args = {
        "orientacao": "orientacao", "escala": "escala", "detalhe": "detalhe",
        "marcador": "marcador", "estilo": "estilo", "cor": "cor",
        "destaque": "destaque", "revelacao": "revelacao",
        "visaoLinha": "visao_linha", "transicao": "transicao",
    }
    for campo, attr in mapa_args.items():
        valor = getattr(args, attr, None)
        if valor is not None:
            dados[campo] = valor
    desconhecidos = set(dados) - {"eventos", "linha", *PADROES_TIMELINE}
    if desconhecidos:
        falhar("timeline: campos desconhecidos: " + ", ".join(sorted(desconhecidos)))
    if "linha" in dados and (not isinstance(dados["linha"], str) or not PADRAO_LINHA_TIMELINE.fullmatch(dados["linha"])):
        falhar("timeline.linha precisa ser um identificador de 1 a 64 caracteres ([a-zA-Z0-9][a-zA-Z0-9_-]*).")
    eventos = dados.get("eventos", [])
    if not isinstance(eventos, list):
        falhar("timeline.eventos precisa ser lista; use [] para estado vazio.")
    limpos = []
    for indice, evento in enumerate(eventos):
        caminho = "timeline.eventos[%d]" % indice
        if not isinstance(evento, dict) or set(evento) - {"quando", "titulo", "texto", "imagem", "alt", "valor"}:
            falhar(caminho + " precisa ser objeto com quando, titulo, texto?, imagem?, alt? e valor?.")
        for campo, limite in LIMITES_TIMELINE.items():
            opcional = campo in ("texto", "alt")
            if opcional and campo not in evento:
                continue
            valor = evento.get(campo)
            if not isinstance(valor, str) or len(valor) > limite or (not opcional and not valor.strip()):
                falhar("%s.%s precisa ser texto%s de até %d caracteres." %
                       (caminho, campo, " não vazio" if not opcional else "", limite))
        if "imagem" in evento:
            img = evento["imagem"]
            if not isinstance(img, str) or (img != "" and not PADRAO_IMAGEM_PROJETO.fullmatch(img)):
                falhar(caminho + ".imagem precisa apontar para uma imagem válida do projeto (imagens/...).")
        if "valor" in evento:
            numero_finito(evento["valor"], caminho + ".valor")
        limpos.append({chave: valor for chave, valor in evento.items() if not (chave in ("texto", "imagem", "alt") and valor == "")})
    for campo, aceitos in {
        "orientacao": ("horizontal", "vertical"),
        "escala": ("uniforme", "proporcional"),
        "marcador": ("circulo", "losango"),
        "estilo": ("classico", "cartao", "trilho", "capsula"),
        "revelacao": ("foco", "um-a-um"),
        "visaoLinha": ("trechos", "inteira"),
        "transicao": ("deslizar", "corte"),
    }.items():
        if campo in dados and dados[campo] not in aceitos:
            falhar("timeline.%s inválido." % campo)
    if "detalhe" in dados and type(dados["detalhe"]) is not bool:
        falhar("timeline.detalhe precisa ser booleano.")
    if "cor" in dados and (not isinstance(dados["cor"], str) or not re.fullmatch(
            r"(?:#[0-9a-fA-F]{3}(?:[0-9a-fA-F]{3})?|var\(--deck-ink\)|var\(--harmonia-(?:text|background|annotation|wheel)-[0-3]\))", dados["cor"])):
        falhar("timeline.cor precisa ser hexadecimal ou token de destaque do tema/harmonia.")
    destaque = dados.get("destaque", 0)
    if type(destaque) is not int or not 0 <= destaque <= max(0, len(eventos) - 1):
        falhar("timeline.destaque precisa ser índice inteiro entre 0 e %d." % max(0, len(eventos) - 1))
    dados["eventos"] = limpos
    for campo, padrao in PADROES_TIMELINE.items():
        if dados.get(campo) == padrao:
            dados.pop(campo, None)
    if not limpos:
        dados.pop("eventos", None)
    avisos = []
    if dados.get("escala") == "proporcional" and not any(
            "valor" in evento or re.search(r"[0-9]{4}", evento["quando"]) for evento in eventos):
        avisos.append("Nenhum evento tem valor numérico; a escala usa espaçamento igual.")
    return dados, avisos


def opcoes_de_timeline(parser):
    parser.add_argument("--bloco", required=True, help="ID do bloco ([a-z][a-z0-9-]*).")
    parser.add_argument("--slide", help="Slide do bloco existente; sem ele, imprime um registro para proposta.")
    parser.add_argument("--eventos-arquivo", type=Path, help="Array JSON de {quando,titulo,texto?,imagem?,alt?,valor?}; substitui todos os eventos. [] esvazia.")
    parser.add_argument("--orientacao", choices=("horizontal", "vertical"))
    parser.add_argument("--escala", choices=("uniforme", "proporcional"))
    detalhe = parser.add_mutually_exclusive_group()
    detalhe.add_argument("--detalhe", dest="detalhe", action="store_true")
    detalhe.add_argument("--sem-detalhe", dest="detalhe", action="store_false")
    parser.set_defaults(detalhe=None)
    parser.add_argument("--marcador", choices=("circulo", "losango"))
    parser.add_argument("--estilo", choices=("classico", "cartao", "trilho", "capsula"))
    parser.add_argument("--cor", help="Hexadecimal #rgb/#rrggbb ou token var(--deck-ink)/var(--harmonia-annotation-1).")
    parser.add_argument("--destaque", type=int, help="Índice inicial do evento, a partir de zero.")
    parser.add_argument("--revelacao", choices=("foco", "um-a-um"))
    parser.add_argument("--linha", help="Identificador de linha repartida entre slides (\"\" remove o vínculo).")
    parser.add_argument("--visao-linha", choices=("trechos", "inteira"))
    parser.add_argument("--transicao", choices=("deslizar", "corte"))


# --- Cabeçalho do deck e campos do slide ------------------------------------
# Espelham AparenciaDoDeck e as dimensões em src/lib/deck/ndjson.ts. Mantenha igual
# (um teste do editor confere os dois).
PADROES_APARENCIA = {"raio": 0, "espaco": 0.7, "margem": 3}
LIMITES_APARENCIA = {"raio": 3, "espaco": 4, "margem": 6}
TAMANHO_PADRAO = {"largura": 1920, "altura": 1080}
DIMENSAO_MAXIMA = 100000


def numero_finito(valor, nome):
    if isinstance(valor, bool) or not isinstance(valor, (int, float)) or valor != valor or valor in (float("inf"), float("-inf")):
        falhar("%s precisa ser um número." % nome)
    return valor


def detectar_resolucao_monitor():
    """Descobre a resolução do monitor atual (xrandr, wlr-randr ou /sys/class/drm/*/modes).
    Se indisponível, retorna o padrão 1920x1080."""
    import glob
    import subprocess

    for cmd in (["xrandr", "--current"], ["wlr-randr"]):
        try:
            out = subprocess.check_output(cmd, stderr=subprocess.DEVNULL, text=True, timeout=2)
            m = re.search(r"(\d{3,5})x(\d{3,5})[^\n]*\*", out) or re.search(r"(\d{3,5})x(\d{3,5})\s+px[^\n]*current", out)
            if m:
                w, h = int(m.group(1)), int(m.group(2))
                if 320 <= w <= DIMENSAO_MAXIMA and 240 <= h <= DIMENSAO_MAXIMA:
                    return w, h, cmd[0]
        except Exception:
            pass
    for caminho in sorted(glob.glob("/sys/class/drm/*/modes")):
        try:
            for linha in Path(caminho).read_text(encoding="utf-8", errors="ignore").splitlines():
                m = re.fullmatch(r"(\d{3,5})x(\d{3,5})", linha.strip())
                if m:
                    w, h = int(m.group(1)), int(m.group(2))
                    if 320 <= w <= DIMENSAO_MAXIMA and 240 <= h <= DIMENSAO_MAXIMA:
                        return w, h, "drm"
        except Exception:
            pass
    return TAMANHO_PADRAO["largura"], TAMANHO_PADRAO["altura"], "padrao"


def montar_cabecalho(cabecalho, args):
    """Aplica as opções de `deck` ao cabeçalho. Escolher o padrão apaga a chave, como o editor."""
    novo = dict(cabecalho)
    if args.titulo is not None:
        novo["t"] = args.titulo
    largura_arg = args.largura
    altura_arg = args.altura
    if getattr(args, "monitor", False) and largura_arg is None and altura_arg is None:
        largura_arg, altura_arg, _ = detectar_resolucao_monitor()
    if largura_arg is not None or altura_arg is not None:
        largura = largura_arg if largura_arg is not None else novo.get("sw", TAMANHO_PADRAO["largura"])
        altura = altura_arg if altura_arg is not None else novo.get("sh", TAMANHO_PADRAO["altura"])
        for nome, valor in (("largura", largura), ("altura", altura)):
            numero_finito(valor, nome)
            if not 1 <= valor <= DIMENSAO_MAXIMA:
                falhar("A %s do slide deve estar entre 1 e %d px." % (nome, DIMENSAO_MAXIMA))
        if (largura, altura) == (TAMANHO_PADRAO["largura"], TAMANHO_PADRAO["altura"]):
            novo.pop("sw", None)
            novo.pop("sh", None)
        else:
            novo["sw"], novo["sh"] = largura, altura
    aparencia = dict(novo.get("ap") or {})
    if args.restaurar_aparencia:
        aparencia = {}
    for campo in ("raio", "espaco", "margem"):
        valor = getattr(args, campo)
        if valor is None:
            continue
        numero_ou_falha(numero_finito(valor, campo), campo, 0, LIMITES_APARENCIA[campo])
        if valor == PADROES_APARENCIA[campo]:
            aparencia.pop(campo, None)
        else:
            aparencia[campo] = valor
    if aparencia:
        novo["ap"] = aparencia
    else:
        novo.pop("ap", None)
    if args.metadados_arquivo:
        novo["m"] = mesclar(novo.get("m"), ler_json(ler_texto(args.metadados_arquivo)), "metadados")
        if not novo["m"]:
            del novo["m"]
    return novo


TRANSICOES_SLIDE = ("none", "fade", "editorial", "morph", "proof-scroll", "parallax", "burn", "cube", "flip")
MODOS_ANIMACAO = ("static", "reveal", "spotlight", "grow")
ESTILOS_APARICAO = ("fade", "blur-dim", "slide-up", "slide-left", "zoom", "box", "neon", "underline")
ESTILOS_DESTAQUE = ("box", "neon-box", "dashed-box", "minimalist", "professional", "soft", "underline", "bold")
ESTILOS_MORPH = ("fade", "box", "slide", "zoom")


def mesclar(atual, mudanca, nome, profundo=True):
    """Mescla objetos JSON recursivamente: um valor `null` apaga a chave; subobjeto vazio é podado."""
    if not isinstance(mudanca, dict):
        falhar("%s precisam ser um objeto JSON." % nome.capitalize())
    resultado = dict(atual or {})
    for chave, valor in mudanca.items():
        if valor is None:
            resultado.pop(chave, None)
        elif profundo and isinstance(valor, dict) and isinstance(resultado.get(chave), dict):
            sub = mesclar(resultado[chave], valor, "%s.%s" % (nome, chave), profundo=True)
            if sub:
                resultado[chave] = sub
            else:
                resultado.pop(chave, None)
        else:
            resultado[chave] = valor
    return resultado


def montar_slide(atual, args):
    """Aplica opções tipadas do subcomando `slide` sobre `d` de um slide."""
    dados = dict(atual or {})
    for campo in ("categoria", "rodape", "credito", "notes", "secao", "subsecao"):
        valor = getattr(args, campo, None)
        if valor is None:
            continue
        if valor == "":
            dados.pop(campo, None)
        else:
            dados[campo] = valor
    if args.espacamento is not None:
        if args.espacamento == "padrao":
            dados.pop("espacamento", None)
        else:
            dados["espacamento"] = args.espacamento
    if args.escala_texto is not None:
        if args.escala_texto == 0:
            dados.pop("escalaTexto", None)
        else:
            numero_ou_falha(numero_finito(args.escala_texto, "escalaTexto"), "escalaTexto", 0.5, 5)
            dados["escalaTexto"] = args.escala_texto
    for campo, attr, padrao in (
        ("cantosRetos", "cantos_retos", False),
        ("semRotulos", "sem_rotulos", False),
        ("fragmentacaoAutomatica", "fragmentacao_automatica", True),
        ("hidden", "oculto", False),
        ("marked", "marcado", False),
        ("subslide", "subslide", False),
    ):
        valor = getattr(args, attr, None)
        if valor is None:
            continue
        if valor == padrao:
            dados.pop(campo, None)
        else:
            dados[campo] = valor
    if args.transicao == "global":
        dados.pop("transicao", None)
    elif args.transicao is not None or args.velocidade_transicao is not None:
        trans = dict(dados.get("transicao") or {})
        if args.transicao is not None:
            trans["transition"] = args.transicao
        elif "transition" not in trans:
            trans["transition"] = "fade"
        if args.velocidade_transicao is not None:
            numero_ou_falha(numero_finito(args.velocidade_transicao, "velocidade-transicao"), "velocidade-transicao", 0.5, 2)
            trans["speed"] = round(args.velocidade_transicao, 2)
        elif "speed" not in trans:
            trans["speed"] = 1
        dados["transicao"] = trans
    if args.animacao_modo == "global":
        dados.pop("animacao", None)
    else:
        anim = dict(dados.get("animacao") or {})
        alterou_anim = False
        if args.animacao_arquivo:
            anim = mesclar(anim, ler_json(ler_texto(args.animacao_arquivo)), "animacao")
            alterou_anim = True
        for chave, attr in (
            ("mode", "animacao_modo"),
            ("appearStyle", "animacao_aparicao"),
            ("spotlightStyle", "animacao_destaque"),
            ("equationMorph", "animacao_morph"),
            ("equationMorphStyle", "animacao_morph_estilo"),
            ("equationMorphCompletionView", "animacao_morph_fim"),
        ):
            valor = getattr(args, attr, None)
            if valor is not None:
                anim[chave] = valor
                alterou_anim = True
        if args.animacao_velocidade is not None:
            numero_ou_falha(numero_finito(args.animacao_velocidade, "animacao-velocidade"), "animacao-velocidade", 0.5, 2)
            anim["speed"] = round(args.animacao_velocidade, 2)
            alterou_anim = True
        if alterou_anim:
            if anim:
                dados["animacao"] = anim
            else:
                dados.pop("animacao", None)
    return dados


def opcoes_de_slide(parser):
    parser.add_argument("--slide", required=True, help="ID do slide (ex.: s0000001).")
    parser.add_argument("--categoria", help="Rótulo no alto do slide (\"\" remove).")
    parser.add_argument("--rodape", help="Texto do rodapé (\"\" remove).")
    parser.add_argument("--credito", help="Crédito no canto inferior direito (\"\" volta ao padrão).")
    parser.add_argument("--notes", help="Anotações do apresentador (\"\" remove).")
    parser.add_argument("--secao", help="Seção na mesa de slides (\"\" remove).")
    parser.add_argument("--subsecao", help="Subseção na mesa de slides (\"\" remove).")
    parser.add_argument("--espacamento", choices=("normal", "compact", "airy", "padrao"),
                        help="Espaço entre blocos deste slide (padrao volta ao ap.espaco do deck).")
    parser.add_argument("--escala-texto", type=float, help="Multiplicador do texto (0.5 a 5; 0 volta ao padrão).")
    for pos, neg, dest, ajuda in (
        ("--cantos-retos", "--sem-cantos-retos", "cantos_retos", "Zera a curvatura dos blocos neste slide."),
        ("--sem-rotulos", "--com-rotulos", "sem_rotulos", "Esconde categoria, número, rodapé e crédito."),
        ("--fragmentacao-automatica", "--sem-fragmentacao-automatica", "fragmentacao_automatica", "Liga/desliga revelação automática."),
        ("--oculto", "--visivel", "oculto", "Oculta ou mostra o slide na apresentação."),
        ("--marcado", "--desmarcado", "marcado", "Marca ou desmarca o slide na mesa."),
        ("--subslide", "--sem-subslide", "subslide", "Marca ou desmarca como subslide."),
    ):
        g = parser.add_mutually_exclusive_group()
        g.add_argument(pos, dest=dest, action="store_true", help=ajuda)
        g.add_argument(neg, dest=dest, action="store_false")
        parser.set_defaults(**{dest: None})
    parser.add_argument("--transicao", choices=(*TRANSICOES_SLIDE, "global"),
                        help="Sobrescreve a transição deste slide (global volta à configuração global).")
    parser.add_argument("--velocidade-transicao", type=float, help="Velocidade da transição deste slide (0.5 a 2).")
    parser.add_argument("--animacao-modo", choices=(*MODOS_ANIMACAO, "global"),
                        help="Sobrescreve o modo de animação deste slide (global volta à configuração global).")
    parser.add_argument("--animacao-aparicao", choices=ESTILOS_APARICAO)
    parser.add_argument("--animacao-destaque", choices=ESTILOS_DESTAQUE)
    parser.add_argument("--animacao-velocidade", type=float, help="Velocidade da animação deste slide (0.5 a 2).")
    morph = parser.add_mutually_exclusive_group()
    morph.add_argument("--animacao-morph", dest="animacao_morph", action="store_true")
    morph.add_argument("--sem-animacao-morph", dest="animacao_morph", action="store_false")
    parser.set_defaults(animacao_morph=None)
    parser.add_argument("--animacao-morph-estilo", choices=ESTILOS_MORPH)
    parser.add_argument("--animacao-morph-fim", choices=("all", "last"))
    parser.add_argument("--animacao-arquivo", type=Path, help="JSON mesclado em d.animacao (ex.: granularity).")


COR_HEX_INLINE = re.compile(r"^#(?:[0-9a-f]{3}|[0-9a-f]{4}|[0-9a-f]{6}|[0-9a-f]{8})$", re.I)
SLOTS_MARCADOR_INLINE = {
    "marcador:destaque",
    "marcador:amarelo",
    "marcador:complementar",
    "marcador:analogo",
    "marcador:contraste",
}
NOMES_COR_INLINE = {
    "accent", "acento", "primary",
    "red", "vermelho", "crimson", "orange", "laranja", "amber", "ambar", "yellow", "amarelo",
    "green", "verde", "emerald", "teal", "cyan", "ciano", "blue", "azul", "indigo",
    "purple", "violet", "roxo", "magenta", "pink", "rosa", "brown", "marrom",
    "gray", "grey", "cinza", "black", "preto", "white", "branco",
    "destaque1", "destaque2", "destaque3", "destaque4",
}


def cor_inline_valida(valor, marcador=False):
    if not isinstance(valor, str):
        return False
    limpa = valor.strip()
    if not limpa:
        return False
    if COR_HEX_INLINE.match(limpa) or COR_HARMONIA.match(limpa):
        return True
    chave = limpa.lower()
    if marcador and chave in SLOTS_MARCADOR_INLINE:
        return True
    return chave in NOMES_COR_INLINE


def remover_cores_inline(trecho):
    atual = trecho
    for _ in range(6):
        proximo = re.sub(r"\\(?:textcolor|colorbox)\s*\{[^{}]*\}\s*\{([^{}]*)\}", r"\1", atual)
        if proximo == atual:
            break
        atual = proximo
    return atual


def substituir_ocorrencia(texto, alvo, substituto, ocorrencia=1):
    if not alvo:
        falhar("O trecho para formatação não pode ser vazio.")
    if ocorrencia == 0:
        if alvo not in texto:
            falhar("Trecho não encontrado no texto: \"%s\"." % alvo)
        return texto.replace(alvo, substituto)
    if ocorrencia < 1:
        falhar("--ocorrencia precisa ser 0 (todas) ou inteiro >= 1.")
    inicio = 0
    pos = -1
    for _ in range(ocorrencia):
        pos = texto.find(alvo, inicio)
        if pos < 0:
            falhar("Ocorrência %d do trecho \"%s\" não encontrada no texto." % (ocorrencia, alvo))
        inicio = pos + len(alvo)
    return texto[:pos] + substituto + texto[pos + len(alvo):]


def limpar_cor_do_trecho(texto, alvo, ocorrencia=1):
    # Primeiro tenta desembrulhar \textcolor{...}{alvo} ou \colorbox{...}{alvo}
    padrao = re.compile(r"\\(?:textcolor|colorbox)\s*\{[^{}]*\}\s*\{" + re.escape(alvo) + r"\}")
    matches = list(padrao.finditer(texto))
    if matches:
        if ocorrencia == 0:
            return padrao.sub(alvo, texto)
        if ocorrencia > len(matches):
            falhar("Ocorrência %d de cor em \"%s\" não encontrada." % (ocorrencia, alvo))
        m = matches[ocorrencia - 1]
        return texto[:m.start()] + alvo + texto[m.end():]
    # Caso contrário, limpa qualquer comando de cor dentro do trecho literal
    limpo = remover_cores_inline(alvo)
    return substituir_ocorrencia(texto, alvo, limpo, ocorrencia)


def montar_texto(args, dados=None, aparencia=None):
    dados = dict(dados or {})
    aparencia = dict(aparencia or {})
    campo = args.campo or "texto"

    if args.arquivo and args.conteudo is not None:
        falhar("Use --conteudo ou --arquivo, não ambos.")
    if args.arquivo:
        dados[campo] = ler_texto(args.arquivo)
    elif args.conteudo is not None:
        dados[campo] = args.conteudo

    precisa_texto = any([
        args.colorir, args.marcar, args.negrito, args.italico,
        args.sublinhado, args.codigo, args.limpar_cor, args.limpar_todas_cores,
    ])
    if precisa_texto:
        atual = dados.get(campo)
        if not isinstance(atual, str):
            falhar("O campo \"%s\" precisa ser texto (string) para aplicar formatação inline." % campo)
        ocorrencia = args.ocorrencia if args.ocorrencia is not None else 1
        if args.limpar_todas_cores:
            atual = remover_cores_inline(atual)
        for trecho in args.limpar_cor or []:
            atual = limpar_cor_do_trecho(atual, trecho, ocorrencia)
        for trecho, cor in args.colorir or []:
            if not cor_inline_valida(cor, marcador=False):
                falhar("Cor de texto inválida: \"%s\". Use #hex, nome (ex.: red, azul, accent) ou var(--harmonia-text-0..3)." % cor)
            atual = substituir_ocorrencia(atual, trecho, "\\textcolor{%s}{%s}" % (cor.strip(), trecho), ocorrencia)
        for trecho, cor in args.marcar or []:
            if not cor_inline_valida(cor, marcador=True):
                falhar("Cor de marca-texto inválida: \"%s\". Use marcador:destaque|amarelo|complementar|analogo|contraste, #hex ou nome." % cor)
            atual = substituir_ocorrencia(atual, trecho, "\\colorbox{%s}{%s}" % (cor.strip(), trecho), ocorrencia)
        for cmd, lista_trechos in (
            ("textbf", args.negrito),
            ("emph", args.italico),
            ("underline", args.sublinhado),
            ("texttt", args.codigo),
        ):
            for trecho in lista_trechos or []:
                atual = substituir_ocorrencia(atual, trecho, "\\%s{%s}" % (cmd, trecho), ocorrencia)
        dados[campo] = atual

    if not args.slide and campo not in dados:
        falhar("Para gerar um bloco texto offline, informe --conteudo ou --arquivo.")

    for chave, valor in (("corTexto", args.cor_texto), ("corFundo", args.cor_fundo), ("borda", args.borda)):
        if valor is not None:
            if valor == "":
                aparencia.pop(chave, None)
            else:
                if not cor_css_ou_harmonia(valor):
                    falhar("%s precisa ser uma cor CSS (#rrggbb, rgb(), hsl()) ou token var(--harmonia-...)." % chave)
                aparencia[chave] = valor
    if args.alinhamento is not None:
        if args.alinhamento == "":
            aparencia.pop("alinhamento", None)
        else:
            aparencia["alinhamento"] = args.alinhamento
    if getattr(args, "alinhamento_vertical", None) is not None:
        if args.alinhamento_vertical == "":
            aparencia.pop("alinhamentoVertical", None)
        else:
            aparencia["alinhamentoVertical"] = args.alinhamento_vertical
    if args.espaco is not None:
        if args.espaco < 0:
            aparencia.pop("espaco", None)
        else:
            numero_ou_falha(args.espaco, "espaco", 0, 2)
            aparencia["espaco"] = args.espaco

    return dados, aparencia


def opcoes_de_texto(parser):
    parser.add_argument("--slide", help="ID do slide. Sem --slide, gera o registro JSON offline.")
    parser.add_argument("--bloco", required=True, help="ID do bloco (novo no modo offline ou existente com --slide).")
    parser.add_argument("--campo", default="texto", help="Campo textual de d a editar (padrão: texto; ex.: titulo, subtitulo, legenda).")
    parser.add_argument("--conteudo", help="Define o texto completo do campo.")
    parser.add_argument("--arquivo", type=Path, help="Lê o texto completo do campo de um arquivo UTF-8.")
    parser.add_argument("--colorir", nargs=2, action="append", metavar=("TRECHO", "COR"),
                        help="Aplica \\textcolor{COR}{TRECHO} (repetível). Aceita var(--harmonia-text-0..3), #hex ou nome.")
    parser.add_argument("--marcar", nargs=2, action="append", metavar=("TRECHO", "COR"),
                        help="Aplica \\colorbox{COR}{TRECHO} (repetível). Aceita marcador:destaque|amarelo|complementar|analogo|contraste, #hex ou nome.")
    parser.add_argument("--negrito", action="append", metavar="TRECHO", help="Aplica \\textbf{TRECHO} (repetível).")
    parser.add_argument("--italico", action="append", metavar="TRECHO", help="Aplica \\emph{TRECHO} (repetível).")
    parser.add_argument("--sublinhado", action="append", metavar="TRECHO", help="Aplica \\underline{TRECHO} (repetível).")
    parser.add_argument("--codigo", action="append", metavar="TRECHO", help="Aplica \\texttt{TRECHO} (repetível).")
    parser.add_argument("--limpar-cor", action="append", metavar="TRECHO", help="Remove \\textcolor/\\colorbox do trecho (repetível).")
    parser.add_argument("--limpar-todas-cores", action="store_true", help="Remove todas as cores e marca-textos inline do campo.")
    parser.add_argument("--ocorrencia", type=int, default=1, help="Qual ocorrência do trecho formatar (1 = primeira; 0 = todas).")
    parser.add_argument("--cor-texto", help="Cor do texto do bloco inteiro (aparencia.corTexto; \"\" volta ao tema).")
    parser.add_argument("--cor-fundo", help="Cor de fundo do bloco (aparencia.corFundo; \"\" remove fundo).")
    parser.add_argument("--borda", help="Cor da borda do bloco (aparencia.borda; \"\" remove borda).")
    parser.add_argument("--alinhamento", choices=("", "left", "center", "right", "justify"),
                        help="Alinhamento do texto no bloco (\"\" volta ao padrão).")
    parser.add_argument("--alinhamento-vertical", choices=("", "top", "center", "bottom"),
                        help="Alinhamento vertical do texto no bloco (top, center, bottom; \"\" volta ao padrão).")
    parser.add_argument("--espaco", type=float, help="Espaço interno do bloco em em, 0 a 2 (-1 volta ao padrão).")


def linha_json(item, linha_original):
    fim = "\r\n" if linha_original.endswith("\r\n") else "\n" if linha_original.endswith("\n") else ""
    inicio = "\ufeff" if linha_original.startswith("\ufeff") else ""
    return inicio + json.dumps(item, ensure_ascii=False, separators=(",", ":"), allow_nan=False) + fim


MODO = {}  # preenchido após ler os argumentos; acompanha sucesso e erro


def main():
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("--servidor", default=os.environ.get("NUWELL_URL") or None,
                        help="URL do editor local (ou variável NUWELL_URL). Sem ela, tudo roda offline, no disco.")
    comandos = parser.add_subparsers(dest="comando", required=True)
    comandos.add_parser("listar", help="Mostra slides, blocos e a revisão atual; funciona sem o editor.")
    comandos.add_parser("monitor", help="Descobre a resolução do monitor atual para redimensionar os slides (sw/sh).")
    ler = comandos.add_parser("ler", help="Lê o cabeçalho (sem --slide), um slide ou um bloco, sem modificar o arquivo.")
    ler.add_argument("--slide")
    ler.add_argument("--bloco")
    conferir = comandos.add_parser("conferir", help="Valida o arquivo (offline por padrão; com --servidor, pelo codec do editor).")
    conferir.add_argument("--arquivo", type=Path, default=DECK)
    alterar = comandos.add_parser("alterar", help="Altera um slide (campos `d` e grade `g`) ou um bloco (dados `d` e `aparencia`).")
    alterar.add_argument("--slide", required=True)
    alterar.add_argument("--bloco")
    alterar.add_argument("--dados-arquivo", type=Path, help="JSON mesclado em `d`; um valor null apaga o campo.")
    alterar.add_argument("--remover", nargs="+", metavar="CAMPO", help="Apaga estes campos de `d` (volta ao padrão).")
    alterar.add_argument("--aparencia-arquivo", type=Path, help="Só bloco: JSON mesclado em `aparencia`; null apaga a chave.")
    alterar.add_argument("--grade-arquivo", type=Path, help="Só slide: JSON mesclado na grade `g` (colunas, linhas, areas, base, rolagem, vagas).")
    deck = comandos.add_parser("deck", help="Altera o cabeçalho: título, metadados, tamanho do slide e aparência dos blocos.")
    deck.add_argument("--titulo", help="Título da apresentação (`t`).")
    deck.add_argument("--largura", type=int, help="Largura do slide em px (`sw`); informe com --altura.")
    deck.add_argument("--altura", type=int, help="Altura do slide em px (`sh`).")
    deck.add_argument("--monitor", action="store_true", help="Detecta a resolução do monitor atual e ajusta sw/sh automaticamente.")
    deck.add_argument("--raio", type=float, help="Curvatura dos cantos dos blocos, 0 a 3 (padrão 0 = retos).")
    deck.add_argument("--espaco", type=float, help="Espaço entre os blocos, 0 a 4 (padrão 0.7).")
    deck.add_argument("--margem", type=float, help="Margem entre os blocos e a borda do slide, 0 a 6 (padrão 3).")
    deck.add_argument("--restaurar-aparencia", action="store_true", help="Apaga `ap`: raio, espaço e margem voltam ao padrão.")
    deck.add_argument("--metadados-arquivo", type=Path, help="JSON mesclado em `m` (autor, instituicao, data, assunto, idioma, referencias); null apaga.")
    slide = comandos.add_parser("slide", help="Altera opções de um slide (categoria, rodapé, escala, subslide, transição e animação por slide).")
    opcoes_de_slide(slide)
    aplicar = comandos.add_parser("aplicar", help="Valida e aplica um arquivo NDJSON completo.")
    aplicar.add_argument("--arquivo", type=Path, required=True)
    lista = comandos.add_parser("lista", help="Gera ou altera um bloco de lista: itens, numeração, marcadores, "
                                              "título, horizontal, cores e espaços. Ver SKILL.md.")
    opcoes_de_lista(lista)
    timeline = comandos.add_parser("timeline", help="Gera ou altera uma linha do tempo (compacta ou repartida entre slides).")
    opcoes_de_timeline(timeline)
    grafo = comandos.add_parser(
        "grafo",
        help="Cria, inspeciona, gera, edita ou exporta um bloco de grafos (offline ou via --servidor).",
    )
    grafo.add_argument("--slide")
    grafo.add_argument("--bloco", required=True)
    grafo.add_argument("--arquivo", type=Path, help="Dados JSON do bloco ou NDJSON grafo v1.")
    grafo.add_argument("--exportar-v1", nargs="?", const="-", help="Exporta o grafo para NDJSON avulso v1 (stdout ou caminho).")
    grafo.add_argument("--inspecionar", action="store_true", help="Mostra resumo estruturado e validação do grafo.")
    grafo.add_argument("--gerar", choices=["tree", "bipartite", "neural", "smallworld", "random", "hypercube", "grid", "communities", "complete", "ring", "star"])
    grafo.add_argument("--param", action="append", default=[], help="Parâmetro do gerador no formato chave=valor.")
    grafo.add_argument("--semente", type=int, help="Semente determinística para geradores aleatórios.")
    grafo.add_argument("--layout", choices=["force", "circle", "sphere", "spiral", "groups", "layers", "levels"])
    grafo.add_argument("--add-vertice", action="append", default=[], help="Adiciona vértice ID ou ID:x,y,z.")
    grafo.add_argument("--edit-vertice", help="ID do vértice a editar com --x/--y/--z/--rotulo/--cor/--grupo/--forma/--tamanho/--fixo.")
    grafo.add_argument("--rm-vertice", action="append", default=[], help="Remove vértice e suas arestas.")
    grafo.add_argument("--renomear-vertice", action="append", default=[], help="Renomeia vértice no formato ANTIGO=NOVO.")
    grafo.add_argument("--add-aresta", action="append", default=[], help="Adiciona aresta DE:PARA ou DE:PARA:PESO.")
    grafo.add_argument("--edit-aresta", help="Edita aresta DE:PARA com --peso/--cor/--rotulo.")
    grafo.add_argument("--rm-aresta", action="append", default=[], help="Remove aresta DE:PARA.")
    grafo.add_argument("--x", type=float)
    grafo.add_argument("--y", type=float)
    grafo.add_argument("--z", type=float)
    grafo.add_argument("--peso", type=float)
    grafo.add_argument("--rotulo")
    grafo.add_argument("--cor")
    grafo.add_argument("--grupo", type=int)
    grafo.add_argument("--forma", choices=["sphere", "cube", "disc", "cylinder"])
    grafo.add_argument("--tamanho", type=float)
    grafo.add_argument("--fixo", choices=["true", "false"])
    grafo.add_argument("--icone", help="Ícone/emoji do vértice (ex.: 🗼, 🏛️, 🏙️).")
    grafo.add_argument("--modelo", help="Referência de modelo 3D .glb do projeto (ex.: modelos/torre.glb).")
    grafo.add_argument("--titulo")
    grafo.add_argument("--dirigido", choices=["true", "false"])
    grafo.add_argument("--pesos", choices=["true", "false"])
    grafo.add_argument("--plano", choices=["2d", "3d"])
    grafo.add_argument("--modo-inicial", choices=["construir", "explorar", "demonstrar"])
    grafo.add_argument("--algoritmo", choices=["BFS", "DFS", "Dijkstra", "Prim", "Kruskal", "Propagação"])
    grafo.add_argument("--origem")
    grafo.add_argument("--destino", help="Vértice em que a busca para; vazio (\"\") percorre tudo.")
    grafo.add_argument("--passo", type=int)
    grafo.add_argument("--saltos", type=int)
    grafo.add_argument("--velocidade", type=int)
    grafo.add_argument("--por-etapas", choices=["true", "false"])
    grafo.add_argument("--profundidade", type=int)
    grafo.add_argument("--ocultar-exterior", choices=["true", "false"])
    grafo.add_argument("--mostrar-distancias", choices=["true", "false"])
    grafo.add_argument("--zoom", type=float)
    grafo.add_argument("--giro", type=float)
    grafo.add_argument("--inclinacao", type=float)
    grafo.add_argument("--rolagem", type=float)
    grafo.add_argument("--dx", type=float)
    grafo.add_argument("--dy", type=float)
    grafo.add_argument("--dz", type=float)
    cena3d = comandos.add_parser(
        "cena3d",
        help="Lista as cenas 3D prontas (--listar) ou cria/atualiza um bloco de cena 3D. Ver SKILL.md.",
    )
    cena3d.add_argument("--listar", nargs="?", const="", metavar="DISCIPLINA", help="Lista cenas, dicas e etapas (de uma disciplina, se informada).")
    cena3d.add_argument("--cena", help="ID de uma cena pronta (ver --listar). Troca a montagem própria, se houver.")
    cena3d.add_argument("--bloco")
    cena3d.add_argument("--slide")
    cena3d.add_argument("--arquivo", type=Path, help='JSON da montagem própria: {"pecas": [], "marcas": [], "etapas": []}.')
    cena3d.add_argument("--etapa", type=int, help="Etapa mostrada ao chegar no slide (a partir de 0).")
    cena3d.add_argument("--titulo")
    cena3d.add_argument("--sem-etapas", action="store_true", help="Não avança etapa a cada clique.")
    cena3d.add_argument("--sem-notas", action="store_true", help="Esconde o cartão explicativo da etapa.")
    texto_cmd = comandos.add_parser("texto", help="Gera ou edita texto, cores inline (\\textcolor/\\colorbox), formatação e aparência do bloco.")
    opcoes_de_texto(texto_cmd)
    for comando in [alterar, aplicar, deck, slide]:
        comando.add_argument("--base", required=True, help="SHA-256 recebido em listar ou ler.")
        comando.add_argument("--simular", action="store_true", help="Valida sem gravar o deck ou criar backup.")
    for comando in [lista, timeline, texto_cmd, grafo, cena3d]:
        comando.add_argument("--base", help="SHA-256 recebido em listar ou ler (obrigatório com --slide).")
        comando.add_argument("--simular", action="store_true", help="Valida sem gravar o deck ou criar backup.")
    args = parser.parse_args()
    MODO["modo"] = "servidor" if args.servidor else "offline"
    return {**executar(args), **MODO}


def _grafo_bool(val):
    return None if val is None else val == "true"


def _grafo_distribuir_forcas(pontos, arestas, iteracoes=145):
    if not pontos:
        return
    import math
    vels = [[0.0, 0.0, 0.0] for _ in pontos]
    for step in range(iteracoes):
        for i, p in enumerate(pontos):
            vels[i] = [p[0] * -0.048, p[1] * -0.048, p[2] * -0.048]
        for a in range(len(pontos)):
            for b in range(a):
                dx = pontos[a][0] - pontos[b][0]
                dy = pontos[a][1] - pontos[b][1]
                dz = pontos[a][2] - pontos[b][2]
                d = math.sqrt(dx * dx + dy * dy + dz * dz)
                f = 7.0 / max(0.02, d ** 3)
                vels[a][0] += dx * f; vels[a][1] += dy * f; vels[a][2] += dz * f
                vels[b][0] -= dx * f; vels[b][1] -= dy * f; vels[b][2] -= dz * f
        for a, b in arestas:
            dx = pontos[a][0] - pontos[b][0]
            dy = pontos[a][1] - pontos[b][1]
            dz = pontos[a][2] - pontos[b][2]
            d = math.sqrt(dx * dx + dy * dy + dz * dz)
            f = -0.4 * (1.0 - 3.6 / max(0.01, d))
            vels[a][0] += dx * f; vels[a][1] += dy * f; vels[a][2] += dz * f
            vels[b][0] -= dx * f; vels[b][1] -= dy * f; vels[b][2] -= dz * f
        cool = 0.32 * (1.0 - step / iteracoes)
        for i, v in enumerate(vels):
            l = math.sqrt(v[0] * v[0] + v[1] * v[1] + v[2] * v[2])
            esc = (2.0 / l) * cool if l > 2.0 else cool
            pontos[i][0] += v[0] * esc
            pontos[i][1] += v[1] * esc
            pontos[i][2] += v[2] * esc
    _grafo_normalizar(pontos, 7.7)


def _grafo_normalizar(pontos, raio_alvo=7.7):
    if not pontos:
        return
    import math
    xs = [p[0] for p in pontos]; ys = [p[1] for p in pontos]; zs = [p[2] for p in pontos]
    cx, cy, cz = (min(xs) + max(xs)) / 2.0, (min(ys) + max(ys)) / 2.0, (min(zs) + max(zs)) / 2.0
    raio = max(1.0, *(math.sqrt((p[0] - cx) ** 2 + (p[1] - cy) ** 2 + (p[2] - cz) ** 2) for p in pontos))
    fator = raio_alvo / raio
    for p in pontos:
        p[0] = round((p[0] - cx) * fator, 3)
        p[1] = round((p[1] - cy) * fator, 3)
        p[2] = round((p[2] - cz) * fator, 3)


def _grafo_layout(vertices, arestas, tipo, plano="3d", dirigido=False, origem=""):
    import math
    n = len(vertices)
    if not n:
        return vertices
    plano2d = plano == "2d"
    grupos = list(dict.fromkeys(v.get("grupo", 1) for v in vertices))
    idx_map = {v["id"]: i for i, v in enumerate(vertices)}
    dists = [0] * n
    if tipo == "levels":
        adj = [[] for _ in range(n)]
        for a in arestas:
            ia, ib = idx_map.get(a["de"]), idx_map.get(a["para"])
            if ia is not None and ib is not None:
                adj[ia].append(ib)
                if not dirigido:
                    adj[ib].append(ia)
        dists = [-1] * n
        start = idx_map.get(origem, 0)
        dists[start] = 0
        fila = [start]
        while fila:
            u = fila.pop(0)
            for w in adj[u]:
                if dists[w] == -1:
                    dists[w] = dists[u] + 1
                    fila.append(w)
    contadores = {}
    pontos = []
    for i, v in enumerate(vertices):
        ang = (i * 2.0 * math.pi) / n
        g = (grupos.index(v.get("grupo", 1)) * 2.0 * math.pi) / max(1, len(grupos))
        nivel = dists[i]
        j = contadores.get(nivel, 0)
        contadores[nivel] = j + 1
        x, y, z = 7.0 * math.cos(ang), 7.0 * math.sin(ang), 0.0
        if tipo == "force":
            z = 4.0 * math.sin(ang * 3.0 + 0.3)
        elif tipo == "sphere":
            if plano2d:
                cols = math.ceil(math.sqrt(n))
                x, y, z = float(i % cols), float(-(i // cols)), 0.0
            else:
                yy = 1.0 - (2.0 * (i + 0.5)) / n
                r = math.sqrt(max(0.0, 1.0 - yy * yy))
                x, y, z = r * math.cos(i * 2.4), yy, r * math.sin(i * 2.4)
        elif tipo == "spiral":
            x, y, z = math.cos(i * 0.9) * 4.0, i - n / 2.0, math.sin(i * 0.9) * 4.0
        elif tipo == "groups":
            x = math.cos(g) * 6.0 + math.cos(i * 2.4) * 2.0
            y = math.sin(g) * 6.0 + math.sin(i * 2.4) * 2.0
            z = math.sin(i)
        elif tipo == "layers":
            x, y, z = float((i % 4) * 3), float(-(i // 4) * 3), float((i % 3) * 2)
        elif tipo == "levels":
            total_n = sum(1 for val in dists if val == nivel)
            x, y, z = nivel * 4.0, 3.0 * (j - (total_n - 1) / 2.0), nivel * 1.5
        pontos.append([x, y, 0.0 if plano2d else z])
    if tipo == "force":
        pares = [(idx_map[a["de"]], idx_map[a["para"]]) for a in arestas if a["de"] in idx_map and a["para"] in idx_map]
        _grafo_distribuir_forcas(pontos, pares)
    else:
        _grafo_normalizar(pontos, 7.7)
    saida = []
    for i, v in enumerate(vertices):
        nv = dict(v)
        if not nv.get("fixo"):
            nv["x"], nv["y"] = pontos[i][0], pontos[i][1]
            nv["z"] = v.get("z", 0) if plano2d else pontos[i][2]
        saida.append(nv)
    return saida


def _grafo_gerar(modelo, params_raw, plano="3d", semente=None):
    import random
    rng = random.Random(semente)
    padroes = {
        "tree": {"n": 12, "branch": 2},
        "bipartite": {"left": 5, "right": 5},
        "neural": {"layers": "3,5,2", "density": 0.7},
        "smallworld": {"n": 16, "k": 4, "rewire": 0.15},
        "random": {"n": 16, "p": 0.2},
        "hypercube": {"dim": 3},
        "grid": {"x": 3, "y": 3, "z": 2},
        "communities": {"groups": 3, "each": 5, "inside": 0.7, "outside": 0.08},
        "complete": {"n": 8},
        "ring": {"n": 12},
        "star": {"n": 12},
    }
    nomes = {
        "tree": "Árvore", "bipartite": "Bipartido", "neural": "Rede neural",
        "smallworld": "Pequeno mundo", "random": "Aleatório", "hypercube": "Hipercubo",
        "grid": "Grade 3D", "communities": "Comunidades", "complete": "Completo",
        "ring": "Anel", "star": "Estrela",
    }
    cfg = dict(padroes[modelo])
    for item in params_raw:
        if "=" not in item:
            falhar("Use --param chave=valor.")
        k, v = item.split("=", 1)
        if k not in cfg:
            falhar("Parâmetro desconhecido para %s: %s." % (modelo, k))
        cfg[k] = v if k == "layers" else (float(v) if isinstance(cfg[k], float) else int(v))
    if modelo == "hypercube":
        n = 2 ** int(cfg["dim"])
    elif modelo == "grid":
        n = int(cfg["x"]) * int(cfg["y"]) * int(cfg["z"])
    elif modelo == "bipartite":
        n = int(cfg["left"]) + int(cfg["right"])
    elif modelo == "communities":
        n = int(cfg["groups"]) * int(cfg["each"])
    elif modelo == "neural":
        camadas = [int(x) for x in str(cfg["layers"]).split(",")]
        if len(camadas) < 2 or any(c < 1 for c in camadas):
            falhar("Camadas inválidas em --param layers.")
        n = sum(camadas)
    else:
        n = int(cfg["n"])
    if n < 1 or n > 64:
        falhar("Número de vértices fora do limite (1..64).")
    vertices = []
    for i in range(n):
        grupo = (1 if i < int(cfg["left"]) else 2) if modelo == "bipartite" else (
            (i // int(cfg["each"])) + 1 if modelo == "communities" else 1
        )
        vertices.append({"id": "V%d" % (i + 1), "x": 0.0, "y": 0.0, "z": 0.0, "grupo": grupo})
    arestas = []
    pares = set()
    def ligar(a, b):
        if a == b:
            return
        chave = (a, b) if a < b else (b, a)
        if chave in pares:
            return
        pares.add(chave)
        arestas.append({"de": vertices[a]["id"], "para": vertices[b]["id"], "peso": 1})
    if modelo == "tree":
        b = max(1, int(cfg["branch"]))
        for i in range(1, n):
            ligar((i - 1) // b, i)
    elif modelo == "bipartite":
        for i in range(int(cfg["left"])):
            for j in range(int(cfg["left"]), n):
                ligar(i, j)
    elif modelo == "neural":
        camadas = [int(x) for x in str(cfg["layers"]).split(",")]
        off = 0
        for z in range(len(camadas) - 1):
            for i in range(off, off + camadas[z]):
                vertices[i]["grupo"] = z + 1
            for i in range(off + camadas[z], off + camadas[z] + camadas[z + 1]):
                vertices[i]["grupo"] = z + 2
            for i in range(off, off + camadas[z]):
                for j in range(off + camadas[z], off + camadas[z] + camadas[z + 1]):
                    if rng.random() < float(cfg["density"]):
                        ligar(i, j)
            off += camadas[z]
    elif modelo == "hypercube":
        dim = int(cfg["dim"])
        for i in range(n):
            for bit in range(dim):
                if not (i & (1 << bit)):
                    ligar(i, i ^ (1 << bit))
    elif modelo == "grid":
        X, Y, Z = int(cfg["x"]), int(cfg["y"]), int(cfg["z"])
        for z in range(Z):
            for y in range(Y):
                for x in range(X):
                    i = x + X * (y + Y * z)
                    if x + 1 < X: ligar(i, i + 1)
                    if y + 1 < Y: ligar(i, i + X)
                    if z + 1 < Z: ligar(i, i + X * Y)
    elif modelo == "communities":
        for i in range(n):
            for j in range(i + 1, n):
                prob = float(cfg["inside"]) if vertices[i]["grupo"] == vertices[j]["grupo"] else float(cfg["outside"])
                if rng.random() < prob:
                    ligar(i, j)
    elif modelo == "complete":
        for i in range(n):
            for j in range(i + 1, n):
                ligar(i, j)
    elif modelo == "star":
        for i in range(1, n):
            ligar(0, i)
    elif modelo in ("ring", "smallworld"):
        k = 2 if modelo == "ring" else min(n - 1, int(cfg["k"]))
        for i in range(n):
            for d in range(1, k // 2 + 1):
                ligar(i, (i + d) % n)
        if modelo == "smallworld":
            for e in list(arestas):
                if rng.random() < float(cfg["rewire"]):
                    arestas.remove(e)
                    b = rng.randrange(n)
                    alvo = vertices[b]["id"]
                    if alvo != e["de"] and not any(
                        (x["de"] == e["de"] and x["para"] == alvo) or (x["de"] == alvo and x["para"] == e["de"])
                        for x in arestas
                    ):
                        arestas.append({"de": e["de"], "para": alvo, "peso": 1})
    elif modelo == "random":
        for i in range(n):
            for j in range(i + 1, n):
                if rng.random() < float(cfg["p"]):
                    ligar(i, j)
    dirigido = modelo == "neural"
    vertices = _grafo_layout(vertices, arestas, "circle" if modelo == "ring" else "force", plano=plano, dirigido=dirigido)
    return {
        "titulo": nomes[modelo],
        "dirigido": dirigido,
        "pesos": True,
        "plano": plano,
        "vertices": vertices,
        "arestas": arestas,
        "origem": vertices[0]["id"] if vertices else "",
        "destino": vertices[-1]["id"] if vertices else "",
        "passo": 0,
    }


def exportar_grafo_v1(d):
    header = {
        "f": "grafo",
        "v": 1,
        "titulo": d.get("titulo") or "Grafo",
        "dirigido": d.get("dirigido", True),
        "pesos": d.get("pesos", True),
        "plano": d.get("plano", "2d"),
        "modo": d.get("modoInicial", "construir"),
        "zoom": max(0.4, min(2.22, d.get("zoom", 1))),
        "giro": d.get("giro", 25),
        "inclinacao": d.get("inclinacao", 20),
        "rolagem": d.get("rolagem", 0),
        "dx": d.get("dx", 0),
        "dy": d.get("dy", 0),
        "dz": d.get("dz", 0),
        "algoritmo": d.get("algoritmo", "BFS"),
        "velocidade": d.get("velocidade", 800),
        "saltos": d.get("saltos", 2),
        "profundidade": d.get("profundidade", 100),
        "ocultar": d.get("ocultarExterior", False),
        "distancias": d.get("mostrarDistancias", False),
    }
    if d.get("origem"):
        header["origem"] = d["origem"]
    if d.get("destino") or "destino" in d and d.get("vertices"):
        header["destino"] = d["destino"]
    if d.get("passo", 0) > 0:
        header["passo"] = d["passo"]
    linhas = [header]
    for v in d.get("vertices", []):
        linhas.append({"tipo": "vertice", **v})
    for a in d.get("arestas", []):
        linhas.append({"tipo": "aresta", **a})
    return "\n".join(json.dumps(l, ensure_ascii=False, separators=(",", ":")) for l in linhas) + "\n"


def montar_grafo(args, atual=None):
    """Cria, importa ou modifica dados de um bloco de grafos com validação completa."""
    avisos = []
    if args.arquivo:
        texto = ler_texto(args.arquivo)
        try:
            dados = json.loads(texto)
        except json.JSONDecodeError:
            dados = None
        if dados is None or isinstance(dados, dict) and "f" in dados:
            itens = [ler_json(linha) for linha in texto.splitlines() if linha.strip()]
            if not itens or not all(isinstance(r, dict) for r in itens):
                falhar("Esperava registros de grafo.")
            dados = itens[0]
            if dados.pop("f", None) != "grafo" or dados.pop("v", None) != 1:
                falhar("Formato avulso desconhecido. Esperava grafo v1.")
            if "modo" in dados:
                modo = dados.pop("modo")
                if modo in ("construir", "explorar", "demonstrar"):
                    dados["modoInicial"] = modo
                avisos.append("O campo modo foi convertido para modoInicial.")
            for campo in ("reproduzir", "painel", "apresentar", "selecao"):
                if campo in dados:
                    dados.pop(campo)
                    avisos.append("O campo %s é exclusivo do protótipo." % campo)
            if "ocultar" in dados:
                dados["ocultarExterior"] = dados.pop("ocultar")
            if "distancias" in dados:
                dados["mostrarDistancias"] = dados.pop("distancias")
            if dados.get("passo") == "fim":
                dados["passo"] = 10000
            if "vertices" in dados or "arestas" in dados:
                falhar("No grafo v1, use uma linha por vértice ou aresta.")
            dados.update(vertices=[], arestas=[])
            for numero, item in enumerate(itens[1:], 2):
                tipo = item.pop("tipo", None)
                if tipo not in ("vertice", "aresta"):
                    falhar("Registro de grafo inválido na posição %d." % numero)
                if tipo == "vertice" and "z" not in item:
                    item["z"] = 0
                if tipo == "aresta" and "peso" not in item:
                    item["peso"] = 1
                dados["vertices" if tipo == "vertice" else "arestas"].append(item)
    elif args.gerar:
        dados = _grafo_gerar(args.gerar, args.param, plano=args.plano or (atual or {}).get("plano", "3d"), semente=args.semente)
    elif atual is not None:
        dados = json.loads(json.dumps(atual))
    else:
        dados = {"titulo": "", "dirigido": True, "pesos": True, "plano": "2d", "vertices": [], "arestas": []}

    dados.setdefault("vertices", [])
    dados.setdefault("arestas", [])
    tinha_vertices = bool(dados["vertices"])

    # Configurações gerais e câmera
    for attr, campo in (
        ("titulo", "titulo"), ("plano", "plano"), ("modo_inicial", "modoInicial"),
        ("algoritmo", "algoritmo"), ("origem", "origem"), ("destino", "destino"),
        ("passo", "passo"), ("saltos", "saltos"), ("velocidade", "velocidade"),
        ("profundidade", "profundidade"), ("zoom", "zoom"), ("giro", "giro"),
        ("inclinacao", "inclinacao"), ("rolagem", "rolagem"),
        ("dx", "dx"), ("dy", "dy"), ("dz", "dz"),
    ):
        val = getattr(args, attr, None)
        if val is not None:
            dados[campo] = val
    for attr, campo in (
        ("dirigido", "dirigido"), ("pesos", "pesos"), ("por_etapas", "porEtapas"),
        ("ocultar_exterior", "ocultarExterior"), ("mostrar_distancias", "mostrarDistancias"),
    ):
        val = _grafo_bool(getattr(args, attr, None))
        if val is not None:
            dados[campo] = val

    # Adicionar vértices
    for spec in args.add_vertice:
        if ":" in spec:
            vid, coords = spec.split(":", 1)
            partes = [float(p) for p in coords.split(",")]
            if len(partes) != 3:
                falhar("--add-vertice exige ID ou ID:x,y,z.")
            x, y, z = partes
        else:
            vid, x, y, z = spec, 0.0, 0.0, 0.0
        v = {"id": vid, "x": x, "y": y, "z": z}
        if args.rotulo is not None and not args.edit_vertice and not args.edit_aresta: v["rotulo"] = args.rotulo
        if args.cor is not None and not args.edit_vertice and not args.edit_aresta: v["cor"] = args.cor
        if args.grupo is not None and not args.edit_vertice: v["grupo"] = args.grupo
        if args.forma is not None and not args.edit_vertice: v["forma"] = args.forma
        if args.tamanho is not None and not args.edit_vertice: v["tamanho"] = args.tamanho
        if args.fixo is not None and not args.edit_vertice: v["fixo"] = _grafo_bool(args.fixo)
        if args.icone is not None and not args.edit_vertice: v["icone"] = args.icone
        if args.modelo is not None and not args.edit_vertice: v["modelo"] = args.modelo
        dados["vertices"].append(v)

    # Editar vértice
    if args.edit_vertice:
        alvo = next((v for v in dados["vertices"] if v["id"] == args.edit_vertice), None)
        if alvo is None:
            falhar("Vértice inexistente: %s." % args.edit_vertice)
        for attr in ("x", "y", "z", "rotulo", "cor", "grupo", "forma", "tamanho", "icone", "modelo"):
            val = getattr(args, attr, None)
            if val is not None:
                if attr in ("icone", "modelo") and val == "":
                    alvo.pop(attr, None)
                else:
                    alvo[attr] = val
        if args.fixo is not None:
            alvo["fixo"] = _grafo_bool(args.fixo)

    # Editar aresta (antes de renomear, para usar os IDs atuais)
    if args.edit_aresta:
        if ":" not in args.edit_aresta:
            falhar("--edit-aresta exige DE:PARA.")
        de, para = args.edit_aresta.split(":", 1)
        dirigido = dados.get("dirigido", True)
        alvo = next(
            (a for a in dados["arestas"] if (a["de"] == de and a["para"] == para) or (not dirigido and a["de"] == para and a["para"] == de)),
            None,
        )
        if alvo is None:
            falhar("Aresta inexistente: %s." % args.edit_aresta)
        if args.peso is not None: alvo["peso"] = args.peso
        if args.cor is not None: alvo["cor"] = args.cor
        if args.rotulo is not None: alvo["rotulo"] = args.rotulo

    # Renomear vértices
    for spec in args.renomear_vertice:
        if "=" not in spec:
            falhar("Use --renomear-vertice ANTIGO=NOVO.")
        antigo, novo = spec.split("=", 1)
        if not any(v["id"] == antigo for v in dados["vertices"]):
            falhar("Vértice inexistente: %s." % antigo)
        if any(v["id"] == novo for v in dados["vertices"]):
            falhar("Já existe vértice com id %s." % novo)
        for v in dados["vertices"]:
            if v["id"] == antigo:
                v["id"] = novo
        for a in dados["arestas"]:
            if a["de"] == antigo: a["de"] = novo
            if a["para"] == antigo: a["para"] = novo
        if dados.get("origem") == antigo: dados["origem"] = novo
        if dados.get("destino") == antigo: dados["destino"] = novo

    # Remover vértices
    if args.rm_vertice:
        remover = set(args.rm_vertice)
        dados["vertices"] = [v for v in dados["vertices"] if v["id"] not in remover]
        dados["arestas"] = [a for a in dados["arestas"] if a["de"] not in remover and a["para"] not in remover]
        if dados.get("origem") in remover:
            dados["origem"] = dados["vertices"][0]["id"] if dados["vertices"] else ""
        if dados.get("destino") in remover:
            dados["destino"] = dados["vertices"][-1]["id"] if dados["vertices"] else ""

    # Adicionar arestas
    for spec in args.add_aresta:
        partes = spec.split(":")
        if len(partes) not in (2, 3):
            falhar("--add-aresta exige DE:PARA ou DE:PARA:PESO.")
        a = {"de": partes[0], "para": partes[1], "peso": float(partes[2]) if len(partes) == 3 else 1.0}
        dados["arestas"].append(a)

    # Remover arestas
    for spec in args.rm_aresta:
        if ":" not in spec:
            falhar("--rm-aresta exige DE:PARA.")
        de, para = spec.split(":", 1)
        dirigido = dados.get("dirigido", True)
        dados["arestas"] = [
            a for a in dados["arestas"]
            if not ((a["de"] == de and a["para"] == para) or (not dirigido and a["de"] == para and a["para"] == de))
        ]

    # Layout espacial
    if args.layout:
        dados["vertices"] = _grafo_layout(
            dados["vertices"],
            dados["arestas"],
            args.layout,
            plano=dados.get("plano", "2d"),
            dirigido=dados.get("dirigido", True),
            origem=dados.get("origem", ""),
        )

    # Garante origem/destino válidos quando vértices existem
    ids = [v["id"] for v in dados["vertices"]]
    if ids:
        if "origem" not in dados or dados["origem"] == "":
            dados["origem"] = ids[0]
        if "destino" not in dados or (dados["destino"] == "" and not tinha_vertices and args.destino is None):
            dados["destino"] = ids[-1]

    registro = {"i": args.bloco, "T": "grafos", "d": dados}
    esquema, tipos = carregar_esquema()
    if "grafos" not in tipos:
        falhar("Atualize deck.schema.json para incluir o bloco grafos.")
    ramo = tipos["grafos"]
    erro = (conferir_valores(registro, "grafo") or erro_do_esquema(registro, ramo, esquema, "grafo")
            or erro_semantico(registro, ramo, set(), []))
    if erro:
        falhar(erro)
    return registro, avisos


PADROES_CENA3D = {"cena": "", "titulo": "", "etapa": 0, "porEtapas": True, "notas": True, "girar": True, "transicao": 1050}


def listar_cenas3d(disciplina):
    """Cenas do índice publicado no schema, agrupadas por disciplina."""
    _, tipos = carregar_esquema()
    if "cena3d" not in tipos:
        falhar("Atualize deck.schema.json para incluir o bloco cena3d.")
    esquema_d = tipos["cena3d"]["properties"]["d"]
    grupos = [{"id": d["id"], "nome": d["nome"], "cenas": []} for d in esquema_d["x-nuwell-disciplinas"]]
    for cena in esquema_d["x-nuwell-cenas"]:
        next(g for g in grupos if g["id"] == cena["disciplina"])["cenas"].append(
            {"id": cena["id"], "nome": cena["nome"], "dica": cena["dica"], "etapas": cena["etapas"]})
    if disciplina:
        grupos = [g for g in grupos if disciplina.lower() in (g["id"], g["nome"].lower())]
        if not grupos:
            falhar('Disciplina desconhecida "%s". Use cena3d --listar para ver as disciplinas.' % disciplina)
    return [g for g in grupos if g["cenas"]]


def montar_cena3d(args, atual=None):
    """Cria ou atualiza os dados de um bloco de cena 3D, validando como o editor."""
    dados = dict(atual or {})
    if args.arquivo:
        dados["montagem"] = ler_json(ler_texto(args.arquivo))
        dados.pop("cena", None)
    if args.arquivo or args.cena:
        dados.pop("estudio", None)
    if args.cena:
        dados["cena"] = args.cena
        if not args.arquivo:
            dados.pop("montagem", None)
    if not dados.get("cena") and "montagem" not in dados:
        falhar("Informe --cena (veja cena3d --listar) ou --arquivo com uma montagem.")
    for campo, valor in {"etapa": args.etapa, "titulo": args.titulo}.items():
        if valor is not None:
            dados[campo] = valor
    if args.sem_etapas:
        dados["porEtapas"] = False
    if args.sem_notas:
        dados["notas"] = False
    dados = {k: v for k, v in dados.items() if k not in PADROES_CENA3D or PADROES_CENA3D[k] != v}
    registro = {"i": args.bloco, "T": "cena3d", "d": dados}
    esquema, tipos = carregar_esquema()
    if "cena3d" not in tipos:
        falhar("Atualize deck.schema.json para incluir o bloco cena3d.")
    ramo = tipos["cena3d"]
    erro = (conferir_valores(registro, "cena3d") or erro_do_esquema(registro, ramo, esquema, "cena3d")
            or erro_semantico(registro, ramo, set(), []))
    if erro:
        falhar(erro)
    return registro


def executar(args):
    if args.comando == "monitor":
        largura, altura, fonte = detectar_resolucao_monitor()
        return {"ok": True, "largura": largura, "altura": altura, "fonte": fonte}
    if args.comando == "lista" and not args.slide:
        if not re.match(r"^[a-z][a-z0-9-]*$", args.bloco):
            falhar("ID de bloco inválido: use [a-z][a-z0-9-]*.")
        dados, aparencia, avisos = montar_lista(args)
        registro = {"i": args.bloco, "T": "lista", "d": dados, **({"aparencia": aparencia} if aparencia else {})}
        return {"ok": True, "registro": registro, "avisos": avisos}
    if args.comando == "cena3d" and args.listar is not None:
        return {"ok": True, "disciplinas": listar_cenas3d(args.listar)}
    if args.comando == "cena3d" and (not args.bloco or not re.fullmatch(r"[a-z][a-z0-9-]*", args.bloco)):
        falhar("Informe --bloco com um ID válido: [a-z][a-z0-9-]*.")
    if args.comando == "cena3d" and not args.slide:
        return {"ok": True, "registro": montar_cena3d(args)}
    if args.comando == "grafo" and not args.slide:
        registro, avisos = montar_grafo(args)
        return {"ok": True, "registro": registro, "avisos": avisos}
    if args.comando == "timeline" and not args.slide:
        if not re.fullmatch(r"[a-z][a-z0-9-]*", args.bloco):
            falhar("ID de bloco inválido: use [a-z][a-z0-9-]*.")
        dados, avisos = montar_timeline(args)
        return {"ok": True, "registro": {"i": args.bloco, "T": "timeline", "d": dados}, "avisos": avisos}
    if args.comando == "texto" and not args.slide:
        if not re.fullmatch(r"[a-z][a-z0-9-]*", args.bloco):
            falhar("ID de bloco inválido: use [a-z][a-z0-9-]*.")
        dados, aparencia = montar_texto(args)
        registro = {"i": args.bloco, "T": "texto", "d": dados, **({"aparencia": aparencia} if aparencia else {})}
        return {"ok": True, "registro": registro}
    texto = ler_texto(DECK)
    linhas, itens = registros(texto)
    base = revisao(texto)
    resultado = {"ok": True, "projeto": PASTA.name, "revisao": base}
    if args.comando == "listar":
        slides = []
        for _, item in itens[1:]:
            if item.get("T") == "slide":
                slides.append({"id": item["i"], "blocos": []})
            elif slides:
                slides[-1]["blocos"].append({"id": item.get("i"), "tipo": item.get("T")})
        return {**resultado, "titulo": itens[0][1].get("t"), "cabecalho": itens[0][1], "slides": slides}
    if args.comando == "ler":
        if not args.slide:
            return {**resultado, "registro": itens[0][1]}
        _, item = selecionar(itens, args.slide, args.bloco)
        return {**resultado, "registro": item}
    if args.comando == "conferir":
        proposta = ler_texto(args.arquivo)
        if args.servidor:
            validado = pedido(args.servidor, "/api/deck/validar", {"texto": proposta})
        else:
            proprio = os.path.realpath(args.arquivo) == os.path.realpath(DECK)
            validado = validar_offline(proposta, None if proprio else alvos_conhecidos(texto))
        return {**resultado, "validacao": validado}
    if args.comando == "grafo" and args.slide and (args.inspecionar or args.exportar_v1 is not None):
        _, item = selecionar(itens, args.slide, args.bloco)
        if item.get("T") != "grafos":
            falhar("Escolha um bloco de grafos.")
        d = item.get("d", {})
        if args.exportar_v1 is not None:
            ndjson_v1 = exportar_grafo_v1(d)
            if args.exportar_v1 != "-":
                Path(args.exportar_v1).write_text(ndjson_v1, encoding="utf-8")
            return {**resultado, "ndjson": ndjson_v1}
        return {
            **resultado,
            "bloco": args.bloco,
            "vertices": len(d.get("vertices", [])),
            "arestas": len(d.get("arestas", [])),
            "dirigido": d.get("dirigido", True),
            "plano": d.get("plano", "2d"),
            "algoritmo": d.get("algoritmo", "BFS"),
            "origem": d.get("origem", ""),
            "destino": d.get("destino", ""),
            "passo": d.get("passo", 0),
            "dados": d,
        }
    if args.comando in ("lista", "timeline", "texto", "grafo", "cena3d") and not args.base:
        falhar("Com --slide, informe --base (a revisão lida em listar ou ler).")
    if args.base != base:
        falhar("A revisão mudou. Leia o deck atual antes de preparar outra alteração.")
    avisos = []
    if args.comando == "grafo":
        indice, item = selecionar(itens, args.slide, args.bloco)
        if item["T"] != "grafos":
            falhar("Escolha um bloco de grafos.")
        registro, avisos = montar_grafo(args, item.get("d"))
        item["d"] = registro["d"]
        linhas[indice] = linha_json(item, linhas[indice])
        proposto = "".join(linhas)
    elif args.comando == "cena3d":
        indice, item = selecionar(itens, args.slide, args.bloco)
        if item["T"] != "cena3d":
            falhar("O bloco %s é do tipo %s, não cena3d." % (args.bloco, item.get("T")))
        item["d"] = montar_cena3d(args, item.get("d"))["d"]
        linhas[indice] = linha_json(item, linhas[indice])
        proposto = "".join(linhas)
    elif args.comando == "timeline":
        indice, item = selecionar(itens, args.slide, args.bloco)
        if item.get("T") != "timeline":
            falhar("O bloco %s é do tipo %s, não timeline." % (args.bloco, item.get("T")))
        item["d"], avisos = montar_timeline(args, item.get("d"))
        linhas[indice] = linha_json(item, linhas[indice])
        proposto = "".join(linhas)
    elif args.comando == "lista":
        indice, item = selecionar(itens, args.slide, args.bloco)
        if item.get("T") != "lista":
            falhar("O bloco %s é do tipo %s, não lista." % (args.bloco, item.get("T")))
        dados, aparencia, avisos = montar_lista(args, item.get("d"), item.get("aparencia"))
        item["d"] = dados
        if aparencia:
            item["aparencia"] = aparencia
        else:
            item.pop("aparencia", None)
        linhas[indice] = linha_json(item, linhas[indice])
        proposto = "".join(linhas)
    elif args.comando == "texto":
        indice, item = selecionar(itens, args.slide, args.bloco)
        if not isinstance(item.get("d"), dict):
            falhar("O bloco %s não possui dados textuais editáveis." % args.bloco)
        dados, aparencia = montar_texto(args, item.get("d"), item.get("aparencia"))
        item["d"] = dados
        if aparencia:
            item["aparencia"] = aparencia
        else:
            item.pop("aparencia", None)
        linhas[indice] = linha_json(item, linhas[indice])
        proposto = "".join(linhas)
    elif args.comando == "slide":
        indice, item = selecionar(itens, args.slide)
        item["d"] = montar_slide(item.get("d"), args)
        linhas[indice] = linha_json(item, linhas[indice])
        proposto = "".join(linhas)
    elif args.comando == "alterar":
        if not (args.dados_arquivo or args.remover or args.aparencia_arquivo or args.grade_arquivo):
            falhar("Informe --dados-arquivo, --remover, --aparencia-arquivo ou --grade-arquivo.")
        indice, item = selecionar(itens, args.slide, args.bloco)
        if not isinstance(item.get("d"), dict):
            falhar("O registro não contém dados editáveis.")
        if args.dados_arquivo:
            item["d"] = mesclar(item["d"], ler_json(ler_texto(args.dados_arquivo)), "dados")
        for campo in args.remover or []:
            item["d"].pop(campo, None)
        if args.aparencia_arquivo:
            if not args.bloco:
                falhar("--aparencia-arquivo vale só para blocos; no slide use os campos de `d`.")
            aparencia = mesclar(item.get("aparencia"), ler_json(ler_texto(args.aparencia_arquivo)), "aparência")
            if aparencia:
                item["aparencia"] = aparencia
            else:
                item.pop("aparencia", None)
        if args.grade_arquivo:
            if args.bloco:
                falhar("--grade-arquivo vale só para o slide (omita --bloco).")
            item["g"] = mesclar(item.get("g"), ler_json(ler_texto(args.grade_arquivo)), "grade")
        linhas[indice] = linha_json(item, linhas[indice])
        proposto = "".join(linhas)
    elif args.comando == "deck":
        linhas[0] = linha_json(montar_cabecalho(itens[0][1], args), linhas[0])
        proposto = "".join(linhas)
    else:
        proposto = ler_texto(args.arquivo)
    if args.servidor:
        pedido(args.servidor, "/api/deck/validar", {"texto": proposto})
    else:
        validar_offline(proposto, alvos_conhecidos(texto))
    if avisos:
        resultado["avisos"] = avisos
    if args.simular:
        return {**resultado, "simulacao": True, "revisaoProposta": revisao(proposto)}
    if not args.servidor:
        nova = gravar_offline(proposto, base)
        return {**resultado, "revisao": nova, "backup": str(DECK) + ".backup"}
    caminho = "/api/projetos/" + quote(PASTA.name, safe="")
    atual = pedido(args.servidor, caminho)
    if atual.get("revisao") != base or revisao(ler_texto(DECK)) != base:
        falhar("A revisão mudou no editor. Leia novamente antes de aplicar.")
    with trava():
        backup(texto)
    salvo = pedido(args.servidor, caminho, {"texto": proposto, "revisao": base}, "PUT")
    return {**resultado, "revisao": salvo["revisao"], "backup": str(DECK) + ".backup"}


if __name__ == "__main__":
    try:
        print(json.dumps(main(), ensure_ascii=False, allow_nan=False))
    except (ValueError, OSError, KeyError, RecursionError) as erro:
        print(json.dumps({"ok": False, "erro": str(erro), **MODO}, ensure_ascii=False))
        sys.exit(1)
