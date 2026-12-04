/**
 * Preferências de execução de código da apresentação atual (salvas em `deck.ndjson` →
 * `cfg.execucaoCodigo`, isoladas por apresentação).
 */
import type { ExecucaoCodigoDoDeck } from '../deck/configuracoesDeck';

class ExecucaoCodigo {
  remotaPermitida = $state<boolean>(false);
  unkernelAtivo = $state<boolean>(false);
  unkernelDistroUrl = $state<string>('');

  setRemotaPermitida(value: boolean) {
    this.remotaPermitida = Boolean(value);
  }

  alternarRemota() {
    this.setRemotaPermitida(!this.remotaPermitida);
  }

  setUnkernelAtivo(value: boolean) {
    this.unkernelAtivo = Boolean(value);
  }

  alternarUnkernel() {
    this.setUnkernelAtivo(!this.unkernelAtivo);
  }

  setUnkernelDistroUrl(url: string) {
    this.unkernelDistroUrl = typeof url === 'string' ? url.trim() : '';
  }

  aplicarDoDeck(cfg?: ExecucaoCodigoDoDeck) {
    this.remotaPermitida = Boolean(cfg?.remota);
    this.unkernelAtivo = Boolean(cfg?.unkernel);
    this.unkernelDistroUrl = typeof cfg?.distroUrl === 'string' ? cfg.distroUrl.trim() : '';
  }
}

export const execucaoCodigo = new ExecucaoCodigo();
