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
        badge: 'Curvas a cada 10 m',
        focus: [a],
        note: 'Leia as linhas sobre o relevo: cada curva une pontos da mesma altitude; linhas próximas marcam uma encosta mais íngreme.',
      });
      step('O mapa', { turn: 0, tilt: 6, zoom: 150, pan: [0, -0.05] }, [[a, { exagero: 0 }]], {
        badge: 'Mapa sem exagero vertical',
        focus: [a],
        note: 'De cima, acompanhe as curvas fechadas: elas contornam os pontos altos, enquanto o corredor entre as encostas marca o vale.',
      });
      step('A água sobe até 40 m', { turn: -24, tilt: 58, zoom: 165, pan: [0, -0.03] }, [[a, { agua: 40 }]], {
        badge: 'Nível da água: 40 m',
        focus: [a],
        note: 'A superfície azul marca a mesma altitude em todo o terreno. Compare sua margem com as curvas de nível ao redor.',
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
        badge: 'Vale · água inicial: 10 m',
        focus: [a, b],
        note: 'Siga a chuva pelas encostas até o canal no fundo do vale; a água azul marca o nível inicial de 10 m.',
      });
      step('O rio enche', { turn: -10, tilt: 52, zoom: 138, pan: [0, 0.04] }, [[a, { agua: 32 }]], {
        badge: 'Área alagada: 7,5% → 35%',
        focus: [a],
        note: 'Compare a mancha azul com a etapa anterior: ao subir de 10 m para 32 m, a água cobre uma área maior do vale.',
      });
      step(
        'Parte infiltra',
        { turn: -34, tilt: 80, zoom: 150, pan: [0, 0.05] },
        [
          [a, { agua: 16 }],
          [b, { densidade: 10 }],
        ],
        {
          badge: 'Área alagada: 35% → 13%',
          focus: [a],
          note: 'A superfície azul recua para 16 m. Observe abaixo do terreno as camadas do subsolo; elas ilustram onde a água pode se acumular.',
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
      const vista = { turn: -16, tilt: 62, zoom: 240 };
      step('Lançamento', vista, [], {
        badge: 't = 0 s',
        focus: [a],
        note: 'Observe o ponto no início da parábola e as setas: verde indica a velocidade; vermelha, a aceleração para baixo.',
      });
      step('Ponto mais alto', vista, [[a, { andamento: 51 }]], {
        badge: 'Topo da trajetória',
        focus: [a],
        note: 'No ponto mais alto, a componente vertical da velocidade é zero; a seta verde fica horizontal.',
      });
      step('Descida', vista, [[a, { andamento: 100 }]], {
        badge: 'Aceleração constante para baixo',
        focus: [a],
        note: 'Na descida, compare as setas com o topo: a aceleração vermelha continua para baixo e a velocidade aponta ao longo do movimento.',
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
      step('No espaço', { turn: -28, tilt: 66, zoom: 170 }, [], {
        badge: 'x = 2 cos t · y = 2 sen t · z = 0,3t',
        focus: [a],
        note: 'Acompanhe o traço: ele dá voltas no plano x-y enquanto ganha altura em z, formando uma hélice.',
      });
      step('De cima: um círculo', { turn: 0, tilt: 2, zoom: 160, pan: [0, -0.03] }, [[a, { andamento: 45 }]], {
        focus: [a],
        badge: 'x² + y² = 4',
        note: 'Sem ver a altura, sobra o movimento circular de raio 2 m descrito por x e y.',
      });
      step('De lado: uma onda', { turn: 0, tilt: 89, zoom: 185 }, [[a, { andamento: 70 }]], {
        focus: [a],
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
      const vista = { turn: -14, tilt: 48, zoom: 250 };
      step('Na reta', vista, [], {
        badge: 'Reta · aceleração nula',
        focus: [a],
        note: 'Na reta inicial, a seta verde acompanha o movimento; sem mudança de direção ou rapidez, a seta de aceleração é nula.',
      });
      step('Na curva', vista, [[a, { andamento: 50 }]], {
        badge: 'Curva · aceleração centrípeta',
        focus: [a],
        note: 'Na curva, localize C: a seta vermelha aponta para o centro enquanto a seta verde acompanha a tangente à pista.',
      });
      step('Na volta', vista, [[a, { andamento: 84 }]], {
        badge: 'Reta · sentido invertido',
        focus: [a],
        note: 'Depois da curva, a seta verde aponta no sentido oposto ao da reta inicial; na reta, a aceleração volta a ser nula.',
      });
    },
  },
  {
    id: 'mat-cena-gradiente',
    name: 'Gradiente e ponto de sela',
    hint: 'Plano tangente e cortes',
    build({ part, step }) {
      const a = part('mat-superficie');
      const vista = { turn: -32, tilt: 58, zoom: 195 };
      step('Na encosta', vista, [], {
        badge: 'f(1, 0) = 1 · ∇f(1, 0) = (2, 0)',
        focus: [a],
        note: 'No ponto marcado (1, 0), o plano tangente inclina-se na direção x. O gradiente aponta para o crescimento mais rápido.',
      });
      step('No ponto de sela', vista, [[a, { x0: 0 }]], {
        badge: '∇f(0, 0) = (0, 0)',
        focus: [a],
        note: 'Na origem, o plano tangente fica horizontal e o gradiente se anula. Observe a superfície ao redor antes de classificar o ponto.',
      });
      step('Corte com y = 0', { ...vista, turn: -12 }, [[a, { x0: 0, mostrar: 'corteX' }]], {
        badge: 'Corte y = 0: f(x, 0) = x²',
        focus: [a],
        note: 'Siga o corte destacado no eixo x: a curva sobe dos dois lados da origem, como um mínimo nesse corte.',
      });
      step('Corte com x = 0', { ...vista, turn: -62 }, [[a, { x0: 0, mostrar: 'corteY' }]], {
        badge: 'Corte x = 0: f(0, y) = −y²',
        focus: [a],
        note: 'Agora siga o corte no eixo y: ele desce dos dois lados da origem. Um corte sobe e o outro desce; a origem é sela.',
      });
    },
  },
  {
    id: 'mat-cena-codigo',
    name: 'Gráficos a partir de código',
    hint: 'Python e Julia, sem instalar nada',
    build({ part, step }) {
      const a = part('mat-grafico');
      step('Superfície', { turn: -30, tilt: 58, zoom: 155 }, [], {
        badge: 'z = sen(√(x² + y²))',
        focus: [a],
        note: 'A superfície tem cristas e vales em anéis. Gire a vista para acompanhar como a altura varia com a distância à origem.',
      });
      step('Pontos medidos', { turn: -52, tilt: 62, zoom: 155 }, [[a, { codigo: PONTOS_EM_PYTHON }]], {
        badge: '24 medidas · altura máxima: 6,5 m',
        focus: [a],
        note: 'Compare os três grupos de dose (0, 5 e 10): em cada grupo, os pontos sobem ao longo dos oito dias; dose maior chega a alturas maiores.',
      });
      step('Curva em Julia', { turn: -28, tilt: 58, zoom: 155 }, [[a, { codigo: CURVA_EM_JULIA }]], {
        badge: '160 amostras · z: 0 → 50',
        focus: [a],
        note: 'A linha roxa e os pontos marcam os mesmos valores. A espiral se afasta da origem enquanto sobe de z = 0 a z = 50.',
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
