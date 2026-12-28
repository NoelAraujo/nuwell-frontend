import type { MotorCena3d, OpcoesMotorCena3d } from './contrato.ts';

/** Motor para quando não há WebGL: avisa quem chamou e ignora o resto. */
export function motorInerte(opcoes: OpcoesMotorCena3d, erro: unknown): MotorCena3d {
  queueMicrotask(() => opcoes.aoFalhar(erro instanceof Error ? erro : new Error(String(erro))));
  return {
    carregar: () => Promise.resolve(),
    irPara: () => Promise.resolve(),
    definirGirar() {},
    definirReserva() {},
    capturar: () => Promise.resolve(''),
    definirAtivo() {},
    destruir() {},
  };
}
