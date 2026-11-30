import { compilarTikzPreparadoSincrono } from './compilador.ts';
import { carregarNucleoTikz } from './nucleo.ts';
import type { PreparedTikzSource } from '../source.ts';

type CanalCompilacao = {
  onmessage: ((evento: MessageEvent<PreparedTikzSource>) => void) | null;
  postMessage: (resposta: unknown) => void;
};

const canal = globalThis as unknown as CanalCompilacao;
canal.onmessage = (evento) => {
  void (async () => {
    try {
      const nucleo = await carregarNucleoTikz();
      const resultado = compilarTikzPreparadoSincrono(evento.data, nucleo);
      canal.postMessage({ ok: true, resultado });
    } catch (erro) {
      canal.postMessage({
        ok: false,
        erro: erro instanceof Error ? erro.message : 'Não foi possível compilar a figura.',
      });
    }
  })();
};
