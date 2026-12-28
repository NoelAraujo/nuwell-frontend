// Página de apoio do teste de navegador: monta blocos Cena3d reais, com props reativas.
import { mount, unmount } from 'svelte';
import Cena3d from '../../src/lib/blocos/cena3d/Cena3d.svelte';
import { criarDadosCena3d } from '../../src/lib/blocos/cena3d/modelo.ts';

window.montarCena = (alvo, cena, extras = {}) => {
  const props = $state({
    dados: { ...criarDadosCena3d(cena), transicao: 200, ...extras.dados },
    etapa: 0,
    ...extras.props,
  });
  const instancia = mount(Cena3d, { target: alvo, props });
  return { props, desmontar: () => unmount(instancia) };
};

window.pronto = true;
