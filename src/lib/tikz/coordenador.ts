import { prepareTikzSource, type PreparedTikzSource, type TikzSourceOptions } from './source.ts';
import { CacheLru, chaveCompilacaoTikz } from './cache.ts';
import { etapasDaFigura } from './etapas.ts';
import { precisaDeTex, type MotivoTex } from './proprio/cobertura.ts';
import { validarFiguraModelo, type Aviso, type Figura, type TikzMotor } from './proprio/modelo.ts';

export interface ResultadoProprio {
  figura: Figura;
  avisos: Aviso[];
  ms: number;
}
export interface OpcoesCompilacaoFigura extends TikzSourceOptions {
  motor?: TikzMotor;
  signal?: AbortSignal;
}
export type ResultadoFiguraTikz =
  | { motor: 'proprio'; figura: Figura; avisos: Aviso[]; ms: number; fonte: PreparedTikzSource }
  | { motor: 'tex'; svg: string; motivo: MotivoTex; fonte: PreparedTikzSource };

export interface DependenciasCoordenadorTikz {
  compilarProprio: (fonte: PreparedTikzSource, opcoes: { signal: AbortSignal }) => Promise<ResultadoProprio>;
  compilarTex: (fonte: PreparedTikzSource) => Promise<string>;
}

export class ErroCompilacaoFigura extends Error {
  readonly motor: 'proprio' | 'tex';
  readonly motivo: MotivoTex;
  readonly tentativaAnterior?: MotivoTex;

  constructor(motor: 'proprio' | 'tex', motivo: MotivoTex, causa?: unknown, tentativaAnterior?: MotivoTex) {
    super(motivo.mensagem, { cause: causa });
    this.name = 'ErroCompilacaoFigura';
    this.motor = motor;
    this.motivo = motivo;
    this.tentativaAnterior = tentativaAnterior;
  }
}

function abortado(): DOMException {
  return new DOMException('Compilação cancelada.', 'AbortError');
}
function conferirSinal(signal?: AbortSignal): void {
  if (signal?.aborted) throw abortado();
}
function mensagem(erro: unknown): string {
  return erro instanceof Error ? erro.message : 'Falha no compilador próprio.';
}

/** Cancela a espera individual sem interromper uma compilação TeX compartilhada. */
function esperarComSinal<T>(tarefa: Promise<T>, signal?: AbortSignal): Promise<T> {
  if (!signal) return tarefa;
  if (signal.aborted) return Promise.reject(abortado());
  return new Promise((resolve, reject) => {
    const cancelar = () => {
      signal.removeEventListener('abort', cancelar);
      reject(abortado());
    };
    signal.addEventListener('abort', cancelar, { once: true });
    tarefa.then(
      (valor) => {
        signal.removeEventListener('abort', cancelar);
        resolve(valor);
      },
      (erro) => {
        signal.removeEventListener('abort', cancelar);
        reject(erro);
      },
    );
  });
}

type EmAndamento = {
  tarefa: Promise<ResultadoProprio>;
  controle: AbortController;
  consumidores: number;
  finalizada: boolean;
};

const dependenciasPadrao: DependenciasCoordenadorTikz = {
  compilarProprio: async (fonte, opcoes) => {
    const { compilarTikzProprio } = await import('./proprio/execucao.ts');
    return compilarTikzProprio(fonte, opcoes);
  },
  compilarTex: async (fonte) => {
    const { compilePreparedTikz } = await import('./compiler.ts');
    return compilePreparedTikz(fonte);
  },
};

/** Ponto comum para o slide e o estúdio; a conexão visual ocorre na etapa 4. */
export function criarCoordenadorTikz(dependencias: DependenciasCoordenadorTikz = dependenciasPadrao) {
  const modelos = new CacheLru<ResultadoProprio>(40);
  const pendentes = new Map<string, EmAndamento>();

  async function proprio(fonte: PreparedTikzSource, signal?: AbortSignal): Promise<ResultadoProprio> {
    conferirSinal(signal);
    const chave = chaveCompilacaoTikz(fonte, 'tikz-proprio-1');
    const salvo = modelos.obter(chave);
    if (salvo) return structuredClone(salvo);
    let trabalho = pendentes.get(chave);
    if (!trabalho) {
      const controle = new AbortController();
      const tarefa = Promise.resolve()
        .then(() => {
          conferirSinal(controle.signal);
          return dependencias.compilarProprio(fonte, { signal: controle.signal });
        })
        .then((resultado) => {
          const erro = validarFiguraModelo(resultado.figura);
          if (erro) throw new Error(`O compilador próprio retornou modelo inválido: ${erro}`);
          if (!controle.signal.aborted) modelos.guardar(chave, structuredClone(resultado));
          return resultado;
        })
        .finally(() => {
          atual.finalizada = true;
          if (pendentes.get(chave) === atual) pendentes.delete(chave);
        });
      const atual: EmAndamento = { controle, consumidores: 0, finalizada: false, tarefa };
      trabalho = atual;
      pendentes.set(chave, atual);
    }
    const atual = trabalho;
    atual.consumidores += 1;
    try {
      return structuredClone(await esperarComSinal(atual.tarefa, signal));
    } finally {
      atual.consumidores -= 1;
      if (!atual.finalizada && atual.consumidores === 0) {
        atual.controle.abort();
        if (pendentes.get(chave) === atual) pendentes.delete(chave);
      }
    }
  }

  async function compilar(source: string, opcoes: OpcoesCompilacaoFigura = {}): Promise<ResultadoFiguraTikz> {
    conferirSinal(opcoes.signal);
    const motor = opcoes.motor === undefined ? 'auto' : opcoes.motor;
    if (!['auto', 'proprio', 'tex'].includes(motor)) throw new Error('Motor TikZ inválido.');
    const fonte = prepareTikzSource(source, opcoes);
    let motivo: MotivoTex | null =
      motor === 'tex'
        ? { codigo: 'motor-forcado', mensagem: 'Motor TeX escolhido no bloco.' }
        : etapasDaFigura(source)
          ? { codigo: 'nao-suportado', mensagem: 'Só o TeX desenha figuras com \\etapa.' }
          : precisaDeTex(fonte);

    if (motor === 'proprio' && motivo) throw new ErroCompilacaoFigura('proprio', motivo);
    if (!motivo) {
      try {
        const resultado = await proprio(fonte, opcoes.signal);
        conferirSinal(opcoes.signal);
        motivo = precisaDeTex(fonte, resultado);
        if (!motivo) return { motor: 'proprio', ...resultado, fonte };
      } catch (erro) {
        if (opcoes.signal?.aborted || (erro instanceof Error && erro.name === 'AbortError')) throw erro;
        motivo = { codigo: 'erro-proprio', mensagem: mensagem(erro) };
        if (motor === 'proprio') throw new ErroCompilacaoFigura('proprio', motivo, erro);
      }
      if (motor === 'proprio' && motivo) throw new ErroCompilacaoFigura('proprio', motivo);
    }
    conferirSinal(opcoes.signal);
    const razao = motivo ?? { codigo: 'erro-proprio', mensagem: 'O compilador próprio não produziu uma figura.' };
    try {
      const svg = await esperarComSinal(dependencias.compilarTex(fonte), opcoes.signal);
      conferirSinal(opcoes.signal);
      return { motor: 'tex', svg, motivo: razao, fonte };
    } catch (erro) {
      if (opcoes.signal?.aborted || (erro instanceof Error && erro.name === 'AbortError')) throw erro;
      throw new ErroCompilacaoFigura(
        'tex',
        {
          codigo: 'falha-tex',
          mensagem: mensagem(erro),
          recurso: razao.codigo,
        },
        erro,
        razao,
      );
    }
  }

  return {
    compilar,
    limparCache() {
      modelos.limpar();
      for (const trabalho of pendentes.values()) trabalho.controle.abort();
      pendentes.clear();
    },
  };
}

const coordenador = criarCoordenadorTikz();
export const compilarFiguraTikz = coordenador.compilar;
export const limparCacheFigurasTikz = coordenador.limparCache;
