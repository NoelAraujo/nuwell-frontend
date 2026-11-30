import { untrack } from 'svelte';
import type { BlockId } from '../../types';

export interface OverrideVisualTabela {
  visao?: 'tabela' | 'grafico' | 'ambos';
  calor?: boolean;
}

const chave = (slideId: number, blockId: BlockId) => `${slideId}:${blockId}`;

/**
 * Sincroniza overrides temporários de visualização no palco (ex.: alternar tabela para gráfico
 * pelo menu contextual sem mutar o arquivo) para que a `nuwell-entropy` reavalie imediatamente.
 * Apenas o palco principal (`!ariaHidden && !presentation`) publica aqui — miniaturas nunca interferem.
 */
class EstadoVisualTabela {
  #overrides = $state<Record<string, OverrideVisualTabela>>({});

  obter(slideId: number, blockId: BlockId): OverrideVisualTabela | undefined {
    return this.#overrides[chave(slideId, blockId)];
  }

  definir(slideId: number, blockId: BlockId, valor: OverrideVisualTabela | null) {
    untrack(() => {
      const k = chave(slideId, blockId);
      if (!valor || (valor.visao === undefined && valor.calor === undefined)) {
        if (Object.hasOwn(this.#overrides, k)) {
          const proximo = { ...this.#overrides };
          delete proximo[k];
          this.#overrides = proximo;
        }
        return;
      }
      const atual = this.#overrides[k];
      if (atual && atual.visao === valor.visao && atual.calor === valor.calor) return;
      this.#overrides = { ...this.#overrides, [k]: valor };
    });
  }
}

export const estadoVisualTabela = new EstadoVisualTabela();
