import type { PreparedTikzSource } from '../source.ts';
import type { ResultadoCompilacaoPropria } from './compilador.ts';
import { validarFiguraModelo } from './modelo.ts';

export const ORCAMENTO_COMPILACAO_MS = 5_000;
const LIMITE_WORKERS = 2;
const LIMITE_FILA = 40;

type Trabalho = {
  fonte: PreparedTikzSource;
  iniciar: () => void;
  cancelar: () => void;
};

function erroAbortado(): DOMException {
  return new DOMException('Compilação cancelada.', 'AbortError');
}

/** Cada tarefa tem worker descartável: terminate interrompe inclusive loops síncronos. */
export function criarExecutorCompilacao(
  criarWorker: () => Worker = () => new Worker(new URL('./worker.ts', import.meta.url), { type: 'module' }),
  orcamentoMs = ORCAMENTO_COMPILACAO_MS,
) {
  if (!Number.isFinite(orcamentoMs) || orcamentoMs <= 0) throw new Error('Orçamento de compilação inválido.');
  const fila: Trabalho[] = [];
  let ativos = 0;

  function proximo(): void {
    while (ativos < LIMITE_WORKERS && fila.length) fila.shift()?.iniciar();
  }

  function compilar(
    fonte: PreparedTikzSource,
    opcoes: { signal?: AbortSignal } = {},
  ): Promise<ResultadoCompilacaoPropria> {
    if (opcoes.signal?.aborted) return Promise.reject(erroAbortado());
    if (fila.length >= LIMITE_FILA) return Promise.reject(new Error('A fila de compilação de figuras está cheia.'));
    return new Promise((resolve, reject) => {
      let worker: Worker | undefined;
      let terminou = false;
      let iniciou = false;
      const finalizar = (resultado?: ResultadoCompilacaoPropria, erro?: unknown) => {
        if (terminou) return;
        terminou = true;
        clearTimeout(timer);
        opcoes.signal?.removeEventListener('abort', trabalho.cancelar);
        const indice = fila.indexOf(trabalho);
        if (indice >= 0) fila.splice(indice, 1);
        worker?.terminate();
        if (iniciou) ativos -= 1;
        if (resultado) resolve(resultado);
        else reject(erro ?? new Error('Resposta de compilação inválida.'));
        proximo();
      };
      const trabalho: Trabalho = {
        fonte,
        cancelar: () => finalizar(undefined, erroAbortado()),
        iniciar() {
          if (terminou) return;
          iniciou = true;
          ativos += 1;
          try {
            worker = criarWorker();
            worker.addEventListener('error', (evento) => {
              evento.preventDefault();
              finalizar(undefined, new Error('O worker do compilador próprio falhou.'));
            });
            worker.addEventListener('messageerror', () =>
              finalizar(undefined, new Error('Não foi possível ler a figura compilada.')),
            );
            worker.addEventListener('message', (evento: MessageEvent<unknown>) => {
              const resposta = evento.data;
              if (!resposta || typeof resposta !== 'object') {
                finalizar();
                return;
              }
              if ('ok' in resposta && resposta.ok === false) {
                finalizar(
                  undefined,
                  new Error(
                    'erro' in resposta && typeof resposta.erro === 'string'
                      ? resposta.erro
                      : 'O compilador próprio falhou.',
                  ),
                );
                return;
              }
              if (!('ok' in resposta) || resposta.ok !== true || !('resultado' in resposta)) {
                finalizar();
                return;
              }
              const resultado = resposta.resultado as ResultadoCompilacaoPropria | null;
              if (
                !resultado ||
                validarFiguraModelo(resultado.figura) ||
                !Array.isArray(resultado.avisos) ||
                resultado.avisos.some(
                  (aviso) => !aviso || typeof aviso.codigo !== 'string' || typeof aviso.mensagem !== 'string',
                ) ||
                !Number.isFinite(resultado.ms) ||
                resultado.ms < 0
              ) {
                finalizar();
                return;
              }
              finalizar(resultado);
            });
            worker.postMessage(trabalho.fonte);
          } catch (erro) {
            finalizar(undefined, erro);
          }
        },
      };
      const timer = setTimeout(
        () => finalizar(undefined, new Error(`A compilação própria excedeu ${orcamentoMs / 1000} segundos.`)),
        orcamentoMs,
      );
      opcoes.signal?.addEventListener('abort', trabalho.cancelar, { once: true });
      fila.push(trabalho);
      proximo();
    });
  }

  return { compilar };
}

const executor = criarExecutorCompilacao();
export const compilarTikzProprio = executor.compilar;
