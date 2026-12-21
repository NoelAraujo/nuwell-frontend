import { preencherCartao } from '../../blocos/cena3d/cartao.ts';
import { instrucoesDaCamera } from '../../blocos/cena3d/instrucoes.ts';
import type { DadosCena3d } from '../../blocos/cena3d/modelo.ts';
import { registrar } from '../../cenas3d/catalog/registro.js';
import { prepararImagem } from '../../cenas3d/imagens.js';
import { motorDeCena, motorDeMontagem } from '../../cenas3d/montagem.ts';
import { guardarLeituraTikz, type LeituraTikz } from '../../cenas3d/tikz.js';
import { criarMotorCena3d } from '../../cenas3d/motor/motor.ts';
import type { CenaMotor, Disciplina } from '../../cenas3d/tipos.ts';
import { importar } from './modulos.ts';

const CARTAO_MARGEM = 20;

export interface CenaAberta {
  irPara(etapa: number): void;
  destruir(): void;
}

/** Cada camada passa a apontar para a imagem embutida, já decodificada. */
export async function comImagensEmbutidas(dados: DadosCena3d, embutidas: [string, string][]): Promise<DadosCena3d> {
  const { montagem } = dados;
  if (!montagem || !embutidas.length) return dados;
  const porArquivo = new Map(embutidas);
  await Promise.all(embutidas.map(([, url]) => prepararImagem(url)));
  const pecas = montagem.pecas.map((p) =>
    p.imagem && porArquivo.has(p.imagem) ? { ...p, imagem: porArquivo.get(p.imagem) } : p,
  );
  return { ...dados, montagem: { ...montagem, pecas } };
}

async function montarCena(dados: DadosCena3d, disciplinas: string[]): Promise<CenaMotor> {
  const carregadas = await Promise.all(
    disciplinas.map(async (id) => registrar((await importar<{ default: Disciplina }>(`${id}.js`)).default)),
  );
  if (dados.montagem) return motorDeMontagem(dados.montagem);
  const definicao = carregadas.flatMap((d) => d.scenes).find((c) => c.id === dados.cena);
  if (!definicao) throw new Error(`Cena desconhecida: ${dados.cena}`);
  return motorDeCena(definicao);
}

/** Cria o WebGL da cena dentro do bloco exportado. Quem chama destrói ao sair do slide. */
export async function abrir(
  host: HTMLElement,
  dados: DadosCena3d,
  etapa: number,
  aoFalhar: (erro: Error) => void,
): Promise<CenaAberta> {
  const canvas = host.querySelector<HTMLCanvasElement>('[data-nw-canvas]')!;
  const camadaPins = host.querySelector<HTMLElement>('[data-nw-pins]')!;
  const cartao = host.querySelector<HTMLElement>('[data-nw-cartao]');
  const disciplinas = (host.dataset.nwDisciplinas ?? '').split(',').filter(Boolean);
  for (const [fonte, leitura] of JSON.parse(host.dataset.nwTikz ?? '[]') as [string, LeituraTikz][])
    guardarLeituraTikz(fonte, leitura);
  const embutidas = JSON.parse(host.dataset.nwImagens ?? '[]') as [string, string][];
  const cena = await montarCena(await comImagensEmbutidas(dados, embutidas), disciplinas);
  const en = document.documentElement.lang === 'en-US';
  if (dados.girar) {
    canvas.setAttribute('role', 'application');
    canvas.setAttribute('aria-label', instrucoesDaCamera(en));
  }
  const motor = criarMotorCena3d({ canvas, camadaPins, girar: dados.girar, aoFalhar });
  /** Mostra o cartão e deixa a cena acima dele, como no editor. */
  const mostrar = (n: number) => {
    if (!cartao) return;
    const { name: nome, note: nota, badge: destaque, phase: fase } = cena.etapas[n] ?? cena.etapas[0]!;
    preencherCartao(cartao, { nome, nota, destaque, fase }, en);
    cartao.hidden = !nota;
    motor.definirReserva(nota ? cartao.offsetHeight + CARTAO_MARGEM : 0);
  };
  mostrar(etapa);
  await motor.carregar(cena, etapa);
  return {
    irPara(n) {
      mostrar(n);
      void motor.irPara(n, dados.transicao);
    },
    destruir: () => motor.destruir(),
  };
}
