// Grupo 3D, criação pelo estúdio: os slides só têm texto, para a página nova não baixar nada de 3D.
import { criarGrupo } from './grupo.mjs';
import './tresd-comum.mjs';
import { casosCena3d } from './tresd-cena-casos.mjs';
import { casoCriarCena3d } from './tresd-criar-casos.mjs';
import { casosApresentacaoCena3d } from './tresd-apresentacao-casos.mjs';
import { casosObjeto3d } from './tresd-objeto-casos.mjs';

const texto = (i, conteudo = 'preenchimento') => ({ blocos: [{ i, T: 'texto', d: { texto: conteudo } }] });
const grupo = criarGrupo('tresd', {
  cenaEstudio: texto('vazio1'),
  cenaCriar: texto('vazio2'),
  cenaIngles: texto('aula'),
  cenaApresentar: texto('aula2'),
  objeto: texto('vazio3'),
  // Tem de vir logo depois de `objeto`: a apresentação avança para ele.
  depois: texto('texto', 'Segundo slide'),
});

casosObjeto3d(grupo);
casosCena3d(grupo);
casoCriarCena3d(grupo);
casosApresentacaoCena3d(grupo);
