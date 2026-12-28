// Grupo 3D: os slides só têm texto, para a página nova não baixar nada de 3D.
import { criarGrupo } from './grupo.mjs';
import './tresd-comum.mjs';
import { casosApresentacaoCena3d } from './tresd-apresentacao-casos.mjs';
import { casosObjeto3d } from './tresd-objeto-casos.mjs';

const texto = (i, conteudo = 'preenchimento') => ({ blocos: [{ i, T: 'texto', d: { texto: conteudo } }] });
const grupo = criarGrupo('tresd', {
  cenaApresentar: texto('aula2'),
  objeto: texto('vazio3'),
  // Tem de vir logo depois de `objeto`: a apresentação avança para ele.
  depois: texto('texto', 'Segundo slide'),
});

casosObjeto3d(grupo);
casosApresentacaoCena3d(grupo);
