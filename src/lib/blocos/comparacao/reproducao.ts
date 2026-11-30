export interface AmbienteReproducaoComparacao {
  agora: () => number;
  solicitar: (callback: (tempo: number) => void) => number;
  cancelar: (id: number) => void;
}

type EstadoReproducaoComparacao = (tocando: boolean) => void;

const limitar = (valor: number, minimo: number, maximo: number) => Math.max(minimo, Math.min(maximo, valor));

function ambienteNativo(): AmbienteReproducaoComparacao {
  return {
    agora: () => performance.now(),
    solicitar: (callback) => requestAnimationFrame(callback),
    cancelar: (id) => cancelAnimationFrame(id),
  };
}

/** Reproduz uma revelação até zero sem guardar estado nos dados do bloco. */
export function criarReproducaoComparacao(
  atualizar: (percentual: number) => void,
  onEstado?: EstadoReproducaoComparacao,
  ambiente?: AmbienteReproducaoComparacao,
) {
  let atual = 0;
  let tocando = false;
  let descartada = false;
  let quadroPendente: number | null = null;
  let geracao = 0;
  let inicio = 0;
  let origem = 0;
  let duracaoMs = 0;

  const executar = ambiente ?? ambienteNativo();
  const mudarEstado = (novo: boolean) => {
    if (tocando === novo) return;
    tocando = novo;
    onEstado?.(novo);
  };
  const cancelarQuadro = () => {
    if (quadroPendente === null) return;
    executar.cancelar(quadroPendente);
    quadroPendente = null;
  };

  function iniciar(de: number, duracaoSegundos: number) {
    if (descartada) return;
    cancelarQuadro();
    const minhaGeracao = ++geracao;
    origem = limitar(Number.isFinite(de) ? de : 0, 0, 100);
    atual = origem;
    inicio = executar.agora();
    duracaoMs = (Number.isFinite(duracaoSegundos) ? limitar(duracaoSegundos, 1, 30) : 1) * 1000;
    atualizar(atual);
    tocando = true;
    onEstado?.(true);

    const avancar = (tempo: number) => {
      if (descartada || minhaGeracao !== geracao || !tocando) return;
      quadroPendente = null;
      const progresso = limitar((tempo - inicio) / duracaoMs, 0, 1);
      // Ease-in-out cúbico mantém a chegada suave nos dois extremos.
      const suave = progresso < 0.5 ? 4 * progresso * progresso * progresso : 1 - Math.pow(-2 * progresso + 2, 3) / 2;
      atual = origem * (1 - suave);
      if (progresso === 1) {
        atual = 0;
        atualizar(0);
        mudarEstado(false);
        return;
      }
      atualizar(atual);
      quadroPendente = executar.solicitar(avancar);
    };

    quadroPendente = executar.solicitar(avancar);
  }

  function pausar() {
    if (descartada || !tocando) return;
    ++geracao;
    cancelarQuadro();
    mudarEstado(false);
  }

  function descartar() {
    if (descartada) return;
    descartada = true;
    ++geracao;
    cancelarQuadro();
    tocando = false;
  }

  return {
    iniciar,
    pausar,
    descartar,
    get tocando() {
      return tocando;
    },
  };
}
