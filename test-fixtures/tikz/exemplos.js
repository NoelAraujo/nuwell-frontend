// Fontes TikZ de exemplo. O TikZ é só o ponto de partida: depois de compilado,
// o que vive na página é o modelo de figura (ver compilador.js).

export const EXEMPLOS = [
  {
    id: 'area',
    nome: 'Área sob a curva',
    grupo: '2D',
    cima: 'y',
    tikz: String.raw`\begin{tikzpicture}[>=stealth]
  % eixos
  \draw[->] (-0.5,0) -- (5.6,0) node[right] {$x$};
  \draw[->] (0,-0.5) -- (0,3.4) node[above] {$f(x)$};
  % área entre a e b
  \fill[blue!20] (1,0)
    -- plot[domain=1:4, samples=40] (\x, {1.6 + 0.9*sin(\x*60)})
    -- (4,0) -- cycle;
  % curva
  \draw[blue, very thick, domain=0.2:5.2, samples=70]
    plot (\x, {1.6 + 0.9*sin(\x*60)});
  % limites
  \draw[dashed, gray] (1,0) -- (1,{1.6 + 0.9*sin(60)});
  \draw[dashed, gray] (4,0) -- (4,{1.6 + 0.9*sin(240)});
  \node[below] at (1,0) {$a$};
  \node[below] at (4,0) {$b$};
  \node[blue] at (2.5,0.75) {$\int_a^b f(x)\,dx$};
  % máximo
  \fill[red] (1.5,2.5) circle (2pt);
  \node[red, above right] at (1.5,2.5) {máximo};
\end{tikzpicture}`
  },
  {
    id: 'plano',
    nome: 'Plano inclinado',
    grupo: '2D',
    cima: 'y',
    tikz: String.raw`\begin{tikzpicture}[>=latex]
  % rampa
  \fill[gray!20] (0,0) -- (6,0) -- (6,3) -- cycle;
  \draw[thick] (0,0) -- (6,0) -- (6,3) -- cycle;
  \draw (1.3,0) arc (0:26.57:1.3);
  \node at (1.7,0.38) {$\theta$};
  % bloco e forças no referencial da rampa
  \begin{scope}[shift={(3,1.5)}, rotate=26.57]
    \draw[thick, fill=orange!30] (-0.75,0) rectangle (0.75,0.9);
    \coordinate (c) at (0,0.45);
    \draw[->, very thick, red] (0,0.45) -- (0,2.1) node[above] {$\vec{N}$};
    \draw[->, very thick, green!50!black] (0,0.45) -- (1.7,0.45)
      node[above] {$\vec{f}_{at}$};
  \end{scope}
  % peso, sempre na vertical
  \draw[->, very thick, blue] (c) -- ++(0,-1.9) node[below] {$m\vec{g}$};
  \fill (c) circle (1.5pt);
\end{tikzpicture}`
  },
  {
    id: 'malha',
    nome: 'Malha de controle',
    grupo: '2D',
    cima: 'y',
    tikz: String.raw`\begin{tikzpicture}[>=stealth,
    bloco/.style={draw, thick, fill=blue!10, minimum width=2.4cm,
                  minimum height=1cm, rounded corners=2pt},
    soma/.style={draw, thick, circle, minimum size=0.6cm}]
  \node[soma] (s) at (0,0) {};
  \node[bloco] (c) at (2.5,0) {Controlador};
  \node[bloco] (p) at (6,0) {Planta};
  \node[bloco, fill=orange!20] (h) at (4.25,-1.9) {Sensor};
  \draw[->] (-1.7,0) -- node[above] {$r(t)$} (s);
  \draw[->] (s) -- node[above] {$e(t)$} (c);
  \draw[->] (c) -- node[above] {$u(t)$} (p);
  \draw[->] (p) -- (8.8,0) node[above left] {$y(t)$};
  \draw[->] (7.9,0) |- (h);
  \draw[->] (h) -| (s);
  \node at (-0.3,-0.55) {$-$};
  \fill (7.9,0) circle (1.5pt);
\end{tikzpicture}`
  },
  {
    id: 'esfera',
    nome: 'Esfera e coordenadas esféricas',
    grupo: '3D',
    cima: 'z',
    tikz: String.raw`\begin{tikzpicture}[>=stealth]
  % a esfera vira um sólido de verdade (não um círculo sombreado)
  \shade[ball color=blue!30, opacity=0.3] (0,0,0) circle (2);
  % eixos
  \draw[->] (0,0,0) -- (3,0,0) node[below left] {$x$};
  \draw[->] (0,0,0) -- (0,3,0) node[right] {$y$};
  \draw[->] (0,0,0) -- (0,0,3) node[above] {$z$};
  % equador, paralelos e meridianos
  \draw[blue, thick, domain=0:360, samples=73, variable=\t]
    plot ({2*cos(\t)}, {2*sin(\t)}, {0});
  \foreach \h in {-1.2, 1.2}
    \draw[blue!60, domain=0:360, samples=73, variable=\t]
      plot ({1.6*cos(\t)}, {1.6*sin(\t)}, {\h});
  \foreach \f in {0, 45, 90, 135}
    \draw[blue!60, domain=0:360, samples=73, variable=\t]
      plot ({2*sin(\t)*cos(\f)}, {2*sin(\t)*sin(\f)}, {2*cos(\t)});
  % ponto P: theta = 50 graus, phi = 60 graus
  \draw[dashed, gray] (0,0,0) -- (0.766,1.327,0) -- (0.766,1.327,1.286);
  \draw[->, very thick, red] (0,0,0) -- (0.766,1.327,1.286);
  \fill[red] (0.766,1.327,1.286) circle (2pt);
  \node[red] at (0.95,1.65,1.6) {$P$};
  % ângulos
  \draw[orange, thick, domain=0:60, samples=20, variable=\t]
    plot ({0.8*cos(\t)}, {0.8*sin(\t)}, {0});
  \node[orange] at (0.95,0.5,0) {$\varphi$};
  \draw[green!50!black, thick, domain=0:50, samples=20, variable=\t]
    plot ({0.9*sin(\t)*cos(60)}, {0.9*sin(\t)*sin(60)}, {0.9*cos(\t)});
  \node[green!50!black] at (0.3,0.52,1.15) {$\theta$};
\end{tikzpicture}`
  },
  {
    id: 'onda',
    nome: 'Onda eletromagnética',
    grupo: '3D',
    cima: 'y',
    tikz: String.raw`\begin{tikzpicture}[>=stealth]
  % direção de propagação
  \draw[->, thick] (0,0,0) -- (9.4,0,0) node[right] {$x$};
  \draw[->] (0,0,0) -- (0,2.1,0);
  \draw[->] (0,0,0) -- (0,0,2.1);
  % campo elétrico: oscila em y
  \draw[red, very thick, domain=0:8.5, samples=120, variable=\t]
    plot ({\t}, {1.4*sin(\t*90)}, {0});
  % campo magnético: oscila em z, na mesma fase
  \draw[blue, very thick, domain=0:8.5, samples=120, variable=\t]
    plot ({\t}, {0}, {1.4*sin(\t*90)});
  % vetores dos campos ao longo do eixo
  \foreach \k in {0.25, 0.75, ..., 8.25} {
    \draw[->, red!70] (\k,0,0) -- (\k, {1.4*sin(\k*90)}, 0);
    \draw[->, blue!70] (\k,0,0) -- (\k, 0, {1.4*sin(\k*90)});
  }
  \node[red] at (0,2.45,0) {$\vec{E}$};
  \node[blue] at (0,0,2.5) {$\vec{B}$};
  % comprimento de onda
  \draw[<->, gray] (1,-1.8,0) -- (5,-1.8,0);
  \node[gray] at (3,-2.15,0) {$\lambda$};
  % velocidade
  \draw[->, very thick, green!50!black] (8.4,0.9,0) -- (9.6,0.9,0);
  \node[green!50!black] at (9,1.3,0) {$\vec{c}$};
\end{tikzpicture}`
  },
  {
    id: 'rede', nome: 'Rede neural', grupo: '2D', cima: 'y',
    tikz: String.raw`\begin{tikzpicture}[>=stealth,
    neuronio/.style={circle, draw, thick, inner sep=0pt, minimum size=0.7cm},
    entrada/.style={neuronio, fill=green!20},
    oculta/.style={neuronio, fill=blue!15},
    saida/.style={neuronio, fill=red!20}]
  % camadas
  \foreach \i in {1,...,4}
    \node[entrada] (e\i) at (0, {3.25 - 1.3*\i}) {$x_\i$};
  \foreach \j in {1,...,5}
    \node[oculta] (h\j) at (2.6, {3 - \j}) {};
  \foreach \j in {1,...,5}
    \node[oculta] (g\j) at (5.2, {3 - \j}) {};
  \foreach \k in {1,2}
    \node[saida] (s\k) at (7.8, {1.5 - \k}) {$y_\k$};
  % ligações: todo neurônio fala com a camada seguinte
  \foreach \i in {1,...,4}
    \foreach \j in {1,...,5}
      \draw[gray, thin] (e\i) -- (h\j);
  \foreach \i in {1,...,5}
    \foreach \j in {1,...,5}
      \draw[gray, thin] (h\i) -- (g\j);
  \foreach \j in {1,...,5}
    \foreach \k in {1,2}
      \draw[gray, thin, ->] (g\j) -- (s\k);
  % um caminho em destaque
  \draw[orange, very thick] (e2) -- (h4) -- (g2);
  \draw[orange, very thick, ->] (g2) -- (s1);
  % legendas
  \node at (0, 2.9) {entrada};
  \node at (3.9, 2.9) {camadas ocultas};
  \node at (7.8, 1.4) {saída};
  \node[orange] at (3.9, -2.9) {$a_j = \sigma\left(\sum_i w_{ij} x_i + b_j\right)$};
\end{tikzpicture}`
  },
  {
    id: 'automato', nome: 'Máquina de estados', grupo: '2D', cima: 'y',
    tikz: String.raw`\begin{tikzpicture}[>=stealth,
    estado/.style={circle, draw, thick, minimum size=1.1cm, fill=blue!10},
    final/.style={estado, double, fill=green!20}]
  \node[estado] (q0) at (0,0) {$q_0$};
  \node[estado] (q1) at (3,1.6) {$q_1$};
  \node[estado] (q2) at (3,-1.6) {$q_2$};
  \node[final]  (q3) at (6,0) {$q_3$};
  \draw[->, thick] (-1.6,0) -- (q0);
  \draw[->] (q0) to[bend left=20] node[above left] {$a$} (q1);
  \draw[->] (q0) to[bend right=20] node[below left] {$b$} (q2);
  \draw[->] (q1) to[bend left=20] node[above right] {$b$} (q3);
  \draw[->] (q2) to[bend right=20] node[below right] {$a$} (q3);
  \draw[->] (q1) to[bend left=15] node[right] {$a$} (q2);
  \draw[->] (q2) to[bend left=15] node[left] {$b$} (q1);
  \draw[->, red] (q3) to[out=120, in=60, looseness=6] node[above] {$a, b$} (q3);
  \draw[->, dashed, gray] (q3) to[out=-90, in=-90, looseness=1.9] node[below] {reinicia} (q0);
\end{tikzpicture}`
  },
  {
    id: 'trig', nome: 'Círculo trigonométrico', grupo: '2D', cima: 'y',
    tikz: String.raw`\begin{tikzpicture}[>=stealth, scale=2.2]
  \def\ang{40}
  % grade e eixos
  \draw[gray!40, very thin, step=0.5] (-1.3,-1.3) grid (1.3,1.3);
  \draw[->] (-1.4,0) -- (1.5,0) node[right] {$x$};
  \draw[->] (0,-1.4) -- (0,1.5) node[above] {$y$};
  \draw[thick] (0,0) circle (1);
  % marcas a cada 30 graus
  \foreach \a in {0,30,...,330}
    \draw[gray] (\a:0.96) -- (\a:1.04);
  \foreach \a/\t in {120/\frac{2\pi}{3}, 210/\frac{7\pi}{6}, 300/\frac{5\pi}{3}}
    \node[gray] at (\a:1.22) {$\t$};
  % ângulo
  \coordinate (O) at (0,0);
  \coordinate (P) at (\ang:1);
  \fill[orange!30] (0,0) -- (0.32,0) arc (0:\ang:0.32) -- cycle;
  \draw[orange, thick] (0.32,0) arc (0:\ang:0.32);
  \node[orange] at ({\ang/2}:0.45) {$\theta$};
  % raio, seno, cosseno, tangente
  \draw[very thick] (0,0) -- (P);
  \draw[red, very thick] (P) -- (P |- O) node[midway, left] {$\sin\theta$};
  \draw[blue, very thick] (0,0) -- (P |- O) node[midway, below] {$\cos\theta$};
  \draw[green!50!black, very thick] (1,0) -- (1, {tan(\ang)}) node[midway, right] {$\tan\theta$};
  \draw[dashed, gray] (P) -- (1, {tan(\ang)});
  \fill (P) circle (0.8pt) node[above left] {$P$};
\end{tikzpicture}`
  },
  {
    id: 'fourier', nome: 'Série de Fourier', grupo: '2D', cima: 'y',
    tikz: String.raw`\begin{tikzpicture}[>=stealth, xscale=1.25, yscale=1.5]
  \draw[->] (-0.3,0) -- (6.9,0) node[right] {$t$};
  \draw[->] (0,-1.5) -- (0,1.7) node[above] {$f(t)$};
  \foreach \x/\l in {3.1416/\pi, 6.2832/2\pi}
    \draw (\x,0.06) -- (\x,-0.06) node[below] {$\l$};
  % onda quadrada que se quer aproximar
  \draw[gray, dashed, thick] (0,1) -- (3.1416,1) -- (3.1416,-1) -- (6.2832,-1);
  % harmônicos ímpares, cada vez menores
  \foreach \n/\c in {1/blue, 3/cyan, 5/green!50!black, 7/orange}
    \draw[\c, thin, domain=0:6.2832, samples=160]
      plot (\x, {1.2732/\n*sin(\n*\x r)});
  % soma dos quatro primeiros termos
  \draw[red, very thick, domain=0:6.2832, samples=220]
    plot (\x, {1.2732*(sin(\x r) + sin(3*\x r)/3 + sin(5*\x r)/5 + sin(7*\x r)/7)});
  \node[red] at (4.6,1.45) {$\frac{4}{\pi}\sum_{k=1}^{4}\frac{\sin((2k-1)t)}{2k-1}$};
  \node[gray, above right] at (0,1) {onda quadrada};
\end{tikzpicture}`
  },
  {
    id: 'circuito', nome: 'Circuito RLC', grupo: '2D', cima: 'y',
    tikz: String.raw`\begin{tikzpicture}[>=stealth, thick]
  % fonte
  \draw (0,0) -- (0,1.1);
  \draw (0,1.5) circle (0.4);
  \draw (0,1.9) -- (0,3) -- (1,3);
  \draw[thin, domain=-0.22:0.22, samples=30] plot (\x, {1.5 + 0.16*sin(\x*818)});
  \node[left] at (-0.45,1.5) {$v(t)$};
  % resistor em zigue-zague
  \draw[red] (1,3) -- (1.15,3.25) -- (1.45,2.75) -- (1.75,3.25) -- (2.05,2.75)
    -- (2.35,3.25) -- (2.65,2.75) -- (2.8,3);
  \node[red, above] at (1.9,3.3) {$R$};
  \draw (2.8,3) -- (3.8,3);
  % indutor: quatro meias-voltas
  \foreach \k in {0,1,2,3}
    \draw[blue] ({3.8 + 0.5*\k},3) arc (180:0:0.25);
  \node[blue, above] at (4.8,3.3) {$L$};
  \draw (5.8,3) -- (7,3) -- (7,1.65);
  % capacitor
  \draw[green!50!black, very thick] (6.55,1.65) -- (7.45,1.65);
  \draw[green!50!black, very thick] (6.55,1.35) -- (7.45,1.35);
  \node[green!50!black, right] at (7.5,1.5) {$C$};
  \draw (7,1.35) -- (7,0) -- (0,0);
  % corrente
  \draw[->, orange, very thick] (2.9,3.45) -- (3.7,3.45) node[above, midway] {$i(t)$};
  % terra
  \draw (3.5,0) -- (3.5,-0.3);
  \foreach \w/\h in {0.35/-0.3, 0.22/-0.42, 0.1/-0.54}
    \draw (3.5-\w,\h) -- (3.5+\w,\h);
  \node at (3.5,1.5) {$L\frac{di}{dt} + Ri + \frac{1}{C}\int i\,dt = v(t)$};
\end{tikzpicture}`
  },
  {
    id: 'sela', nome: 'Superfície em sela', grupo: '3D', cima: 'z',
    tikz: String.raw`\begin{tikzpicture}[>=stealth]
  % eixos
  \draw[->] (0,0,0) -- (3,0,0) node[right] {$x$};
  \draw[->] (0,0,0) -- (0,3,0) node[right] {$y$};
  \draw[->] (0,0,-1.6) -- (0,0,2.4) node[above] {$z$};
  % malha: z = (x^2 - y^2)/3
  \foreach \c in {-2,-1.5,...,2} {
    \draw[blue!70, domain=-2:2, samples=30, variable=\t]
      plot ({\t}, {\c}, {(\t*\t - \c*\c)/3});
    \draw[cyan!70!black, domain=-2:2, samples=30, variable=\t]
      plot ({\c}, {\t}, {(\c*\c - \t*\t)/3});
  }
  % as duas parábolas que passam pelo ponto de sela
  \draw[red, very thick, domain=-2:2, samples=40, variable=\t]
    plot ({\t}, {0}, {\t*\t/3});
  \draw[orange, very thick, domain=-2:2, samples=40, variable=\t]
    plot ({0}, {\t}, {-\t*\t/3});
  \fill[black] (0,0,0) circle (2pt);
  \node at (0.5,0.5,0.45) {ponto de sela};
  \node[red] at (2.3,0,1.9) {mínimo em $x$};
  \node[orange] at (0,2.4,-1.75) {máximo em $y$};
  \node[blue] at (-2,-2,1.2) {$z = \frac{x^2 - y^2}{3}$};
\end{tikzpicture}`
  },
  {
    id: 'cristal', nome: 'Rede cristalina (CCC)', grupo: '3D', cima: 'z',
    tikz: String.raw`\begin{tikzpicture}
  \def\a{3}
  % arestas da célula unitária
  \foreach \u in {0,\a}
    \foreach \v in {0,\a} {
      \draw[gray, thick] (0,\u,\v) -- (\a,\u,\v);
      \draw[gray, thick] (\u,0,\v) -- (\u,\a,\v);
      \draw[gray, thick] (\u,\v,0) -- (\u,\v,\a);
    }
  % diagonais até o átomo do centro
  \foreach \x in {0,\a}
    \foreach \y in {0,\a}
      \foreach \z in {0,\a}
        \draw[orange, dashed] (\x,\y,\z) -- (1.5,1.5,1.5);
  % átomos dos vértices
  \foreach \x in {0,\a}
    \foreach \y in {0,\a}
      \foreach \z in {0,\a}
        \shade[ball color=blue!60] (\x,\y,\z) circle (0.42);
  % átomo do centro
  \shade[ball color=red!70] (1.5,1.5,1.5) circle (0.55);
  % parâmetro de rede
  \draw[<->, thick] (0,-0.7,0) -- (\a,-0.7,0);
  \node at (1.5,-1.1,0) {$a$};
  \node[orange] at (3.6,3.6,1.9) {$\frac{\sqrt{3}}{2}a$};
\end{tikzpicture}`
  },
  {
    id: 'solenoide', nome: 'Solenoide e campo magnético', grupo: '3D', cima: 'y',
    tikz: String.raw`\begin{tikzpicture}[>=stealth]
  % eixo
  \draw[->, gray] (-4.6,0,0) -- (4.8,0,0) node[right] {$x$};
  % espiras: hélice ao longo de x
  \draw[orange, very thick, domain=0:3600, samples=400, variable=\t]
    plot ({-3 + \t/600}, {1.1*cos(\t)}, {1.1*sin(\t)});
  % fios de entrada e saída
  \draw[orange, very thick] (-3,1.1,0) -- (-3,2.4,0);
  \draw[orange, very thick] (3,1.1,0) -- (3,2.4,0);
  \draw[->, orange, thick] (-3.3,2.3,0) -- (-3.3,1.5,0);
  \node[orange] at (-3.7,1.9,0) {$I$};
  % campo no interior: uniforme
  \foreach \r/\f in {0/0, 0.6/0, 0.6/90, 0.6/180, 0.6/270}
    \draw[->, blue, thick] (-2.6, {\r*cos(\f)}, {\r*sin(\f)}) -- (2.6, {\r*cos(\f)}, {\r*sin(\f)});
  % linhas que fecham por fora
  \foreach \f in {0, 90, 180, 270}
    \foreach \h in {2.2, 3.2}
      \draw[blue!50, domain=0:180, samples=40, variable=\t]
        plot ({3.9*cos(\t)}, {(0.6 + \h*sin(\t))*cos(\f)}, {(0.6 + \h*sin(\t))*sin(\f)});
  \node[blue] at (0,0.25,0) {$\vec{B}$};
  \node[blue] at (0,-1.9,0) {$B = \mu_0 n I$};
\end{tikzpicture}`
  },
  {
    id: 'gauss', nome: 'Lei de Gauss', grupo: '3D', cima: 'z',
    tikz: String.raw`\begin{tikzpicture}[>=stealth]
  % superfície gaussiana
  \shade[ball color=cyan!40, opacity=0.22] (0,0,0) circle (2.2);
  \foreach \f in {0, 60, 120}
    \draw[cyan!60!black, thin, domain=0:360, samples=73, variable=\t]
      plot ({2.2*sin(\t)*cos(\f)}, {2.2*sin(\t)*sin(\f)}, {2.2*cos(\t)});
  \draw[cyan!60!black, thin, domain=0:360, samples=73, variable=\t]
    plot ({2.2*cos(\t)}, {2.2*sin(\t)}, {0});
  % carga no centro
  \shade[ball color=red] (0,0,0) circle (0.3);
  \node[red] at (0.45,0.45,0.5) {$+q$};
  % campo radial: sai em todas as direções
  \foreach \th in {30, 90, 150}
    \foreach \ph in {0, 60, ..., 300}
      \draw[->, red!80, thick]
        ({0.6*sin(\th)*cos(\ph)}, {0.6*sin(\th)*sin(\ph)}, {0.6*cos(\th)})
        -- ({3.3*sin(\th)*cos(\ph)}, {3.3*sin(\th)*sin(\ph)}, {3.3*cos(\th)});
  \draw[->, red!80, thick] (0,0,0.6) -- (0,0,3.3);
  \draw[->, red!80, thick] (0,0,-0.6) -- (0,0,-3.3);
  % elemento de área e sua normal
  \draw[->, very thick, green!50!black] (1.556,1.556,0) -- (2.4,2.4,0);
  \node[green!50!black] at (2.75,2.75,0) {$d\vec{A}$};
  \node at (0,0,3.8) {$\oint \vec{E}\cdot d\vec{A} = \frac{q}{\varepsilon_0}$};
  \node[red] at (3.1,0,2.2) {$\vec{E}$};
\end{tikzpicture}`
  },
  {
    id: 'toro', nome: 'Toro', grupo: '3D', cima: 'z',
    tikz: String.raw`\begin{tikzpicture}[>=stealth]
  \def\R{2.4}
  \def\r{0.9}
  % paralelos: giram em volta do eixo z
  \foreach \v in {0, 30, ..., 330}
    \draw[blue!70, domain=0:360, samples=73, variable=\u]
      plot ({(\R + \r*cos(\v))*cos(\u)}, {(\R + \r*cos(\v))*sin(\u)}, {\r*sin(\v)});
  % meridianos: círculos do tubo
  \foreach \u in {0, 20, ..., 340}
    \draw[cyan!60!black, domain=0:360, samples=37, variable=\v]
      plot ({(\R + \r*cos(\v))*cos(\u)}, {(\R + \r*cos(\v))*sin(\u)}, {\r*sin(\v)});
  % os dois raios
  \draw[->] (0,0,-1.6) -- (0,0,2) node[above] {$z$};
  \draw[red, very thick] (0,0,0) -- (\R,0,0);
  \node[red] at (1.2,0,0.3) {$R$};
  \draw[orange, very thick] (\R,0,0) -- ({\R + \r*cos(60)}, 0, {\r*sin(60)});
  \node[orange] at (3.2,0,0.25) {$r$};
  \draw[red, dashed, domain=0:360, samples=73, variable=\u]
    plot ({\R*cos(\u)}, {\R*sin(\u)}, {0});
  \node at (0,0,-2.1) {$V = 2\pi^2 R r^2$};
\end{tikzpicture}`
  }
];
