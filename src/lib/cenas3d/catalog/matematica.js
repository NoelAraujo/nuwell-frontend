import fluxo from './matematica/fluxo.js';
import grafico from './matematica/grafico.js';
import superficie from './matematica/superficie.js';
import terreno from './matematica/terreno.js';
import trajetoria from './matematica/trajetoria.js';

const PONTOS_EM_PYTHON = `import numpy as np
import matplotlib.pyplot as plt
fig = plt.figure()
ax = fig.add_subplot(projection="3d")
# Altura (m) de uma planta medida em 8 dias, com 3 doses de adubo
dia = [1,2,3,4,5,6,7,8, 1,2,3,4,5,6,7,8, 1,2,3,4,5,6,7,8]
dose = [0,0,0,0,0,0,0,0, 5,5,5,5,5,5,5,5, 10,10,10,10,10,10,10,10]
altura = [1,1.2,1.5,1.7,2,2.1,2.3,2.4, 1,1.5,2.1,2.7,3.2,3.7,4.1,4.4, 1,1.7,2.6,3.5,4.4,5.2,5.9,6.5]
ax.scatter(dia, dose, altura, s=70)`;
const PISTA_EM_TIKZ = String.raw`\begin{tikzpicture}
\draw[blue, thick] (0,0) -- (6,0) arc (-90:90:2) -- (0,4);
\node at (6,2) {C};
\end{tikzpicture}`;
const CURVA_EM_JULIA = `using GLMakie
fig = Figure()
ax = Axis3(fig[1,1])
t = LinRange(0, 25, 160)
x = cos.(t) .* t
y = sin.(t) .* t
z = t .* 2
lines!(ax, x, y, z, color=:purple)
scatter!(ax, x, y, z, markersize=9)`;

const scenes = [
  {
    id: 'mat-cena-curvas-nivel',
    name: 'Como ler curvas de nível',
    hint: 'Do relevo ao mapa',
    build({ part, pin, step }) {
      const a = part('mat-terreno', { params: { exagero: 4 } });
      const morro = [0];
      pin('Morro mais alto', a, [-35, 20, 78], [-60, -46], '#4053bb', morro);
      pin('Encosta íngreme: curvas juntas', a, [-66, -8, 46], [-70, 90], '#4053bb', morro);
      step('O relevo', { turn: -24, tilt: 58, zoom: 165, pan: [0, -0.03] }, [], {
        badge: '10 m de altura entre as curvas',
        note: 'Cada linha une pontos de mesma altitude. Onde a encosta é íngreme, as linhas ficam juntas.',
      });
      step('O mapa', { turn: 0, tilt: 6, zoom: 150, pan: [0, -0.05] }, [[a, { exagero: 0 }]], {
        badge: 'Vista de cima',
        note: 'Sem a altura, o relevo ainda pode ser lido: aqui, as linhas fechadas cercam os morros, e o vão entre elas é o vale.',
      });
      step('A água sobe até 40 m', { turn: -24, tilt: 58, zoom: 165, pan: [0, -0.03] }, [[a, { agua: 40 }]], {
        badge: 'Margem = curva de 40 m',
        note: 'A água parada tem altitude única: sua margem coincide com a curva de nível de 40 m, e os dois morros viram ilhas.',
      });
    },
  },
  {
    id: 'mat-cena-ciclo-agua',
    name: 'Da chuva ao aquífero',
    hint: 'Chuva, rio e subsolo',
    build({ part, step }) {
      const a = part('mat-terreno', { params: { forma: 'vale', camadas: true, curvas: false, agua: 10 } });
      const b = part('mat-fluxo', {
        lift: 105,
        size: 100,
        name: 'Chuva',
        params: { efeito: 'chuva', altura: 100, alcance: 0, largura: 170, densidade: 150 },
      });
      step('Chove na bacia', { turn: -24, tilt: 66, zoom: 125, pan: [0, 0.07] }, [], {
        badge: 'Bacia hidrográfica',
        note: 'A água que cai nas encostas escorre para o ponto mais baixo: o leito do rio.',
      });
      step('O rio enche', { turn: -10, tilt: 52, zoom: 138, pan: [0, 0.04] }, [[a, { agua: 32 }]], {
        focus: [a],
        badge: 'Nível: 10 → 32 m',
        note: 'Com mais chuva, o rio sai do leito e ocupa a várzea, a faixa plana junto às margens.',
      });
      step(
        'Parte infiltra',
        { turn: -34, tilt: 80, zoom: 150, pan: [0, 0.05] },
        [
          [a, { agua: 16 }],
          [b, { densidade: 10 }],
        ],
        {
          focus: [a],
          badge: 'Solo → aquífero → rocha',
          note: 'Outra parte atravessa o solo e fica guardada no aquífero, acima da rocha que a água não atravessa.',
        },
      );
    },
  },
  {
    id: 'mat-cena-lancamento',
    name: 'Lançamento por fórmulas',
    hint: 'Velocidade e aceleração em três instantes',
    build({ part, step }) {
      const a = part('mat-trajetoria', { params: { aceleracao: true, andamento: 0 } });
      const vista = { turn: -16, tilt: 74, zoom: 215 };
      step('Lançamento', vista, [], {
        badge: 't = 0 · v = 14,1 m/s',
        note: 'x = 10t e z = 10t − 4,9t². A velocidade (verde) sai a 45°; a aceleração (vermelha) aponta para baixo.',
      });
      step('Ponto mais alto', vista, [[a, { andamento: 51 }]], {
        badge: 'z = 5,1 m · v = 10 m/s',
        note: 'No topo só a parte vertical da velocidade se anula: o corpo segue a 10 m/s na horizontal.',
      });
      step('Descida', vista, [[a, { andamento: 100 }]], {
        badge: 't = 2 s · v = 13,9 m/s',
        note: 'A aceleração não mudou em nenhum instante: 9,8 m/s² para baixo na subida, no topo e na descida.',
      });
    },
  },
  {
    id: 'mat-cena-helice',
    name: 'Uma hélice, três vistas',
    hint: 'Círculo de cima, onda de lado',
    build({ part, step }) {
      const a = part('mat-trajetoria', {
        params: { x: '2*cos(t)', y: '2*sen(t)', z: '0.3*t', t1: 12.6, andamento: 20, sombras: false },
      });
      step('No espaço', { turn: -28, tilt: 66, zoom: 185 }, [], {
        badge: 'r = (2 cos t; 2 sen t; 0,3 t)',
        note: 'O ponto gira e sobe ao mesmo tempo. A velocidade tem sempre 2,02 m/s, mas muda de direção.',
      });
      step('De cima: um círculo', { turn: 0, tilt: 2, zoom: 160, pan: [0, -0.03] }, [[a, { andamento: 45 }]], {
        badge: 'x² + y² = 4',
        note: 'Sem ver a altura, sobra o movimento circular de raio 2 m descrito por x e y.',
      });
      step('De lado: uma onda', { turn: 0, tilt: 89, zoom: 185 }, [[a, { andamento: 70 }]], {
        badge: 'x = 2 cos t · z = 0,3 t',
        note: 'Sem ver a profundidade, x vai e volta enquanto z cresce por igual: o desenho é uma cossenoide.',
      });
    },
  },
  {
    id: 'mat-cena-curva-tikz',
    name: 'Aceleração na curva',
    hint: 'Uma pista desenhada em TikZ',
    build({ part, step }) {
      const a = part('mat-trajetoria', {
        params: { origem: 'tikz', tikz: PISTA_EM_TIKZ, emPe: false, t1: 9.14, andamento: 16, aceleracao: true },
      });
      const vista = { turn: -14, tilt: 48, zoom: 215 };
      step('Na reta', vista, [], {
        badge: 'v = 2 m/s · a = 0',
        note: 'O carrinho anda sempre a 2 m/s. Na reta a velocidade não muda em nada, e não há aceleração.',
      });
      step('Na curva', vista, [[a, { andamento: 50 }]], {
        badge: 'a = v²/R = 2² ÷ 2 = 2 m/s²',
        note: 'A rapidez ainda é 2 m/s, mas a direção muda. A aceleração (vermelha) aponta para o centro C da curva.',
      });
      step('Na volta', vista, [[a, { andamento: 84 }]], {
        badge: 'v = 2 m/s no sentido oposto',
        note: 'De novo na reta, a aceleração some. A curva só inverteu o sentido da velocidade.',
      });
    },
  },
  {
    id: 'mat-cena-gradiente',
    name: 'Gradiente e ponto de sela',
    hint: 'Plano tangente e cortes',
    build({ part, step }) {
      const a = part('mat-superficie');
      const vista = { turn: -32, tilt: 66, zoom: 190 };
      step('Na encosta', vista, [], {
        badge: 'f(1; 0) = 1 · ∇f = (2; 0)',
        note: 'Para f = x² − y², o plano tangente em (1; 0) se inclina, e o gradiente aponta para onde f mais cresce.',
      });
      step('No ponto de sela', vista, [[a, { x0: 0 }]], {
        badge: '∇f(0; 0) = (0; 0)',
        note: 'Na origem o plano tangente fica horizontal e o gradiente se anula. Isso não basta para haver máximo ou mínimo.',
      });
      step('Corte com y = 0', { ...vista, turn: -12 }, [[a, { x0: 0, mostrar: 'corteX' }]], {
        badge: 'f(x; 0) = x²',
        note: 'Ao andar no eixo x, a curva abre para cima: a origem parece um mínimo.',
      });
      step('Corte com x = 0', { ...vista, turn: -62 }, [[a, { x0: 0, mostrar: 'corteY' }]], {
        badge: 'f(0; y) = −y²',
        note: 'Ao andar no eixo y, a curva abre para baixo: a origem parece um máximo. Por isso é um ponto de sela.',
      });
    },
  },
  {
    id: 'mat-cena-codigo',
    name: 'Gráficos a partir de código',
    hint: 'Python e Julia, sem instalar nada',
    build({ part, step }) {
      const a = part('mat-grafico');
      step('Superfície', { turn: -30, tilt: 62, zoom: 190 }, [], {
        badge: 'z = sen √(x² + y²)',
        note: 'Um código comum de Matplotlib vira uma superfície que a turma pode girar.',
      });
      step('Pontos medidos', { turn: -52, tilt: 72, zoom: 190 }, [[a, { codigo: PONTOS_EM_PYTHON }]], {
        badge: 'x: dia · y: dose · z: altura',
        note: 'Dados de exemplo: a altura cresce com os dias, e cresce mais depressa com a dose maior.',
      });
      step('Curva em Julia', { turn: -28, tilt: 68, zoom: 190 }, [[a, { codigo: CURVA_EM_JULIA }]], {
        badge: 'x = t cos t · y = t sen t · z = 2t',
        note: 'O leitor também entende Makie, de Julia. A linha e os pontos usam os mesmos vetores.',
      });
    },
  },
];

export default {
  id: 'matematica',
  name: 'Matemática e mapas',
  icon: 'M4 20V4M4 20h17M6 15q4-12 7-4t8-5',
  groups: [
    { name: 'Funções e gráficos', parts: [superficie, trajetoria, grafico] },
    { name: 'Terreno e fluxo', parts: [terreno, fluxo] },
  ],
  scenes,
};
