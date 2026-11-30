import type { AlvoEquacao, DocumentoAnotacoesEquacao, EstiloAnotacoes, SeletorResolvidoEquacao } from './types.ts';
import { analisarEstruturaEquacao } from './structure.ts';

const ESTILOS: readonly EstiloAnotacoes[] = ['chamadas', 'chaves', 'margem', 'proximos'];
export const LIMITES_ANOTACOES = Object.freeze({
  alvos: 64,
  comentarios: 6,
  marcas: 64,
  titulo: 80,
  texto: 240,
  rotulo: 80,
  fonte: 20000,
  anteriorProfundidade: 8,
  anteriorNos: 512,
  id: 128,
});
const ID_VALIDO = /^[A-Za-z0-9][A-Za-z0-9_-]{0,127}$/;
const HEX_COR = /^#[0-9a-f]{6}$/i;
const registro = (v: unknown): v is Record<string, unknown> => typeof v === 'object' && v !== null && !Array.isArray(v);
const extra = (v: Record<string, unknown>, permitidos: readonly string[]) =>
  Object.keys(v).find((k) => !permitidos.includes(k));
const inteiro = (v: unknown): v is number => Number.isInteger(v);
const anteriorValido = (value: unknown, depth = 0, state = { nodes: 0 }): boolean => {
  if (++state.nodes > LIMITES_ANOTACOES.anteriorNos || depth > LIMITES_ANOTACOES.anteriorProfundidade) return false;
  if (value === null || typeof value === 'string' || typeof value === 'boolean')
    return typeof value !== 'string' || Array.from(value).length <= LIMITES_ANOTACOES.fonte;
  if (typeof value === 'number') return Number.isFinite(value);
  if (Array.isArray(value)) return value.every((item) => anteriorValido(item, depth + 1, state));
  if (!registro(value)) return false;
  return Object.entries(value).every(
    ([key, item]) => Array.from(key).length <= LIMITES_ANOTACOES.id && anteriorValido(item, depth + 1, state),
  );
};
const objetoPendenteValido = (value: unknown): boolean => {
  if (!registro(value) || typeof value.tipo !== 'string') return false;
  if (value.tipo === 'trecho' || value.tipo === 'matriz')
    return (
      !extra(value, ['tipo', 'inicio', 'fim', 'latex']) &&
      inteiro(value.inicio) &&
      inteiro(value.fim) &&
      value.inicio >= 0 &&
      value.fim > value.inicio &&
      value.fim <= LIMITES_ANOTACOES.fonte &&
      typeof value.latex === 'string' &&
      Array.from(value.latex).length <= LIMITES_ANOTACOES.fonte &&
      value.fim - value.inicio === Array.from(value.latex).length
    );
  if (value.tipo === 'regiaoMatriz')
    return (
      !extra(value, ['tipo', 'matriz', 'linhas', 'colunas']) &&
      typeof value.matriz === 'string' &&
      ID_VALIDO.test(value.matriz) &&
      !rangeErro(value.linhas) &&
      !rangeErro(value.colunas) &&
      (value.linhas as number[])[1]! <= LIMITES_ANOTACOES.fonte &&
      (value.colunas as number[])[1]! <= LIMITES_ANOTACOES.fonte
    );
  return false;
};
const copiarSeletorAnterior = (value: unknown): SeletorResolvidoEquacao => {
  if (!registro(value)) throw new TypeError('seletor anterior inválido.');
  if (
    (value.tipo === 'trecho' || value.tipo === 'matriz') &&
    typeof value.inicio === 'number' &&
    typeof value.fim === 'number' &&
    typeof value.latex === 'string'
  ) {
    return { tipo: value.tipo, inicio: value.inicio, fim: value.fim, latex: value.latex };
  }
  if (
    value.tipo === 'regiaoMatriz' &&
    typeof value.matriz === 'string' &&
    Array.isArray(value.linhas) &&
    Array.isArray(value.colunas)
  ) {
    return {
      tipo: value.tipo,
      matriz: value.matriz,
      linhas: [...value.linhas] as [number, number],
      colunas: [...value.colunas] as [number, number],
    };
  }
  throw new TypeError('seletor anterior inválido.');
};
const copiarSeletor = (
  seletor: DocumentoAnotacoesEquacao['alvos'][number]['seletor'],
): DocumentoAnotacoesEquacao['alvos'][number]['seletor'] => {
  if (seletor.tipo === 'pendente')
    return {
      tipo: 'pendente',
      motivo: seletor.motivo,
      ...(seletor.anterior !== undefined && { anterior: copiarSeletorAnterior(seletor.anterior) }),
    };
  if (seletor.tipo === 'regiaoMatriz')
    return { tipo: seletor.tipo, matriz: seletor.matriz, linhas: [...seletor.linhas], colunas: [...seletor.colunas] };
  return { tipo: seletor.tipo, inicio: seletor.inicio, fim: seletor.fim, latex: seletor.latex };
};
const rangeErro = (v: unknown): string | null => {
  if (!Array.isArray(v) || v.length !== 2 || !inteiro(v[0]) || !inteiro(v[1]) || v[0] < 0 || v[1] <= v[0])
    return 'precisa ser um intervalo de inteiros base zero, não vazio e com fim exclusivo.';
  return null;
};

export function criarDocumentoAnotacoes(): DocumentoAnotacoesEquacao {
  return { estilo: 'proximos', alvos: [], comentarios: [] };
}

/** Validate the persisted document against the exact Unicode-code-point LaTeX source. */
export function validarDocumentoAnotacoes(value: unknown, latex: string): string | null {
  if (!registro(value)) return 'anotacoesEquacao precisa ser um objeto.';
  if (typeof latex !== 'string') return 'a fonte LaTeX precisa ser texto.';
  if (Array.from(latex).length > LIMITES_ANOTACOES.fonte)
    return `a fonte LaTeX pode ter no máximo ${LIMITES_ANOTACOES.fonte} pontos de código.`;
  const unknown = extra(value, ['estilo', 'alvos', 'comentarios', 'marcas']);
  if (unknown) return `campo desconhecido: "${unknown}".`;
  if (!ESTILOS.includes(value.estilo as EstiloAnotacoes)) return 'estilo de anotações inválido.';
  if (!Array.isArray(value.alvos)) return 'alvos precisa ser uma lista.';
  if (value.alvos.length > LIMITES_ANOTACOES.alvos)
    return `o documento aceita no máximo ${LIMITES_ANOTACOES.alvos} alvos.`;
  if (!Array.isArray(value.comentarios)) return 'comentarios precisa ser uma lista.';
  if (value.comentarios.length > LIMITES_ANOTACOES.comentarios)
    return `o documento aceita no máximo ${LIMITES_ANOTACOES.comentarios} comentários.`;
  if (value.marcas !== undefined && !Array.isArray(value.marcas)) return 'marcas precisa ser uma lista.';
  if (Array.isArray(value.marcas) && value.marcas.length > LIMITES_ANOTACOES.marcas)
    return `o documento aceita no máximo ${LIMITES_ANOTACOES.marcas} marcas.`;
  const idsAlvo = new Set<string>();
  const idsUsados = new Set<string>();
  const codepoints = Array.from(latex);
  let estrutura: ReturnType<typeof analisarEstruturaEquacao>;
  try {
    estrutura = analisarEstruturaEquacao(latex);
  } catch {
    estrutura = { nos: [], matrizes: [] } as ReturnType<typeof analisarEstruturaEquacao>;
  }
  for (const [i, raw] of value.alvos.entries()) {
    if (!registro(raw)) return `alvos[${i}] precisa ser um objeto.`;
    if (extra(raw, ['id', 'seletor'])) return `alvos[${i}] contém campo desconhecido.`;
    if (typeof raw.id !== 'string' || !ID_VALIDO.test(raw.id))
      return `alvos[${i}].id precisa seguir o formato de identificador sem espaços.`;
    if (idsUsados.has(raw.id)) return `id repetido: "${raw.id}".`;
    idsAlvo.add(raw.id);
    idsUsados.add(raw.id);
    const s = raw.seletor;
    if (!registro(s)) return `alvos[${i}].seletor precisa ser um objeto.`;
    if (s.tipo === 'pendente') {
      if (extra(s, ['tipo', 'motivo', 'anterior'])) return `alvos[${i}].seletor contém campo desconhecido.`;
      if (typeof s.motivo !== 'string' || !s.motivo.trim())
        return `alvos[${i}].seletor.motivo precisa ser texto não vazio.`;
      if (s.anterior !== undefined && (!anteriorValido(s.anterior) || !objetoPendenteValido(s.anterior)))
        return `alvos[${i}].seletor.anterior precisa ser um seletor resolvido JSON seguro com profundidade máxima ${LIMITES_ANOTACOES.anteriorProfundidade}.`;
      continue;
    }
    if (s.tipo === 'trecho' || s.tipo === 'matriz') {
      if (extra(s, ['tipo', 'inicio', 'fim', 'latex'])) return `alvos[${i}].seletor contém campo desconhecido.`;
      const inicio = s.inicio;
      const fim = s.fim;
      if (!inteiro(inicio) || !inteiro(fim) || inicio < 0 || fim <= inicio || fim > codepoints.length)
        return `alvos[${i}] tem intervalo inválido na fonte LaTeX.`;
      if (typeof s.latex !== 'string' || codepoints.slice(inicio as number, fim as number).join('') !== s.latex)
        return `alvos[${i}].seletor.latex não corresponde ao intervalo da fonte.`;
      if (!estrutura.nos.some((no) => no.inicio === inicio && no.fim === fim && no.latex === s.latex))
        return `alvos[${i}] não corresponde a um nó estrutural selecionável.`;
      if (
        s.tipo === 'matriz' &&
        !estrutura.matrizes.some((m) => m.inicio === inicio && m.fim === fim && m.latex === s.latex)
      )
        return `alvos[${i}] não corresponde a uma matriz estrutural da equação.`;
      continue;
    }
    if (s.tipo === 'regiaoMatriz') {
      if (extra(s, ['tipo', 'matriz', 'linhas', 'colunas'])) return `alvos[${i}].seletor contém campo desconhecido.`;
      if (typeof s.matriz !== 'string' || !s.matriz)
        return `alvos[${i}].seletor.matriz precisa identificar um alvo matriz.`;
      if (rangeErro(s.linhas) || rangeErro(s.colunas))
        return `alvos[${i}] tem intervalo de linhas ou colunas inválido.`;
      const [, linhasFim] = s.linhas as [number, number];
      const [, colunasFim] = s.colunas as [number, number];
      const matrizAlvo = value.alvos.find((a) => registro(a) && a.id === s.matriz) as AlvoEquacao | undefined;
      if (!matrizAlvo || !registro(matrizAlvo.seletor) || matrizAlvo.seletor.tipo !== 'matriz')
        return `alvos[${i}].seletor.matriz precisa referenciar um alvo matriz.`;
      const matrizSeletor = matrizAlvo.seletor;
      const matrizReal = estrutura.matrizes.find(
        (m) => m.inicio === matrizSeletor.inicio && m.fim === matrizSeletor.fim && m.latex === matrizSeletor.latex,
      );
      if (!matrizReal) return `alvos[${i}].seletor.matriz não resolve para uma matriz estrutural.`;
      if (linhasFim > matrizReal.linhas || colunasFim > matrizReal.colunas)
        return `alvos[${i}] excede as dimensões da matriz (${matrizReal.linhas} × ${matrizReal.colunas}).`;
      continue;
    }
    return `alvos[${i}].seletor.tipo inválido.`;
  }
  for (const [i, raw] of value.comentarios.entries()) {
    if (!registro(raw)) return `comentarios[${i}] precisa ser um objeto.`;
    if (extra(raw, ['id', 'alvo', 'titulo', 'texto', 'cor', 'preferencia', 'posicoes']))
      return `comentarios[${i}] contém campo desconhecido.`;
    if (typeof raw.id !== 'string' || !ID_VALIDO.test(raw.id) || idsUsados.has(raw.id))
      return `comentarios[${i}].id está vazio, inválido ou repetido.`;
    idsUsados.add(raw.id);
    if (typeof raw.alvo !== 'string' || !idsAlvo.has(raw.alvo))
      return `comentarios[${i}].alvo não referencia um alvo existente.`;
    if (typeof raw.titulo !== 'string' || Array.from(raw.titulo).length > LIMITES_ANOTACOES.titulo)
      return `comentarios[${i}].titulo precisa ter até ${LIMITES_ANOTACOES.titulo} caracteres.`;
    if (
      raw.texto !== undefined &&
      (typeof raw.texto !== 'string' || Array.from(raw.texto).length > LIMITES_ANOTACOES.texto)
    )
      return `comentarios[${i}].texto precisa ter até ${LIMITES_ANOTACOES.texto} caracteres.`;
    if (raw.cor !== undefined && (typeof raw.cor !== 'string' || !HEX_COR.test(raw.cor)))
      return `comentarios[${i}].cor precisa usar #rrggbb.`;
    if (raw.preferencia !== undefined && !['auto', 'acima', 'abaixo'].includes(String(raw.preferencia)))
      return `comentarios[${i}].preferencia inválida.`;
    if (raw.posicoes !== undefined) {
      if (!registro(raw.posicoes)) return `comentarios[${i}].posicoes precisa ser um objeto.`;
      for (const [style, p] of Object.entries(raw.posicoes)) {
        if (
          !ESTILOS.includes(style as EstiloAnotacoes) ||
          !registro(p) ||
          extra(p, ['x', 'y']) ||
          !Number.isFinite(p.x) ||
          !Number.isFinite(p.y) ||
          (p.x as number) < 0 ||
          (p.x as number) > 1 ||
          (p.y as number) < 0 ||
          (p.y as number) > 1
        )
          return `comentarios[${i}].posicoes contém coordenadas inválidas.`;
      }
    }
  }
  for (const [i, raw] of (value.marcas ?? []).entries()) {
    if (!registro(raw)) return `marcas[${i}] precisa ser um objeto.`;
    if (extra(raw, ['id', 'alvo', 'tipo', 'cor', 'rotulo'])) return `marcas[${i}] contém campo desconhecido.`;
    if (typeof raw.id !== 'string' || !ID_VALIDO.test(raw.id) || idsUsados.has(raw.id))
      return `marcas[${i}].id está vazio, inválido ou repetido.`;
    idsUsados.add(raw.id);
    if (typeof raw.alvo !== 'string' || !idsAlvo.has(raw.alvo))
      return `marcas[${i}].alvo não referencia um alvo existente.`;
    if (!['cor', 'seta', 'chave', 'rotulo'].includes(String(raw.tipo))) return `marcas[${i}].tipo inválido.`;
    if (typeof raw.cor !== 'string' || !HEX_COR.test(raw.cor)) return `marcas[${i}].cor precisa usar #rrggbb.`;
    if (
      raw.rotulo !== undefined &&
      (typeof raw.rotulo !== 'string' || Array.from(raw.rotulo).length > LIMITES_ANOTACOES.rotulo)
    )
      return `marcas[${i}].rotulo precisa ter até ${LIMITES_ANOTACOES.rotulo} caracteres.`;
    if (raw.tipo === 'rotulo' && (typeof raw.rotulo !== 'string' || !raw.rotulo.trim()))
      return `marcas[${i}].rotulo é obrigatório para marcas do tipo rotulo.`;
  }
  return null;
}

export function canonizarDocumentoAnotacoes(documento: DocumentoAnotacoesEquacao): DocumentoAnotacoesEquacao {
  const canonical: DocumentoAnotacoesEquacao = {
    estilo: documento.estilo,
    alvos: documento.alvos.map(({ id, seletor }) => ({ id, seletor: copiarSeletor(seletor) })),
    comentarios: documento.comentarios.map(({ id, alvo, titulo, texto, cor, preferencia, posicoes }) => ({
      id,
      alvo,
      titulo,
      ...(texto !== undefined && texto !== '' && { texto }),
      ...(cor !== undefined && { cor }),
      ...(preferencia !== undefined && preferencia !== 'auto' && { preferencia }),
      ...(posicoes !== undefined &&
        Object.keys(posicoes).length > 0 && {
          posicoes: Object.fromEntries(
            Object.entries(posicoes).map(([estilo, posicao]) => [estilo, { x: posicao.x, y: posicao.y }]),
          ) as typeof posicoes,
        }),
    })),
  };
  if (documento.marcas?.length)
    canonical.marcas = documento.marcas.map(({ id, alvo, tipo, cor, rotulo }) => ({
      id,
      alvo,
      tipo,
      cor,
      ...(rotulo !== undefined && { rotulo }),
    }));
  return canonical;
}
