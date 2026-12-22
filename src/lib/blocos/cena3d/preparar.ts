import type { DadosCena3d } from './modelo.ts';
import { disciplinasDe } from './modelo.ts';
import { carregarDisciplinas, carregarMontagem, carregarMotor, urlDoPoster } from './carga.ts';

type ConexaoEconomica = { connection?: { saveData?: boolean } };
const economizando = () => (navigator as ConexaoEconomica).connection?.saveData === true;
const quandoOcioso = (fn: () => void) =>
  'requestIdleCallback' in window ? requestIdleCallback(fn, { timeout: 2000 }) : setTimeout(fn, 200);

/**
 * Aquece, em tempo ocioso, o que o próximo slide com cena 3D vai pedir: motor, catálogo da disciplina e pôster.
 * Não cria WebGL nem desenha nada, e não faz nada com a economia de dados ligada.
 */
export function prepararCena3d(dados: DadosCena3d): void {
  if (economizando()) return;
  quandoOcioso(() => {
    // Falhas de rede aparecem de novo, com botão, quando a cena for mostrada.
    const ignorar = () => undefined;
    void carregarMotor().catch(ignorar);
    void carregarMontagem().catch(ignorar);
    void carregarDisciplinas(disciplinasDe(dados)).catch(ignorar);
    if (!dados.montagem) new Image().src = urlDoPoster(dados.cena);
  });
}
