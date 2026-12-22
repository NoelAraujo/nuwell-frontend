// Página de apoio do teste de navegador: monta os painéis de criação da cena 3D (menu, propriedades e desenho)
// com um bloco reativo, sem a casca do estúdio.
import '../../src/lib/block-studio/estilos/controles.css';
import { mount, unmount } from 'svelte';
import { criarDadosCena3d } from '../../src/lib/blocos/cena3d/modelo.ts';
import { montagemEmBranco } from '../../src/lib/cenas3d/montagem.ts';
import Desenho from '../../src/lib/block-studio/cena3d/Cena3dDesenho.svelte';
import MenuAdicionar from '../../src/lib/block-studio/cena3d/Cena3dMenuAdicionar.svelte';
import Propriedades from '../../src/lib/block-studio/cena3d/Cena3dPropriedades.svelte';
import { uiCena3d as ui } from '../../src/lib/block-studio/cena3d/ui.svelte.ts';

const estado = $state({ dados: { ...criarDadosCena3d(''), montagem: montagemEmBranco() } });
const patches = [];

function atualizar(patch, unset = []) {
  patches.push(patch);
  const novo = { ...estado.dados, ...patch };
  for (const chave of unset) delete novo[chave];
  estado.dados = novo;
}

$effect.root(() => {
  $effect(() => void ui.preparar(estado.dados));
});

const componentes = { menu: MenuAdicionar, propriedades: Propriedades, desenho: Desenho };
window.cena3d = {
  ui,
  patches,
  dados: () => JSON.parse(JSON.stringify(estado.dados)),
  /** Troca a montagem inteira (sem passar pelo histórico) e espera as disciplinas ficarem prontas. */
  async definir(montagem) {
    estado.dados = { ...estado.dados, montagem };
    await ui.preparar(estado.dados);
  },
  /** Para testar camadas antes de a disciplina `formas` existir. */
  liberar(...ids) {
    ui.carregadas = new Set([...ui.carregadas, ...ids]);
  },
  montar(nome, alvo, extras = {}) {
    const instancia = mount(componentes[nome], {
      target: alvo,
      props: {
        get dados() {
          return estado.dados;
        },
        atualizar,
        ...extras,
      },
    });
    return () => unmount(instancia);
  },
};
window.pronto = true;
