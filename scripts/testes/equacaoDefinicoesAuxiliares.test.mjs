// MEMÓRIA: não remover este import. Use npm test -- scripts/equacaoDefinicoesAuxiliares.test.mjs;
// systemd-run limita toda a árvore a 4 GiB, sem swap. Ver docs/TESTES-E-MEMORIA.md.
import '../exigir-limite-memoria.mjs';
import assert from 'node:assert/strict';
import test from 'node:test';
import { expandirDefinicoesAuxiliares } from '../../src/lib/block-studio/equacao/graficos/definicoesAuxiliares.ts';
import { classifyEquationPlot, classifyLatex } from '../../src/lib/block-studio/equacao/graficos/engine.bundle.js';

function detectarComFallback(latex) {
  const bruto = classifyEquationPlot(latex);
  if (bruto.plotable && bruto.candidates.length > 0) {
    return {
      origem: 'bruto',
      tipos: bruto.candidates.map((c) => c.type),
      deteccoes: classifyLatex(latex).map((d) => d.type?.id),
    };
  }
  const expandida = expandirDefinicoesAuxiliares(latex);
  if (!expandida) {
    return { origem: 'nenhum', tipos: [], deteccoes: classifyLatex(latex).map((d) => d.type?.id) };
  }
  const alt = classifyEquationPlot(expandida);
  return {
    origem: 'expandida',
    expandida,
    tipos: alt.candidates.map((c) => c.type),
    deteccoes: classifyLatex(expandida).map((d) => d.type?.id),
  };
}

test('expande definição auxiliar simples (slide 17 / função sinc)', () => {
  const resultado = expandirDefinicoesAuxiliares('z(x,y)=sin(r)/r,r=\\sqrt{(x^2{}+y^2{})}');
  assert.equal(resultado, 'z(x,y)=sin((\\sqrt{(x^2{}+y^2{})}))/(\\sqrt{(x^2{}+y^2{})})');
});

test('expande com espaçamentos LaTeX, ponto-e-vírgula e conectores textuais', () => {
  assert.equal(
    expandirDefinicoesAuxiliares('z(x,y) = \\frac{\\sin(r)}{r}, \\; r = \\sqrt{x^2+y^2}'),
    'z(x,y) = \\frac{\\sin((\\sqrt{x^2+y^2}))}{(\\sqrt{x^2+y^2})}',
  );
  assert.equal(
    expandirDefinicoesAuxiliares('z(x,y) = \\sin(r)/r, \\text{ onde } r = \\sqrt{x^2+y^2}'),
    'z(x,y) = \\sin((\\sqrt{x^2+y^2}))/(\\sqrt{x^2+y^2})',
  );
  assert.equal(
    expandirDefinicoesAuxiliares('z(x,y) = \\sin(r)/r; \\quad r = x^2 + y^2'),
    'z(x,y) = \\sin((x^2 + y^2))/(x^2 + y^2)',
  );
  assert.equal(
    expandirDefinicoesAuxiliares('f(x) = a \\sin(k x), \\text{com } a = 2, k = 3'),
    'f(x) = (2) \\sin((3) x)',
  );
});

test('expande definições auxiliares encadeadas e símbolos gregos', () => {
  assert.equal(
    expandirDefinicoesAuxiliares('z(x,y) = e^{-u}, u = r^2, r = \\sqrt{x^2+y^2}'),
    'z(x,y) = e^{-((\\sqrt{x^2+y^2})^2)}',
  );
  assert.equal(expandirDefinicoesAuxiliares('f(x) = \\cos(\\omega x), \\omega = 2'), 'f(x) = \\cos((2) x)');
});

test('não corrompe comandos LaTeX nem nomes de funções que contêm a mesma letra', () => {
  const res = expandirDefinicoesAuxiliares('z(x,y) = \\frac{\\sin(r)}{\\sqrt{r}}, r = x^2+y^2');
  assert.equal(res, 'z(x,y) = \\frac{\\sin((x^2+y^2))}{\\sqrt{(x^2+y^2)}}');
  assert.ok(res?.includes('\\frac'), 'não deve alterar \\frac');
  assert.ok(res?.includes('\\sqrt'), 'não deve alterar \\sqrt');

  const comArccos = expandirDefinicoesAuxiliares('y = \\arccos(r) + r, r = x/2');
  assert.equal(comArccos, 'y = \\arccos((x/2)) + (x/2)');

  const comSubscrito = expandirDefinicoesAuxiliares('y = r_1 + r, r = x^2');
  assert.equal(comSubscrito, 'y = r_1 + (x^2)');
});

test('não mexe em curvas paramétricas, PVIs, sistemas lineares, domínios ou ambientes', () => {
  // Curva paramétrica 2D e superfície paramétrica 3D
  assert.equal(expandirDefinicoesAuxiliares('x(t) = \\cos(t), y(t) = \\sin(t)'), null);
  assert.equal(expandirDefinicoesAuxiliares('x(u,v) = \\cos(u), y(u,v) = \\sin(u), z(u,v) = v'), null);
  // EDO com condição inicial (PVI)
  assert.equal(expandirDefinicoesAuxiliares("y' = -2y, y(0) = 1"), null);
  assert.equal(expandirDefinicoesAuxiliares("y'' + y = 0, y(0) = 1, y'(0) = 0"), null);
  // Sistema de equações
  assert.equal(expandirDefinicoesAuxiliares('x + y = 3, x - y = 1'), null);
  assert.equal(expandirDefinicoesAuxiliares('2x + y = 5; x - 3y = -1'), null);
  // Restrição de domínio / desigualdade
  assert.equal(expandirDefinicoesAuxiliares('y = x^2, x \\in [-2, 2]'), null);
  assert.equal(expandirDefinicoesAuxiliares('y = 1/x, x \\neq 0'), null);
  assert.equal(expandirDefinicoesAuxiliares('f(x) = \\sin(x), 0 \\le x \\le 2\\pi'), null);
  // Definição auxiliar não utilizada na principal (evita engolir equações independentes)
  assert.equal(expandirDefinicoesAuxiliares('y = x^2, k = 3'), null);
  // Vírgula dentro de função/parênteses sem definição auxiliar
  assert.equal(expandirDefinicoesAuxiliares('z(x,y) = x^2 - y^2'), null);
  // Ambientes LaTeX
  assert.equal(expandirDefinicoesAuxiliares('\\begin{aligned} y &= r \\\\ r &= x^2 \\end{aligned}'), null);
});

test('rejeita ciclos e autorreferência sem entrar em loop infinito', () => {
  assert.equal(expandirDefinicoesAuxiliares('y = r, r = r + 1'), null);
  assert.equal(expandirDefinicoesAuxiliares('y = a + b, a = b + 1, b = a - 1'), null);
  assert.equal(expandirDefinicoesAuxiliares('y = r, r = x, r = 2x'), null);
});

test('integração com motor: slide 17 e variações geram surface_3d', () => {
  const casos3D = [
    'z(x,y)=sin(r)/r,r=\\sqrt{(x^2{}+y^2{})}',
    'z(x,y) = \\frac{\\sin(r)}{r}, \\; r = \\sqrt{x^2 + y^2}',
    'z(x,y) = \\sin(r)/r, \\text{ onde } r = \\sqrt{x^2+y^2}',
    'z(x,y) = e^{-u}, u = r^2, r = \\sqrt{x^2+y^2}',
  ];
  for (const expr of casos3D) {
    const res = detectarComFallback(expr);
    assert.equal(res.origem, 'expandida', `Deveria usar expansão para "${expr}"`);
    assert.ok(
      res.tipos.includes('surface_3d'),
      `Esperava surface_3d para "${expr}", recebeu: ${JSON.stringify(res.tipos)}`,
    );
  }
});

test('integração com motor: constantes auxiliares em 2D geram line_2d', () => {
  const res = detectarComFallback('f(x) = a \\sin(k x), a = 2, k = 3');
  assert.equal(res.origem, 'expandida');
  assert.ok(res.tipos.includes('line_2d'), `Esperava line_2d, recebeu: ${JSON.stringify(res.tipos)}`);
});

test('integração com motor: não altera classificações já existentes', () => {
  const sela = detectarComFallback('z(x,y) = x^2 - y^2');
  assert.equal(sela.origem, 'bruto');
  assert.ok(sela.tipos.includes('surface_3d'));

  const param = detectarComFallback('x(t) = \\cos(t), y(t) = \\sin(t)');
  assert.equal(param.origem, 'bruto');
  assert.ok(param.tipos.length > 0, 'curva paramétrica continua plotável');

  const edo = detectarComFallback("y' = -2y, y(0) = 1");
  assert.equal(edo.origem, 'bruto');
  assert.ok(
    edo.deteccoes.includes('ode_1st') || edo.tipos.includes('ode_1st_order'),
    'PVI continua como EDO de 1ª ordem',
  );
});
