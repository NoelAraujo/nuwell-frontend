/** Quantos tamanhos recentes do bloco se lembram para reconhecer que ele voltou a um já visto. */
const HISTORICO_DE_TAMANHOS = 6;

/**
 * Encolher o conteúdo muda a altura do bloco, o que dispara o ResizeObserver, que restaura e mede de novo: dois tamanhos se
 * alternavam a cada quadro (o título piscava durante o zoom). Se o bloco volta a um tamanho já visto neste ciclo, a medição
 * seguinte não pode ficar acima do menor fator já encontrado.
 */
export function criarControleDeOscilacao() {
  let tamanhos: string[] = [];
  let oscilando = false;
  let menorFator = 1;

  return {
    /** Novo ciclo (mudança de conteúdo, escala ou fonte): esquece o histórico. */
    reiniciar() {
      tamanhos = [];
      oscilando = false;
      menorFator = 1;
    },
    /** Registra o tamanho observado. Devolve `false` quando é igual ao anterior e não há nada a medir. */
    registrarTamanho(largura: number, altura: number): boolean {
      const chave = `${Math.round(largura)}x${Math.round(altura)}`;
      if (chave === tamanhos.at(-1)) return false;
      oscilando = tamanhos.includes(chave);
      tamanhos = [...tamanhos, chave].slice(-HISTORICO_DE_TAMANHOS);
      return true;
    },
    /** Maior fator que a próxima medição pode usar. */
    teto(): number {
      return oscilando ? Math.min(1, menorFator) : 1;
    },
    lembrar(fator: number) {
      menorFator = Math.min(menorFator, fator);
    },
    /** O conteúdo coube sem reduzir: volta a valer o fator 1. */
    esquecerMenor() {
      menorFator = 1;
    },
  };
}
