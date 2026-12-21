import type { MotorCena3d, OpcoesMotorCena3d } from './contrato.ts';

/** Motor para quando não há WebGL: avisa quem chamou e ignora o resto. */
export function motorInerte(opcoes: OpcoesMotorCena3d, erro: unknown): MotorCena3d {
  queueMicrotask(() => opcoes.aoFalhar(erro instanceof Error ? erro : new Error(String(erro))));
  return {
    carregar: () => Promise.resolve(),
    irPara: () => Promise.resolve(),
    definirParametros() {},
    transformar() {},
    definirModo() {},
    definirGirar() {},
    definirReserva() {},
    destacar() {},
    mostrarVista() {},
    centralizar() {},
    vista: () => ({ giro: 0, inclinacao: 0, zoom: 100 }),
    leituras: () => [],
    capturar: () => Promise.resolve(''),
    definirAtivo() {},
    destruir() {},
  };
}
