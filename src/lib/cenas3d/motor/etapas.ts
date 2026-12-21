import { interpolarVista, suavizar } from '../vista.js';
import { transicaoDeParametros } from '../transicao.js';
import type { EtapaMotor, ObjetoCena } from '../tipos.ts';
import { completarVista, type VistaMotor } from './enquadramento.ts';

export interface ContextoEtapas {
  etapas: () => EtapaMotor[];
  objetos: () => ObjetoCena[];
  vista: () => VistaMotor;
  definirVista: (vista: VistaMotor) => void;
  refazer: (id: string) => void;
  /** Foco e pins mudam já no início da etapa. */
  aoEntrar: (indice: number, etapa: EtapaMotor) => void;
  /** Registra uma tarefa por quadro; ela devolve false ao terminar. */
  agendar: (tarefa: (ms: number) => boolean) => () => void;
}

export interface Etapas {
  atual(): number;
  /** Marca a etapa mostrada sem mexer na câmera nem nos parâmetros (a cena acabou de ser montada nela). */
  definirAtual(indice: number): void;
  /** O usuário girou, moveu ou aproximou a cena desde que a etapa entrou. */
  cameraDoUsuario(): boolean;
  /** Leva câmera e parâmetros à etapa. Uma nova chamada interrompe a anterior; ambas resolvem. */
  ir(indice: number, duracaoMs: number): Promise<void>;
  parar(): void;
  /** A câmera volta a ser a da etapa. */
  prenderCamera(): void;
  /** O usuário pegou a câmera: a transição em curso segue só com as peças. */
  soltarCamera(): void;
}

export function criarEtapas(contexto: ContextoEtapas): Etapas {
  let atual = 0;
  let interromper: (() => void) | null = null;
  let cameraSolta = false;

  function parar() {
    interromper?.();
    interromper = null;
  }

  return {
    atual: () => atual,
    definirAtual: (indice) => (atual = indice),
    cameraDoUsuario: () => cameraSolta,
    parar,
    prenderCamera: () => (cameraSolta = false),
    soltarCamera: () => (cameraSolta = true),
    ir(indice, duracaoMs) {
      parar();
      const etapa = contexto.etapas()[indice];
      if (!etapa) return Promise.resolve();
      atual = indice;
      cameraSolta = false;
      contexto.aoEntrar(indice, etapa);
      const de = contexto.vista().slice();
      const para = completarVista(etapa.values);
      const avancar = transicaoDeParametros(contexto.objetos(), etapa, contexto.refazer);
      if (duracaoMs <= 0) {
        avancar(1);
        contexto.definirVista(para);
        return Promise.resolve();
      }
      return new Promise<void>((resolver) => {
        let inicio: number | null = null;
        const tarefa = (ms: number) => {
          inicio ??= ms;
          const t = Math.min(1, (ms - inicio) / duracaoMs);
          avancar(t);
          if (!cameraSolta) contexto.definirVista(interpolarVista(de, para, suavizar(t)));
          if (t < 1) return true;
          interromper = null;
          resolver();
          return false;
        };
        const cancelar = contexto.agendar(tarefa);
        interromper = () => {
          cancelar();
          resolver();
        };
      });
    },
  };
}
