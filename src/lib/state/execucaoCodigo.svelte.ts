/**
 * Preferências de execução de código nos slides:
 * - `unkernelAtivo`: executa shell (BusyBox integrado) e, quando há imagem ARM64
 *   `.erofs` configurada em `unkernelDistroUrl`, compila/executa linguagens
 *   adicionais localmente no navegador via Linux em WebAssembly (`unkernel`).
 * - `remotaPermitida`: opt-in para compiladores remotos (Judge0 / Wandbox).
 *   Padrão: desativado (local-first).
 */
import { editorViewPreferences } from './editorViewPreferences';

const initialPreferences = editorViewPreferences.ler();

class ExecucaoCodigo {
  remotaPermitida = $state<boolean>(initialPreferences.execucaoRemotaCodigo);
  unkernelAtivo = $state<boolean>(initialPreferences.unkernelAtivo);
  unkernelDistroUrl = $state<string>(initialPreferences.unkernelDistroUrl);

  setRemotaPermitida(value: boolean) {
    this.remotaPermitida = value;
    editorViewPreferences.atualizar({ execucaoRemotaCodigo: value });
  }

  alternarRemota() {
    this.setRemotaPermitida(!this.remotaPermitida);
  }

  setUnkernelAtivo(value: boolean) {
    this.unkernelAtivo = value;
    editorViewPreferences.atualizar({ unkernelAtivo: value });
  }

  alternarUnkernel() {
    this.setUnkernelAtivo(!this.unkernelAtivo);
  }

  setUnkernelDistroUrl(url: string) {
    const updated = editorViewPreferences.atualizar({ unkernelDistroUrl: url });
    this.unkernelDistroUrl = updated.unkernelDistroUrl;
  }
}

export const execucaoCodigo = new ExecucaoCodigo();
