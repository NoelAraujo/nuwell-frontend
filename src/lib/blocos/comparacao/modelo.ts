/** Contrato persistente do comparador. Não contém seleção, arraste ou reprodução atual. */
export interface DadosComparacao {
  inicial: CamadaComparacao;
  revelada: CamadaComparacao;
  anotacoes: AnotacaoComparacao[];
  revelacao: RevelacaoComparacao;
}

export interface PontoComparacao {
  x: number;
  y: number;
}
export type LadoComparacao = 'inicial' | 'revelada';
export interface CamadaComparacao {
  /** Referência relativa no projeto; vazio representa imagem ainda não fornecida. */
  imagem: string;
  nome: string;
  descricao: string;
  credito: string;
  transformacao: {
    encaixe: 'conter' | 'cobrir';
    /** Fator, 1 = 100%. */
    ampliacao: number;
    /** Frações do quadro, entre -0.5 e 0.5; não são pixels. */
    deslocamento: PontoComparacao;
  };
}

export interface AnotacaoComparacao {
  id: string;
  camada: LadoComparacao;
  texto: string;
  /** Coordenadas normalizadas na imagem original. */
  ponto: PontoComparacao;
  /** Coordenadas normalizadas da caixa do rótulo no quadro do bloco. */
  caixa: PontoComparacao;
}

export interface RevelacaoComparacao {
  direcao: 'vertical' | 'horizontal';
  /** Percentual do quadro ocupado pela camada inicial, de 0 a 100. */
  posicaoInicial: number;
  modo: 'manual' | 'automatico';
  /** Segundos, de 1 a 30. */
  duracao: number;
}

export const LIMITES_COMPARACAO = {
  anotacoes: 50,
  texto: 500,
  nome: 80,
  descricao: 2000,
  credito: 500,
  imagem: 2048,
  ampliacaoMin: 0.5,
  ampliacaoMax: 2.5,
  deslocamento: 0.5,
  duracaoMin: 1,
  duracaoMax: 30,
} as const;

/** Objetos novos a cada chamada: nunca compartilhar ajustes entre blocos ou camadas. */
export function criarDadosComparacao(): DadosComparacao {
  const camada = (nome: string): CamadaComparacao => ({
    imagem: '',
    nome,
    descricao: '',
    credito: '',
    transformacao: { encaixe: 'conter', ampliacao: 1, deslocamento: { x: 0, y: 0 } },
  });
  return {
    inicial: camada('Exterior'),
    revelada: camada('Interior'),
    anotacoes: [],
    revelacao: { direcao: 'vertical', posicaoInicial: 50, modo: 'manual', duracao: 5 },
  };
}

const objeto = (valor: unknown): valor is Record<string, unknown> =>
  typeof valor === 'object' && valor !== null && !Array.isArray(valor);
const completarObjeto = (padrao: Record<string, unknown>, valor: unknown): unknown => {
  if (valor === undefined) return padrao;
  if (!objeto(valor)) return valor;
  return Object.fromEntries(
    [...new Set([...Object.keys(padrao), ...Object.keys(valor)])].map((chave) => [
      chave,
      objeto(padrao[chave])
        ? completarObjeto(padrao[chave], valor[chave])
        : valor[chave] === undefined
          ? padrao[chave]
          : valor[chave],
    ]),
  );
};

/** Completa apenas ausências. Valores malformados e campos extras continuam visíveis à validação. */
export function completarDadosComparacao(dados: Record<string, unknown>): Record<string, unknown> {
  return completarObjeto(criarDadosComparacao() as unknown as Record<string, unknown>, dados) as Record<
    string,
    unknown
  >;
}

/** Arquivos raster locais ou a rota já devolvida pela API atual de projetos. */
export const PADRAO_IMAGEM_COMPARACAO =
  '^(?:|(?:imagens/|/api/projetos/[a-z0-9][a-z0-9-]{0,59}/imagens/)[a-zA-Z0-9][a-zA-Z0-9._-]*\\.(?:[pP][nN][gG]|[jJ][pP][gG]|[jJ][pP][eE][gG]|[wW][eE][bB][pP]|[gG][iI][fF]|[aA][vV][iI][fF]))$';
export const PADRAO_ID_ANOTACAO_COMPARACAO = '^[A-Za-z0-9][A-Za-z0-9_-]{0,127}$';

/** Validação estrita do modelo interno completo. A leitura completa ausências antes desta chamada. */
export function validarDadosComparacao(valor: unknown): string | null {
  if (!objeto(valor)) return 'comparacao precisa ser objeto.';
  const dados = valor;
  const campos = (v: unknown, nomes: string[], caminho: string): string | null => {
    if (!objeto(v)) return `${caminho} precisa ser objeto.`;
    const extra = Object.keys(v).find((chave) => !nomes.includes(chave));
    return extra ? `${caminho}: campo desconhecido "${extra}".` : null;
  };
  const texto = (v: unknown, limite: number) => typeof v === 'string' && Array.from(v).length <= limite;
  const numero = (v: unknown, min: number, max: number) =>
    typeof v === 'number' && Number.isFinite(v) && v >= min && v <= max;
  const ponto = (v: unknown, caminho: string, min = 0, max = 1): string | null => {
    const erro = campos(v, ['x', 'y'], caminho);
    if (erro) return erro;
    const p = v as Record<string, unknown>;
    return numero(p.x, min, max) && numero(p.y, min, max)
      ? null
      : `${caminho}: x e y devem estar entre ${min} e ${max}.`;
  };
  let erro = campos(dados, ['inicial', 'revelada', 'anotacoes', 'revelacao'], 'comparacao');
  if (erro) return erro;
  for (const lado of ['inicial', 'revelada']) {
    const v = dados[lado];
    erro = campos(v, ['imagem', 'nome', 'descricao', 'credito', 'transformacao'], lado);
    if (erro) return erro;
    const camada = v as Record<string, unknown>;
    if (
      !texto(camada.imagem, LIMITES_COMPARACAO.imagem) ||
      !new RegExp(PADRAO_IMAGEM_COMPARACAO).test(camada.imagem as string)
    )
      return `${lado}.imagem: use referência raster do projeto ou texto vazio.`;
    for (const chave of ['nome', 'descricao', 'credito'] as const) {
      if (!texto(camada[chave], LIMITES_COMPARACAO[chave]))
        return `${lado}.${chave}: texto com no máximo ${LIMITES_COMPARACAO[chave]} caracteres.`;
    }
    erro = campos(camada.transformacao, ['encaixe', 'ampliacao', 'deslocamento'], `${lado}.transformacao`);
    if (erro) return erro;
    const tr = camada.transformacao as Record<string, unknown>;
    if (!['conter', 'cobrir'].includes(tr.encaixe as string)) return `${lado}.transformacao.encaixe inválido.`;
    if (!numero(tr.ampliacao, LIMITES_COMPARACAO.ampliacaoMin, LIMITES_COMPARACAO.ampliacaoMax))
      return `${lado}.transformacao.ampliacao deve estar entre 0.5 e 2.5.`;
    erro = ponto(
      tr.deslocamento,
      `${lado}.transformacao.deslocamento`,
      -LIMITES_COMPARACAO.deslocamento,
      LIMITES_COMPARACAO.deslocamento,
    );
    if (erro) return erro;
  }
  erro = campos(dados.revelacao, ['direcao', 'posicaoInicial', 'modo', 'duracao'], 'revelacao');
  if (erro) return erro;
  const rev = dados.revelacao as Record<string, unknown>;
  if (!['vertical', 'horizontal'].includes(rev.direcao as string)) return 'revelacao.direcao inválida.';
  if (!['manual', 'automatico'].includes(rev.modo as string)) return 'revelacao.modo inválido.';
  if (!numero(rev.posicaoInicial, 0, 100)) return 'revelacao.posicaoInicial deve estar entre 0 e 100.';
  if (!numero(rev.duracao, LIMITES_COMPARACAO.duracaoMin, LIMITES_COMPARACAO.duracaoMax))
    return 'revelacao.duracao deve estar entre 1 e 30 segundos.';
  if (!Array.isArray(dados.anotacoes) || dados.anotacoes.length > LIMITES_COMPARACAO.anotacoes)
    return `anotacoes deve ser lista com no máximo ${LIMITES_COMPARACAO.anotacoes} itens.`;
  const ids = new Set<string>();
  for (const [indice, anotacao] of dados.anotacoes.entries()) {
    const caminho = `anotacoes[${indice}]`;
    erro = campos(anotacao, ['id', 'camada', 'texto', 'ponto', 'caixa'], caminho);
    if (erro) return erro;
    const a = anotacao as Record<string, unknown>;
    if (typeof a.id !== 'string' || !new RegExp(PADRAO_ID_ANOTACAO_COMPARACAO).test(a.id) || ids.has(a.id))
      return `${caminho}.id inválido ou repetido neste bloco.`;
    ids.add(a.id);
    if (!['inicial', 'revelada'].includes(a.camada as string)) return `${caminho}.camada inválida.`;
    if (!texto(a.texto, LIMITES_COMPARACAO.texto) || !(a.texto as string).trim())
      return `${caminho}.texto precisa ter conteúdo e no máximo ${LIMITES_COMPARACAO.texto} caracteres.`;
    erro = ponto(a.ponto, `${caminho}.ponto`) ?? ponto(a.caixa, `${caminho}.caixa`);
    if (erro) return erro;
  }
  return null;
}
