import type { AlvoEquacao, DocumentoAnotacoesEquacao, SeletorEquacao, SeletorResolvidoEquacao } from './types.ts';
import { analisarEstruturaEquacao, type EstruturaEquacao, type MatrizEquacao } from './structure.ts';

export interface RegiaoMatrizResolvida {
  matriz: MatrizEquacao;
  linhas: [number, number];
  colunas: [number, number];
  celulas: MatrizEquacao['celulas'];
  inicio: number;
  fim: number;
}

/** Cópia de dados JSON por leitura de propriedades; funciona com proxies reativos Svelte. */
function clonarDados<T>(valor: T, vistos = new WeakMap<object, unknown>()): T {
  if (valor === null || typeof valor !== 'object') return valor;
  const objeto = valor as object;
  const existente = vistos.get(objeto);
  if (existente) return existente as T;
  if (Array.isArray(valor)) {
    const copia: unknown[] = [];
    vistos.set(objeto, copia);
    for (const item of valor) copia.push(clonarDados(item, vistos));
    return copia as T;
  }
  const copia: Record<string, unknown> = {};
  vistos.set(objeto, copia);
  for (const [chave, item] of Object.entries(valor)) copia[chave] = clonarDados(item, vistos);
  return copia as T;
}

/** Resolve uma seleção retangular apenas se a referência e os limites forem válidos. */
export function resolverRegiaoMatriz(
  seletor: Extract<SeletorEquacao, { tipo: 'regiaoMatriz' }>,
  estrutura: EstruturaEquacao,
  alvos: readonly AlvoEquacao[],
): RegiaoMatrizResolvida | undefined {
  const alvoMatriz = alvos.find((alvo) => alvo.id === seletor.matriz && alvo.seletor.tipo === 'matriz');
  const seletorMatriz = alvoMatriz?.seletor;
  if (!seletorMatriz || seletorMatriz.tipo !== 'matriz' || !('inicio' in seletorMatriz)) return undefined;
  const matriz = estrutura.matrizes.find(
    (item) =>
      item.inicio === seletorMatriz.inicio && item.fim === seletorMatriz.fim && item.latex === seletorMatriz.latex,
  );
  const [linhaInicio, linhaFim] = seletor.linhas;
  const [colunaInicio, colunaFim] = seletor.colunas;
  if (
    !matriz ||
    !Number.isInteger(linhaInicio) ||
    !Number.isInteger(linhaFim) ||
    !Number.isInteger(colunaInicio) ||
    !Number.isInteger(colunaFim)
  )
    return undefined;
  if (
    linhaInicio < 0 ||
    colunaInicio < 0 ||
    linhaFim <= linhaInicio ||
    colunaFim <= colunaInicio ||
    linhaFim > matriz.linhas ||
    colunaFim > matriz.colunas
  )
    return undefined;
  const celulas = matriz.celulas.filter(
    (c) => c.linha >= linhaInicio && c.linha < linhaFim && c.coluna >= colunaInicio && c.coluna < colunaFim,
  );
  if (celulas.length !== (linhaFim - linhaInicio) * (colunaFim - colunaInicio)) return undefined;
  return {
    matriz,
    linhas: [...seletor.linhas],
    colunas: [...seletor.colunas],
    celulas,
    inicio: Math.min(...celulas.map((c) => c.inicio)),
    fim: Math.max(...celulas.map((c) => c.fim)),
  };
}

function pendente(anterior: SeletorResolvidoEquacao, motivo: string): SeletorEquacao {
  return { tipo: 'pendente', motivo, anterior: clonarDados(anterior) };
}

function diff(aa: string[], bb: string[]): { prefixo: number; sufixoA: number; sufixoB: number } {
  let prefixo = 0;
  while (prefixo < aa.length && prefixo < bb.length && aa[prefixo] === bb[prefixo]) prefixo++;
  let sufixo = 0;
  // Compute the suffix independently from the prefix to expose competing alignments.
  while (sufixo < aa.length && sufixo < bb.length && aa[aa.length - 1 - sufixo] === bb[bb.length - 1 - sufixo])
    sufixo++;
  return { prefixo, sufixoA: aa.length - sufixo, sufixoB: bb.length - sufixo };
}

interface ContextoReconciliacao {
  a: string[];
  b: string[];
  prefixo: number;
  sufixoA: number;
  sufixoB: number;
  estruturaAntes: EstruturaEquacao;
  estruturaDepois: EstruturaEquacao;
}

function criarContexto(latexAntes: string, latexDepois: string): ContextoReconciliacao {
  const a = Array.from(latexAntes),
    b = Array.from(latexDepois);
  const alinhamento = diff(a, b);
  const estruturaAntes = analisarEstruturaEquacao(latexAntes);
  return {
    a,
    b,
    ...alinhamento,
    estruturaAntes,
    estruturaDepois: latexAntes === latexDepois ? estruturaAntes : analisarEstruturaEquacao(latexDepois),
  };
}

/** Remapeia somente intervalos fora da edição inequívoca; alterações internas viram pendência. */
function reconciliarSeletor(
  seletor: SeletorEquacao,
  latexAntes: string,
  latexDepois: string,
  alvosAntes: readonly AlvoEquacao[] = [],
  alvosDepois: readonly AlvoEquacao[] = [],
  contextoRecebido?: ContextoReconciliacao,
): SeletorEquacao {
  if (seletor.tipo === 'pendente') return { ...seletor, anterior: clonarDados(seletor.anterior) };
  const contexto = contextoRecebido ?? criarContexto(latexAntes, latexDepois);
  const mapear = (inicio: number, fim: number): [number, number] | undefined => {
    if (inicio < 0 || fim <= inicio || fim > contexto.a.length) return undefined;
    const prefixoMapeado = fim <= contexto.prefixo ? ([inicio, fim] as [number, number]) : undefined;
    const sufixoMapeado =
      inicio >= contexto.sufixoA
        ? ([inicio + contexto.sufixoB - contexto.sufixoA, fim + contexto.sufixoB - contexto.sufixoA] as [
            number,
            number,
          ])
        : undefined;
    if (
      prefixoMapeado &&
      sufixoMapeado &&
      (prefixoMapeado[0] !== sufixoMapeado[0] || prefixoMapeado[1] !== sufixoMapeado[1])
    )
      return undefined;
    if (prefixoMapeado) return prefixoMapeado;
    if (sufixoMapeado) return sufixoMapeado;
    return undefined;
  };

  if (seletor.tipo === 'trecho' || seletor.tipo === 'matriz') {
    const intervalo = mapear(seletor.inicio, seletor.fim);
    if (!intervalo) return pendente(seletor, 'A edição alterou ou atravessou o alvo; reassocie manualmente.');
    const trecho = contexto.b.slice(intervalo[0], intervalo[1]).join('');
    if (trecho !== seletor.latex)
      return pendente(seletor, 'O conteúdo esperado do alvo não corresponde mais à equação.');
    const noNovo = contexto.estruturaDepois.nos.some(
      (no) => no.inicio === intervalo[0] && no.fim === intervalo[1] && no.latex === trecho,
    );
    if (!noNovo)
      return pendente(seletor, 'O alvo não corresponde a um nó estrutural após a edição; reassocie manualmente.');
    if (
      seletor.tipo === 'matriz' &&
      !contexto.estruturaDepois.matrizes.some(
        (m) => m.inicio === intervalo[0] && m.fim === intervalo[1] && m.latex === trecho,
      )
    )
      return pendente(seletor, 'A estrutura da matriz mudou; reassocie manualmente.');
    return { ...seletor, inicio: intervalo[0], fim: intervalo[1] };
  }
  if (!('linhas' in seletor)) return pendente(seletor, 'Tipo de seletor não suportado para região de matriz.');

  const anterior = contexto.estruturaAntes;
  const estruturaNova = contexto.estruturaDepois;
  const alvoMatrizAntes = alvosAntes.find((alvo) => alvo.id === seletor.matriz && alvo.seletor.tipo === 'matriz');
  const alvoMatrizDepois = alvosDepois.find((alvo) => alvo.id === seletor.matriz && alvo.seletor.tipo === 'matriz');
  const seletorMatrizAntes = alvoMatrizAntes?.seletor;
  const seletorMatrizDepois = alvoMatrizDepois?.seletor;
  if (!seletorMatrizAntes || seletorMatrizAntes.tipo !== 'matriz' || !('inicio' in seletorMatrizAntes))
    return pendente(seletor, 'O alvo de matriz referenciado não existe; reassocie manualmente.');
  if (!seletorMatrizDepois || seletorMatrizDepois.tipo !== 'matriz' || !('inicio' in seletorMatrizDepois))
    return pendente(seletor, 'O alvo de matriz referenciado está pendente; reassocie manualmente.');
  const matrizAntiga = anterior.matrizes.find(
    (m) =>
      m.inicio === seletorMatrizAntes.inicio &&
      m.fim === seletorMatrizAntes.fim &&
      m.latex === seletorMatrizAntes.latex,
  );
  if (!matrizAntiga) return pendente(seletor, 'A matriz referenciada não existe mais; reassocie manualmente.');
  const intervalo = mapear(matrizAntiga.inicio, matrizAntiga.fim);
  if (!intervalo) return pendente(seletor, 'A edição alterou ou atravessou a matriz; reassocie manualmente.');
  const matrizNova = estruturaNova.matrizes.find(
    (m) =>
      m.inicio === seletorMatrizDepois.inicio &&
      m.fim === seletorMatrizDepois.fim &&
      m.latex === seletorMatrizDepois.latex,
  );
  if (!matrizNova || seletor.linhas[1] > matrizNova.linhas || seletor.colunas[1] > matrizNova.colunas)
    return pendente(seletor, 'A estrutura da matriz mudou; reassocie manualmente.');
  return { ...seletor };
}

export function reconciliarAlvoEquacao(
  seletor: SeletorEquacao,
  latexAntes: string,
  latexDepois: string,
  alvosAntes: readonly AlvoEquacao[] = [],
  alvosDepois: readonly AlvoEquacao[] = [],
): SeletorEquacao {
  if (seletor.tipo === 'pendente') return reconciliarSeletor(seletor, latexAntes, latexDepois, alvosAntes, alvosDepois);
  return reconciliarSeletor(
    seletor,
    latexAntes,
    latexDepois,
    alvosAntes,
    alvosDepois,
    criarContexto(latexAntes, latexDepois),
  );
}

/** Reconcilia alvos base primeiro; regiões mantêm a referência persistente e dependem do alvo matriz. */
export function reconciliarDocumentoAnotacoes(
  documento: DocumentoAnotacoesEquacao,
  latexAntes: string,
  latexDepois: string,
): DocumentoAnotacoesEquacao {
  const alvosAntes = clonarDados(documento.alvos);
  const alvosDepois = clonarDados(documento.alvos);
  const contexto = criarContexto(latexAntes, latexDepois);
  for (let i = 0; i < alvosDepois.length; i++) {
    if (alvosAntes[i]?.seletor.tipo !== 'regiaoMatriz') {
      alvosDepois[i].seletor = reconciliarSeletor(alvosAntes[i].seletor, latexAntes, latexDepois, [], [], contexto);
    }
  }
  for (let i = 0; i < alvosDepois.length; i++) {
    const anterior = alvosAntes[i];
    if (anterior.seletor.tipo === 'regiaoMatriz') {
      alvosDepois[i].seletor = reconciliarSeletor(
        anterior.seletor,
        latexAntes,
        latexDepois,
        alvosAntes,
        alvosDepois,
        contexto,
      );
    }
  }
  return { ...clonarDados(documento), alvos: alvosDepois };
}
