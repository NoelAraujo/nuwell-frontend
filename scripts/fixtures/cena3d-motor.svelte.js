// Página de apoio do teste de navegador: monta blocos Cena3d reais, com props reativas.
import { mount, unmount } from 'svelte';
import Cena3d from '../../src/lib/blocos/cena3d/Cena3d.svelte';
import { criarDadosCena3d } from '../../src/lib/blocos/cena3d/modelo.ts';
import { carregarDisciplinas } from '../../src/lib/cenas3d/carregar.js';
import { motorDeMontagem } from '../../src/lib/cenas3d/montagem.ts';
import { criarMotorCena3d } from '../../src/lib/cenas3d/motor/motor.ts';

window.montarCena = (alvo, cena, extras = {}) => {
  const props = $state({
    dados: { ...criarDadosCena3d(cena), transicao: 200, ...extras.dados },
    etapa: 0,
    ...extras.props,
  });
  const instancia = mount(Cena3d, { target: alvo, props });
  return { props, desmontar: () => unmount(instancia) };
};

// Motor sem o bloco Cena3d: o teste dos gestos do estúdio fala direto com ele.
window.criarMotor = async (alvo, montagem, { estudio = true, girar = true } = {}) => {
  await carregarDisciplinas(['formas']);
  const canvas = document.createElement('canvas');
  canvas.style.cssText = 'position:absolute;inset:0;width:100%;height:100%';
  const pins = document.createElement('div');
  pins.style.cssText = 'position:absolute;inset:0;pointer-events:none';
  alvo.append(canvas, pins);
  const h = { eventos: [], grupoIds: null, falhas: [], canvas, pins };
  const avisar =
    (tipo) =>
    (...args) =>
      h.eventos.push({ tipo, args: JSON.parse(JSON.stringify(args)) });
  h.motor = criarMotorCena3d({
    canvas,
    camadaPins: pins,
    girar,
    aoFalhar: (erro) => h.falhas.push(erro.message),
    ...(estudio && {
      aoEscolher: avisar('escolher'),
      aoTransformar: avisar('transformar'),
      aoAncorar: avisar('ancorar'),
      aoAbrirMenu: avisar('menu'),
      aoAbrirPeca: avisar('abrir'),
      pecasDoGesto: (id) => (h.grupoIds?.includes(id) ? h.grupoIds : [id]),
    }),
  });
  h.carregar = (m, etapa = 0, opcoes) => h.motor.carregar(motorDeMontagem(m), etapa, opcoes);
  await h.carregar(montagem);
  window.h = h;
};
window.pronto = true;
