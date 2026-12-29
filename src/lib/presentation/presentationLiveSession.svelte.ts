import { garantirSessaoProfessor } from '../backend/teacherSession';
import { temBackend } from '../backend/configuracao';
import { ControlePausaSessao } from '../blocos/atividade/pausaSessao.svelte';

/** Estado e sincronização da sessão ao vivo exibida durante a apresentação. */
export class PresentationLiveSessionController {
  aberta = $state(false);
  readonly pausa = new ControlePausaSessao();

  toggle() {
    this.aberta = !this.aberta;
  }

  close() {
    this.aberta = false;
  }

  sincronizar() {
    if (!this.aberta) return;
    if (temBackend()) {
      void garantirSessaoProfessor()
        .then(() => this.pausa.sincronizar())
        .catch(() => {});
    } else {
      void this.pausa.sincronizar();
    }
  }
}
