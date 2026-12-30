import { armazenamentoLocal } from '../windows/armazenamento';

const memoria = armazenamentoLocal();
const chave = 'nuwell:fonte-interface';

class FonteInterface {
  readonly minimo = 85;
  readonly maximo = 130;
  percentual = $state(100);

  restaurar() {
    const salvo = Number(memoria.ler(chave));
    if (salvo >= this.minimo && salvo <= this.maximo) this.definir(salvo);
  }

  private definir(valor: number) {
    this.percentual = valor;
    document.documentElement.style.setProperty('--escala-fonte-ui', String(valor / 100));
  }

  aplicar(valor: number) {
    this.definir(Math.max(this.minimo, Math.min(this.maximo, valor)));
    memoria.gravar(chave, String(this.percentual));
  }
}

export const fonteInterface = new FonteInterface();
