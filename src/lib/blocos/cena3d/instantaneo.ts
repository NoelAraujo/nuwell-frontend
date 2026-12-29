import type { MotorCena3d } from '../../cenas3d/motor/contrato.ts';
import type { DadosCena3d } from './modelo.ts';
import { carregarConteudo, carregarMotor } from './carga.ts';
import { exportacaoEmAndamento } from '../../tikz/exportacao.ts';

// Imagem de uma etapa para miniaturas, PDF e slides fora de vista, sem um WebGL por slide:
// UM motor fora da tela atende uma fila, e cada resultado fica guardado pelo conteúdo.

const LARGURA_DO_PALCO = 320;
const MAXIMO_NO_CACHE = 24;
const OCIOSO_MS = 20_000;

/** Cede a thread principal entre capturas de miniatura para não travar animações da interface. */
function cederParaInterface(): Promise<void> {
  if (exportacaoEmAndamento() || typeof window === 'undefined') return Promise.resolve();
  return new Promise((resolve) => {
    if (typeof requestIdleCallback === 'function') requestIdleCallback(() => resolve(), { timeout: 120 });
    else setTimeout(resolve, 16);
  });
}

const cache = new Map<string, string>();
const pendentes = new Map<string, Promise<string>>();
let fila: Promise<unknown> = Promise.resolve();
let compartilhado: { motor: MotorCena3d; palco: HTMLElement } | null = null;
let ociosidade: ReturnType<typeof setTimeout> | undefined;

/** Largura da imagem em pixels; altura do bloco e do cartão da etapa em fração dela. */
export interface FormatoDoBloco {
  largura: number;
  altura: number;
  cartao: number;
}

/** Identidade da imagem. A largura fica de fora: uma imagem maior serve no lugar de uma menor. */
export const chaveDoInstantaneo = (
  dados: DadosCena3d,
  etapa: number,
  { altura, cartao }: FormatoDoBloco,
  projeto = '',
) => `${dados.montagem ? `${projeto}:${JSON.stringify(dados.montagem)}` : dados.cena}#${etapa}#${altura}#${cartao}`;

async function motorFora(): Promise<MotorCena3d> {
  if (compartilhado) return compartilhado.motor;
  const { criarMotorCena3d } = await carregarMotor();
  // Fica no documento, invisível, porque o motor mede o canvas em pixels de layout.
  const palco = document.createElement('div');
  palco.setAttribute('aria-hidden', 'true');
  palco.style.cssText = `position:fixed;left:-10000px;top:0;width:${LARGURA_DO_PALCO}px;height:${LARGURA_DO_PALCO}px;visibility:hidden;pointer-events:none`;
  const canvas = document.createElement('canvas');
  canvas.style.cssText = 'width:100%;height:100%';
  const camadaPins = document.createElement('div');
  camadaPins.style.cssText = 'position:absolute;inset:0';
  palco.append(canvas, camadaPins);
  document.body.append(palco);
  const motor = criarMotorCena3d({ canvas, camadaPins, girar: false, aoFalhar: liberar });
  motor.definirAtivo(false);
  compartilhado = { motor, palco };
  return motor;
}

function liberar() {
  compartilhado?.motor.destruir();
  compartilhado?.palco.remove();
  compartilhado = null;
}

async function gerar(
  dados: DadosCena3d,
  etapa: number,
  formato: FormatoDoBloco,
  projeto?: string,
  signal?: AbortSignal,
): Promise<string> {
  if (signal?.aborted) throw new Error('cancelado');
  await cederParaInterface();
  if (signal?.aborted) throw new Error('cancelado');
  const cena = await carregarConteudo(dados, projeto);
  if (signal?.aborted) throw new Error('cancelado');
  if (!cena) throw new Error(`cena 3D desconhecida: ${dados.cena}`);
  const motor = await motorFora();
  if (signal?.aborted) throw new Error('cancelado');
  motor.definirReserva(formato.largura * formato.cartao);
  await motor.carregar(cena, etapa);
  if (signal?.aborted) throw new Error('cancelado');
  const imagem = await motor.capturar(formato.largura, Math.round(formato.largura * formato.altura));
  if (!imagem) throw new Error('WebGL indisponível');
  return imagem;
}

/** Imagem PNG (data URL) da etapa. Rejeita se não houver WebGL ou se a rede falhar. */
export function obterInstantaneo(
  dados: DadosCena3d,
  etapa: number,
  formato: FormatoDoBloco,
  projeto?: string,
  signal?: AbortSignal,
): Promise<string> {
  const chave = `${chaveDoInstantaneo(dados, etapa, formato, projeto)}#${formato.largura}`;
  const pronta = cache.get(chave);
  if (pronta) return Promise.resolve(pronta);
  let pedido = pendentes.get(chave);
  if (!pedido) {
    clearTimeout(ociosidade);
    pedido = fila
      .then(() => gerar(dados, etapa, formato, projeto, signal))
      .then((imagem) => {
        cache.set(chave, imagem);
        if (cache.size > MAXIMO_NO_CACHE) cache.delete(cache.keys().next().value!);
        return imagem;
      });
    fila = pedido.catch(() => undefined);
    pendentes.set(chave, pedido);
    const terminou = () => {
      pendentes.delete(chave);
      if (!pendentes.size) ociosidade = setTimeout(liberar, OCIOSO_MS);
    };
    pedido.then(terminou, terminou);
  }
  return pedido;
}
