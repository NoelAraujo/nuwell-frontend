import { requireMath } from '../runtime.js';
import { solveOde2ndOrderTsit5, solveOde1stOrderTsit5 } from '../solvers/ode-numerical-solver.js';
import { resolvePanelAspect, resolveSceneAspect, resolveZRange } from './scene-aspect.js';
import { buildAnnularGrid, resolveBoxClipRatio } from './polar-grid.js';
import { resolveDomainPair } from './domain-range.js';
import { limitarAmostras } from '../../seguranca/limites.js';

export function attachBasicPlots(AdvancedPlotEngine) {
  Object.assign(AdvancedPlotEngine.prototype, {
    toFiniteNumber(value) {
      const numeric = typeof value === 'number' ? value : Number(value);
      return Number.isFinite(numeric) ? numeric : null;
    },

    resolveExplicitRange(domain, fallbackLower, fallbackUpper, sampleCount = 200) {
      const fallback = {
        min: fallbackLower,
        max: fallbackUpper,
        axisMin: fallbackLower,
        axisMax: fallbackUpper
      };
      if (!domain) return fallback;
      const lower = this.toFiniteNumber(domain.lower);
      const upper = this.toFiniteNumber(domain.upper);
      if (lower === null || upper === null || !(upper > lower)) return fallback;

      const span = upper - lower;
      const epsilon = Math.max(span / Math.max(sampleCount * 4, 1000), 1e-6);
      const min = domain.lowerInclusive ? lower : lower + epsilon;
      const max = domain.upperInclusive ? upper : upper - epsilon;
      if (!(max > min)) return fallback;

      return {
        min,
        max,
        axisMin: lower,
        axisMax: upper
      };
    },

    buildLinearSamples(domain, fallbackLower, fallbackUpper, sampleCount = 401) {
      const amostras = limitarAmostras(sampleCount, 401);
      const range = this.resolveExplicitRange(domain, fallbackLower, fallbackUpper, amostras);
      if (amostras <= 1) return { values: [range.min], range };
      const step = (range.max - range.min) / (amostras - 1);
      const values = [];
      for (let index = 0; index < amostras; index += 1) {
        values.push(range.min + index * step);
      }
      return { values, range };
    },

    /**
     * Domínio digitado no menu de configurações, sobreposto ao automático.
     *
     * As quatro entradas (x/y mín-máx) vencem o domínio que a própria equação
     * declara: quem digitou o valor quis aquele recorte, e é a única forma de
     * enquadrar a superfície sem reescrever a equação. `''`/inválido =
     * automático para aquele lado; sem declaração, o lado ausente usa `-5..5`.
     * Intervalo completo degenerado = automático.
     */
    resolveSettingsDomain(domains, var1, var2) {
      const settings = this.settings || {};
      const pairs = [
        [var1, settings.domainXMin, settings.domainXMax],
        [var2, settings.domainYMin, settings.domainYMax]
      ];
      let next = null;
      for (const [variable, rawLower, rawUpper] of pairs) {
        if (!variable) continue;
        const lower = this.toDomainBound(rawLower);
        const upper = this.toDomainBound(rawUpper);
        if (lower === null && upper === null) continue;
        const original = domains?.[variable];
        const originalLower = this.toDomainBound(original?.lower);
        const originalUpper = this.toDomainBound(original?.upper);
        const effectiveLower = lower === null ? (originalLower ?? -5) : lower;
        const effectiveUpper = upper === null ? (originalUpper ?? 5) : upper;
        if (!(effectiveUpper > effectiveLower)) continue;
        if (!next) next = { ...(domains || {}) };
        next[variable] = {
          lower: effectiveLower,
          upper: effectiveUpper,
          lowerInclusive: true,
          upperInclusive: true,
          lowerExpr: String(effectiveLower),
          upperExpr: String(effectiveUpper)
        };
      }
      return next || domains || {};
    },

    /**
     * Override de domínio 1D para curvas paramétricas (`parametric_2d` /
     * `parametric_3d`) e PDE heat. O schema entrega `domainXMin/Max` mas o
     * motor amostra sobre um único eixo (`t`, `x`); este helper devolve o
     * `candidate.domain` com cada limite digitado substituído isoladamente.
     */
    applySingleDomain(originalDomain) {
      const settings = this.settings || {};
      const lower = this.toDomainBound(settings.domainXMin);
      const upper = this.toDomainBound(settings.domainXMax);
      if (lower === null && upper === null) return originalDomain;
      const originalLower = this.toDomainBound(originalDomain?.lower);
      const originalUpper = this.toDomainBound(originalDomain?.upper);
      const effectiveLower = lower === null ? (originalLower ?? -20) : lower;
      const effectiveUpper = upper === null ? (originalUpper ?? 20) : upper;
      if (!(effectiveUpper > effectiveLower)) return originalDomain;
      return {
        lower: effectiveLower,
        upper: effectiveUpper,
        lowerInclusive: true,
        upperInclusive: true,
        lowerExpr: String(effectiveLower),
        upperExpr: String(effectiveUpper)
      };
    },

    /**
     * Converte um limite do modal em número. Diferente de `toFiniteNumber`,
     * string vazia NÃO vira 0 (`Number('')` é 0): vazio significa "automático".
     */
    toDomainBound(value) {
      if (value === undefined || value === null) return null;
      if (typeof value === 'string' && value.trim() === '') return null;
      return this.toFiniteNumber(value);
    },

    /**
     * Janela de visualização (mín-máx dos eixos do Plotly) digitada no menu
     * de configurações. NÃO recorta a amostra — só enquadra.
     *
     * Cada limite válido vira parte do range. O lado vazio fica `null`, para
     * o Plotly fazer autorange só daquele lado. Um par completo degenerado
     * continua sendo descartado.
     *
     * É o complemento de `resolveSettingsDomain`: juntos, cobrem as 13
     * famílias do W6.8 — janela onde os dados já estão prontos, domínio onde
     * a família precisa resamplingar.
     */
    resolveWindowRanges() {
      const settings = this.settings || {};
      const pick = (rawMin, rawMax) => {
        const lower = this.toDomainBound(rawMin);
        const upper = this.toDomainBound(rawMax);
        if (lower === null && upper === null) return null;
        if (lower !== null && upper !== null && !(upper > lower)) return null;
        return [lower, upper];
      };
      const x = pick(settings.windowXMin, settings.windowXMax);
      const y = pick(settings.windowYMin, settings.windowYMax);
      const z = pick(settings.windowZMin, settings.windowZMax);
      return { x, y, z };
    },

    /**
     * Aplica a janela do usuário ao layout do Plotly. Recebe o layout JÁ
     * construído pela plot function (com `xaxis`/`yaxis`/`scene.xaxis` etc.)
     * e adiciona `range` quando o usuário digitou um par válido. Deixa o
     * layout intacto onde vazio (= Plotly decide).
     */
    applyWindowToLayout(layout) {
      const { x, y, z } = this.resolveWindowRanges();
      if (!x && !y && !z) return layout;
      const next = { ...layout };
      if (next.xaxis) {
        next.xaxis = x ? { ...next.xaxis, range: x } : next.xaxis;
      }
      if (next.yaxis) {
        next.yaxis = y ? { ...next.yaxis, range: y } : next.yaxis;
      }
      if (next.scene) {
        next.scene = {
          ...next.scene,
          xaxis: x ? { ...(next.scene.xaxis || {}), range: x } : next.scene.xaxis,
          yaxis: y ? { ...(next.scene.yaxis || {}), range: y } : next.scene.yaxis,
          zaxis: z ? { ...(next.scene.zaxis || {}), range: z } : next.scene.zaxis,
        };
      }
      return next;
    },

    buildSurfaceGrid(expr, vars, domains = {}, limitZ = 15, sampleCount = 50, polarDomain = null) {
      const math = requireMath();
      const amostras = limitarAmostras(sampleCount, 50);
      const [var1, var2] = vars || ['x', 'y'];
      const effectiveDomains = this.resolveSettingsDomain(domains, var1, var2);
      if (polarDomain) {
        return this.buildPolarSurfaceGrid(expr, vars, effectiveDomains, limitZ, polarDomain, amostras);
      }
      const axisX = [];
      const axisY = [];
      const zValues = [];
      const xRange = this.resolveExplicitRange(effectiveDomains[var1], -5, 5, amostras);
      const yRange = this.resolveExplicitRange(effectiveDomains[var2], -5, 5, amostras);
      const stepX = (xRange.max - xRange.min) / (amostras - 1);
      const stepY = (yRange.max - yRange.min) / (amostras - 1);

      for (let xIndex = 0; xIndex < amostras; xIndex += 1) axisX.push(xRange.min + xIndex * stepX);
      for (let yIndex = 0; yIndex < amostras; yIndex += 1) axisY.push(yRange.min + yIndex * stepY);

      let validCount = 0;
      for (let row = 0; row < amostras; row += 1) {
        const currentRow = [];
        for (let col = 0; col < amostras; col += 1) {
          try {
            const evaluated = math.evaluate(expr, { [var1]: axisX[col], [var2]: axisY[row] });
            const numeric = this.toFiniteNumber(evaluated);
            if (numeric !== null && Math.abs(numeric) <= limitZ * 2) {
              currentRow.push(numeric);
              validCount += 1;
            } else {
              currentRow.push(null);
            }
          } catch {
            currentRow.push(null);
          }
        }
        zValues.push(currentRow);
      }

      return { axisX, axisY, zValues, var1, var2, xRange, yRange, validCount };
    },

    /**
     * Mesma grade, mas alinhada ao domínio elíptico (disco ou anel).
     *
     * Devolve `xGrid`/`yGrid` 2D (Plotly aceita x/y 2D com z 2D). O recorte
     * externo usa a MESMA caixa de amostragem do caminho quadrado — o domínio do
     * hiperboloide de uma folha é ilimitado, então a extensão tem de vir de
     * algum lugar, e o lugar natural é a caixa que já se via antes.
     */
    buildPolarSurfaceGrid(expr, vars, domains = {}, limitZ, polarDomain, sampleCount = 50) {
      const math = requireMath();
      const amostras = limitarAmostras(sampleCount, 50);
      const [var1, var2] = vars || ['x', 'y'];
      const innerRatio = Number(polarDomain?.innerRatio) || 0;
      const boxX = this.resolveExplicitRange(domains?.[var1], -5, 5, amostras);
      const boxY = this.resolveExplicitRange(domains?.[var2], -5, 5, amostras);
      const box = { xMin: boxX.min, xMax: boxX.max, yMin: boxY.min, yMax: boxY.max };
      const { xGrid, yGrid } = buildAnnularGrid(
        {
          ...polarDomain,
          innerRatio,
          outerRatio: innerRatio > 0 ? (theta) => resolveBoxClipRatio(theta, polarDomain, box) : 1,
        },
        { cluster: innerRatio > 0 ? 'inner' : 'outer' }
      );

      let validCount = 0;
      const zValues = xGrid.map((rowX, rowIndex) =>
        rowX.map((xValue, colIndex) => {
          try {
            const evaluated = math.evaluate(expr, { [var1]: xValue, [var2]: yGrid[rowIndex][colIndex] });
            const numeric = this.toFiniteNumber(evaluated);
            if (numeric !== null && Math.abs(numeric) <= limitZ * 2) {
              validCount += 1;
              return numeric;
            }
          } catch {
            /* valor fora do domínio real: null */
          }
          return null;
        })
      );

      const flatX = xGrid.flat().filter((value) => Number.isFinite(value));
      const flatY = yGrid.flat().filter((value) => Number.isFinite(value));
      const axisMinX = Math.min(...flatX);
      const axisMaxX = Math.max(...flatX);
      const axisMinY = Math.min(...flatY);
      const axisMaxY = Math.max(...flatY);

      // Disco: enquadra o domínio (evita a caixa quadrada com cantos vazios).
      // Anel: mantém a caixa de amostragem, a mesma extensão que se via antes.
      const xRange = innerRatio > 0
        ? { min: boxX.min, max: boxX.max, axisMin: boxX.axisMin, axisMax: boxX.axisMax }
        : { min: axisMinX, max: axisMaxX, axisMin: axisMinX, axisMax: axisMaxX };
      const yRange = innerRatio > 0
        ? { min: boxY.min, max: boxY.max, axisMin: boxY.axisMin, axisMax: boxY.axisMax }
        : { min: axisMinY, max: axisMaxY, axisMin: axisMinY, axisMax: axisMaxY };

      return {
        axisX: null,
        axisY: null,
        xGrid,
        yGrid,
        zValues,
        var1,
        var2,
        xRange,
        yRange,
        validCount,
      };
    },

    line2D(candidate) {
      const math = requireMath();
      const theme = this.getPlotTheme();
      const indep = candidate.indepVar || 'x';
      const exprs = Array.isArray(candidate.exprs) ? candidate.exprs : [candidate.expr];
      
      const { values: xValues, range } = this.buildLinearSamples(candidate.domain, -10, 10, 401);
      const traces = [];
      const colors = theme.colorway || [theme.primary];

      // Collect single-uppercase-letter symbols (A, B, C, …) that mathjs would
      // misinterpret as physical units.  Supply default value 1 so the expression
      // evaluates to a real number.
      const constScope = { [indep]: 0 };
      for (const expr of exprs) {
        try {
          const node = math.parse(expr);
          node.filter((item) => item.isSymbolNode && /^[A-Z]$/.test(item.name)).forEach((item) => {
            if (!(item.name in constScope)) constScope[item.name] = 1;
          });
        } catch { /* ignore */ }
      }

      exprs.forEach((expr, idx) => {
        const rawY = [];
        for (const value of xValues) {
          try {
            const scope = { ...constScope, [indep]: value };
            const result = math.evaluate(expr, scope);
            rawY.push(Number.isFinite(result) ? result : null);
          } catch {
            rawY.push(null);
          }
        }

        const clippedY = [];
        const limitY = 20;
        for (let index = 0; index < rawY.length; index += 1) {
          const current = rawY[index];
          if (current === null || Math.abs(current) > limitY * 10) {
            clippedY.push(null);
            continue;
          }
          if (index > 0 && rawY[index - 1] !== null) {
            const delta = Math.abs(current - rawY[index - 1]);
            if (delta > limitY * 1.5) {
              clippedY.push(null);
              continue;
            }
          }
          clippedY.push(current);
        }

        const color = colors[idx % colors.length];
        traces.push({
          x: xValues,
          y: clippedY,
          type: 'scatter',
          mode: 'lines',
          name: `y = ${expr}`,
          line: { color, width: 3 }
        });
      });

      const allYValues = traces.flatMap((t) => t.y);
      const yRange = this.fitYRange(allYValues) || [-20, 20];

      return this.plot(traces, this.applyWindowToLayout({
        xaxis: { title: indep, range: [range.axisMin, range.axisMax] },
        yaxis: { title: exprs.length === 1 ? `f(${indep})` : 'y', range: yRange },
        margin: { t: 20 }
      }));
    },

    surface3D(candidate) {
      const theme = this.getPlotTheme();
      const enforce1to1 = this.settings.enforce1to1 !== false;
      const limitZ = 15;
      const { axisX, axisY, xGrid, yGrid, zValues, var1, var2, xRange, yRange, validCount } = this.buildSurfaceGrid(candidate.expr, candidate.vars, candidate.domains, limitZ, 50, candidate.polarDomain);
      if (validCount === 0) {
        throw new Error('A equação não possui valores reais no domínio analisado (valores complexos ou indefinidos).');
      }
      return this.plot([{
        z: zValues,
        x: xGrid || axisX,
        y: yGrid || axisY,
        type: 'surface',
        colorscale: theme.heatScale,
        showscale: theme.showColorbar,
        contours: {
          x: { show: theme.showSurfaceGrid, color: theme.contourColor, width: 1.2 },
          y: { show: theme.showSurfaceGrid, color: theme.contourColor, width: 1.2 }
        },
        lighting: {
          ambient: 0.7,
          diffuse: 0.8,
          specular: 0.1,
          roughness: 0.9
        }
      }], this.applyWindowToLayout({
        scene: {
          ...resolveSceneAspect(enforce1to1, { panelAspect: resolvePanelAspect(this.container) }),
          // Range de Z pelos DADOS: fixar em ±15 fazia a superfície (±5) virar
          // uma bolha achatada dentro de uma caixa quase vazia.
          zaxis: { range: resolveZRange([zValues]) },
          xaxis: { title: var1, range: [xRange.axisMin, xRange.axisMax] },
          yaxis: { title: var2, range: [yRange.axisMin, yRange.axisMax] }
        }
      }));
    },

    surface3DPlusMinus(candidate) {
      const theme = this.getPlotTheme();
      const enforce1to1 = this.settings.enforce1to1 !== false;
      const limitZ = 15;
      const positive = this.buildSurfaceGrid(candidate.exprPositive, candidate.vars, candidate.domains, limitZ, 50, candidate.polarDomain);
      const negative = this.buildSurfaceGrid(candidate.exprNegative, candidate.vars, candidate.domains, limitZ, 50, candidate.polarDomain);

      if (positive.validCount === 0 && negative.validCount === 0) {
        throw new Error('A equação não possui valores reais no domínio analisado (valores complexos ou indefinidos).');
      }

      // Ligado: `'data'` (1:1:1). Desligado: caixa no formato do painel (estica).
      const sceneAspect = resolveSceneAspect(enforce1to1, { panelAspect: resolvePanelAspect(this.container) });
      const zRange = resolveZRange([positive.zValues, negative.zValues]);

      const traces = [];
      if (positive.validCount > 0) {
        traces.push({
          z: positive.zValues,
          x: positive.xGrid || positive.axisX,
          y: positive.yGrid || positive.axisY,
          type: 'surface',
          colorscale: theme.heatScale,
          name: '+',
          showscale: theme.showColorbar,
          opacity: 0.92,
          contours: {
            x: { show: theme.showSurfaceGrid, color: theme.contourColor, width: 1.2 },
            y: { show: theme.showSurfaceGrid, color: theme.contourColor, width: 1.2 }
          },
          lighting: {
            ambient: 0.7,
            diffuse: 0.8,
            specular: 0.1,
            roughness: 0.9
          }
        });
      }

      if (negative.validCount > 0) {
        traces.push({
          z: negative.zValues,
          x: negative.xGrid || negative.axisX,
          y: negative.yGrid || negative.axisY,
          type: 'surface',
          colorscale: theme.heatScale,
          name: '-',
          showscale: false,
          opacity: 0.72,
          contours: {
            x: { show: theme.showSurfaceGrid, color: theme.contourColor, width: 1.2 },
            y: { show: theme.showSurfaceGrid, color: theme.contourColor, width: 1.2 }
          },
          lighting: {
            ambient: 0.7,
            diffuse: 0.8,
            specular: 0.1,
            roughness: 0.9
          }
        });
      }

      const activeGrid = positive.validCount > 0 ? positive : negative;

      return this.plot(traces, this.applyWindowToLayout({
        scene: {
          ...sceneAspect,
          zaxis: { range: zRange },
          xaxis: { title: activeGrid.var1, range: [activeGrid.xRange.axisMin, activeGrid.xRange.axisMax] },
          yaxis: { title: activeGrid.var2, range: [activeGrid.yRange.axisMin, activeGrid.yRange.axisMax] }
        }
      }));
    },

    contourMap(candidate) {
      const theme = this.getPlotTheme();
      const limitZ = 15;
      const { axisX, axisY, zValues, var1, var2, xRange, yRange, validCount } = this.buildSurfaceGrid(candidate.expr, candidate.vars, candidate.domains, limitZ);
      if (validCount === 0) {
        throw new Error('A equação não possui valores reais no domínio analisado (valores complexos ou indefinidos).');
      }
      return this.plot([{
        z: zValues,
        x: axisX,
        y: axisY,
        type: 'contour',
        colorscale: theme.heatScale,
        showscale: theme.showColorbar,
        contours: {
          coloring: 'heatmap',
          showlabels: true,
          labelfont: {
            size: 11,
            color: theme.text,
          },
        },
        line: {
          color: theme.contourColor,
          width: 1.5,
          smoothing: 0.85,
        },
        colorbar: {
          title: { text: 'z' },
          thickness: 15,
          tickfont: { size: 11 },
        },
        ncontours: 20,
      }], this.applyWindowToLayout({
        xaxis: {
          title: var1,
          range: [xRange.axisMin, xRange.axisMax],
          scaleanchor: 'y',
          constrain: 'domain',
        },
        yaxis: {
          title: var2,
          range: [yRange.axisMin, yRange.axisMax],
        },
        margin: { t: 20 },
      }));
    },

    polar(candidate) {
      const math = requireMath();
      const theme = this.getPlotTheme();
      const indep = candidate.indepVar || 'theta';
      const rValues = [];
      const thetaValues = [];
      const { values: samples } = this.buildLinearSamples(candidate.domain, 0, 4 * Math.PI, 420);
      for (const theta of samples) {
        try {
          const radius = math.evaluate(candidate.expr, { [indep]: theta });
          if (Number.isFinite(radius) && Math.abs(radius) < 200) {
            thetaValues.push(theta * 180 / Math.PI);
            rValues.push(radius);
          } else {
            thetaValues.push(null);
            rValues.push(null);
          }
        } catch {}
      }
      // Janela polar: windowX → radial (r), windowY → angular (θ em graus).
      // Plotly delimita o radial via `polar.radialaxis.range` (r direto) e o
      // angular via `polar.sector = [início, fim]` em GRAUS. `angularaxis.range`
      // é aceito no `userLayout` e DESCARTADO no `_fullLayout` (medido em
      // W6.8-polar — o Plotly descarta em silêncio, por isso o overlay
      // mostrava o range errado).
      const window = this.resolveWindowRanges();
      const polarLayout = {};
      if (window.y) polarLayout.sector = [window.y[0] * 180 / Math.PI, window.y[1] * 180 / Math.PI];
      if (window.x) polarLayout.radialaxis = { range: window.x };
      const layout = Object.keys(polarLayout).length ? { polar: polarLayout } : {};
      return this.plot([{ type: 'scatterpolar', r: rValues, theta: thetaValues, mode: 'lines', line: { color: theme.danger, width: 2 } }], layout);
    },

    parametric2D(candidate) {
      const math = requireMath();
      const theme = this.getPlotTheme();
      const indep = candidate.indepVar || 't';
      const xValues = [];
      const yValues = [];
      const { values: samples } = this.buildLinearSamples(candidate.domain, -20, 20, 801);
      for (const value of samples) {
        try {
          const px = math.evaluate(candidate.exprX, { [indep]: value });
          const py = math.evaluate(candidate.exprY, { [indep]: value });
          if (!Number.isFinite(px) || !Number.isFinite(py)) {
            xValues.push(null);
            yValues.push(null);
          } else {
            xValues.push(px);
            yValues.push(py);
          }
        } catch {}
      }
      // W6.8-B: a janela digitada (`windowX*`/`windowY*`) enquadra o PLANO (x,y)
      // exibido. Para o helper `applyWindowToLayout` aplicar `windowY`, é preciso
      // que o layout tenha um `yaxis` declarado — sem ele, o Plotly cria o eixo
      // automaticamente e a janela de Y digitada pelo usuário é silenciosamente
      // descartada. O `scaleanchor: 'y'` exige esse eixo declarado.
      return this.plot([{ x: xValues, y: yValues, type: 'scatter', mode: 'lines', line: { color: theme.primary, width: 2 } }], this.applyWindowToLayout({
        xaxis: { scaleanchor: 'y', scaleratio: 1 },
        yaxis: {}
      }));
    },

    parametric3D(candidate) {
      const math = requireMath();
      const theme = this.getPlotTheme();
      const indep = candidate.indepVar || 't';
      const xValues = [];
      const yValues = [];
      const zValues = [];
      // DOMAIN (W6.8): `domainXMin/Max` substituem o `candidate.domain` de t.
      // Aqui só existe UMA variável independente, então o mapeamento é direto:
      // `domainXMin` → `candidate.domain.lower`, `domainXMax` → `.upper`.
      const effectiveDomain = this.applySingleDomain(candidate.domain);
      const { values: samples } = this.buildLinearSamples(effectiveDomain, -20, 20, 801);
      for (const value of samples) {
        try {
          const px = math.evaluate(candidate.exprX, { [indep]: value });
          const py = math.evaluate(candidate.exprY, { [indep]: value });
          const pz = math.evaluate(candidate.exprZ, { [indep]: value });
          if (!Number.isFinite(px) || !Number.isFinite(py) || !Number.isFinite(pz)) {
            xValues.push(null);
            yValues.push(null);
            zValues.push(null);
          } else {
            xValues.push(px);
            yValues.push(py);
            zValues.push(pz);
          }
        } catch {}
      }
      const validPoints = xValues.filter((v) => v !== null).length;
      if (validPoints === 0) {
        throw new Error('A curva paramétrica não possui valores reais no intervalo analisado.');
      }
      return this.plot([{ type: 'scatter3d', mode: 'lines', x: xValues, y: yValues, z: zValues, line: { width: 5, color: zValues, colorscale: theme.sequentialScale } }], {
        scene: {
          ...resolveSceneAspect(this.settings.enforce1to1 !== false, { panelAspect: resolvePanelAspect(this.container) })
        }
      });
    },

    parametricSurface3D(candidate) {
      const math = requireMath();
      const theme = this.getPlotTheme();
      const varU = candidate.vars[0];
      const varV = candidate.vars[1];
      // DOMAIN (W6.8): `domainXMin/Max` para u, `domainYMin/Max` para v.
      // O motor já chama `resolveSettingsDomain` para superfícies, mas aqui o
      // domínio vem como `[lower, upper]` cru, não como `{lower, upper}`. Faz
      // o override direto: aplica cada par digitado sobre o domínio original.
      const settings = this.settings || {};
      const overridePair = (rawMin, rawMax, fallback) => {
        return resolveDomainPair(this.toDomainBound.bind(this), rawMin, rawMax, fallback, fallback);
      };
      const domainU = overridePair(settings.domainXMin, settings.domainXMax,
        candidate.domains?.[varU] || [0, 2 * Math.PI]);
      const domainV = overridePair(settings.domainYMin, settings.domainYMax,
        candidate.domains?.[varV] || [0, 2 * Math.PI]);

      const stepsU = 40;
      const stepsV = 40;
      const uVals = [];
      const vVals = [];
      for (let i = 0; i <= stepsU; i++) {
        uVals.push(domainU[0] + (i / stepsU) * (domainU[1] - domainU[0]));
      }
      for (let j = 0; j <= stepsV; j++) {
        vVals.push(domainV[0] + (j / stepsV) * (domainV[1] - domainV[0]));
      }

      const xGrid = [];
      const yGrid = [];
      const zGrid = [];

      let validCount = 0;
      for (let i = 0; i <= stepsU; i++) {
        const u = uVals[i];
        const rowX = [];
        const rowY = [];
        const rowZ = [];
        for (let j = 0; j <= stepsV; j++) {
          const v = vVals[j];
          try {
            const scope = { [varU]: u, [varV]: v };
            const px = math.evaluate(candidate.exprX, scope);
            const py = math.evaluate(candidate.exprY, scope);
            const pz = math.evaluate(candidate.exprZ, scope);
            if (Number.isFinite(px) && Number.isFinite(py) && Number.isFinite(pz)) {
              rowX.push(px);
              rowY.push(py);
              rowZ.push(pz);
              validCount++;
            } else {
              rowX.push(null);
              rowY.push(null);
              rowZ.push(null);
            }
          } catch {
            rowX.push(null);
            rowY.push(null);
            rowZ.push(null);
          }
        }
        xGrid.push(rowX);
        yGrid.push(rowY);
        zGrid.push(rowZ);
      }

      if (validCount === 0) {
        throw new Error('A superfície paramétrica não possui valores reais no domínio analisado.');
      }

      const trace = {
        type: 'surface',
        x: xGrid,
        y: yGrid,
        z: zGrid,
        colorscale: theme.heatScale,
        showscale: theme.showColorbar,
        opacity: 0.88,
        contours: {
          x: { show: theme.showSurfaceGrid, color: theme.contourColor, width: 1 },
          y: { show: theme.showSurfaceGrid, color: theme.contourColor, width: 1 }
        }
      };

      return this.plot([trace], {
        scene: {
          ...resolveSceneAspect(this.settings.enforce1to1 !== false, { panelAspect: resolvePanelAspect(this.container) }),
          zaxis: { title: 'z', range: resolveZRange([zGrid]) },
          xaxis: { title: 'x' },
          yaxis: { title: 'y' }
        }
      });
    },
    linearConstraint(candidate) {
      const math = requireMath();
      const theme = this.getPlotTheme();
      const varX = candidate.vars[0];
      const varY = candidate.vars[1];
      const xMin = -5;
      const xMax = 35;
      const steps = 80;
      const xVals = [];
      const yBoundary = [];

      for (let i = 0; i <= steps; i++) {
        const x = xMin + (i / steps) * (xMax - xMin);
        xVals.push(x);
        try {
          const y = math.evaluate(candidate.boundaryExpr, { [varX]: x });
          yBoundary.push(Number.isFinite(y) ? y : null);
        } catch {
          yBoundary.push(null);
        }
      }

      const boundaryTrace = {
        type: 'scatter',
        mode: 'lines',
        x: xVals,
        y: yBoundary,
        name: `${candidate.coeffA}${varX} + ${candidate.coeffB}${varY} = ${candidate.rhs}`,
        line: { color: theme.accent, width: 3 }
      };

      const fillTrace = {
        type: 'scatter',
        mode: 'none',
        x: xVals,
        y: yBoundary,
        fill: candidate.op && candidate.op.includes('<') ? 'tozeroy' : 'tonexty',
        fillcolor: 'rgba(99, 102, 241, 0.25)',
        name: 'Região Factível',
        showlegend: false
      };

      return this.plot([boundaryTrace, fillTrace], this.applyWindowToLayout({
        xaxis: { title: varX, range: [xMin, xMax] },
        yaxis: { title: varY, range: [-5, 35] }
      }));
    },

    ode2ndOrder(candidate) {
      const theme = this.getPlotTheme();
      const sol = solveOde2ndOrderTsit5({
        expr: candidate.expr,
        indepVar: candidate.indepVar || 'x',
        depVar: candidate.depVar || 'y',
        ic: candidate.ic,
        domain: candidate.domain
      });

      const icLabel = sol.isDefaultIc
        ? ` (Padrão: ${sol.depVar}(${sol.ic.t0})=${sol.ic.y0}, ${sol.depVar}'(${sol.ic.t0})=${sol.ic.dy0})`
        : ` (${sol.depVar}(${sol.ic.t0})=${sol.ic.y0}, ${sol.depVar}'(${sol.ic.t0})=${sol.ic.dy0})`;

      const trace = {
        type: 'scatter',
        mode: 'lines',
        x: sol.x,
        y: sol.y,
        name: `${sol.depVar}(${sol.indepVar})${icLabel}`,
        line: { color: theme.accent, width: 2.8 }
      };

      const traces = [trace];

      if (sol.ic && Number.isFinite(sol.ic.t0) && Number.isFinite(sol.ic.y0)) {
        traces.push({
          type: 'scatter',
          mode: 'markers',
          x: [sol.ic.t0],
          y: [sol.ic.y0],
          name: `Ponto Inicial (${sol.ic.t0}, ${sol.ic.y0})`,
          marker: { color: theme.accentSecondary || '#ec4899', size: 9 }
        });
      }

      return this.plot(traces, this.applyWindowToLayout({
        xaxis: { title: sol.indepVar },
        yaxis: { title: sol.depVar }
      }));
    },

    ode1stOrder(candidate) {
      const theme = this.getPlotTheme();
      const sol = solveOde1stOrderTsit5({
        expr: candidate.expr,
        indepVar: candidate.indepVar || 'x',
        depVar: candidate.depVar || 'y',
        ic: candidate.ic,
        domain: candidate.domain
      });

      const icLabel = sol.isDefaultIc
        ? ` (Padrão: ${sol.depVar}(${sol.ic.t0})=${sol.ic.y0})`
        : ` (${sol.depVar}(${sol.ic.t0})=${sol.ic.y0})`;

      const trace = {
        type: 'scatter',
        mode: 'lines',
        x: sol.x,
        y: sol.y,
        name: `${sol.depVar}(${sol.indepVar})${icLabel}`,
        line: { color: theme.accent, width: 2.8 }
      };

      const traces = [trace];

      if (sol.ic && Number.isFinite(sol.ic.t0) && Number.isFinite(sol.ic.y0)) {
        traces.push({
          type: 'scatter',
          mode: 'markers',
          x: [sol.ic.t0],
          y: [sol.ic.y0],
          name: `Ponto Inicial (${sol.ic.t0}, ${sol.ic.y0})`,
          marker: { color: theme.accentSecondary || '#ec4899', size: 9 }
        });
      }

      return this.plot(traces, this.applyWindowToLayout({
        xaxis: { title: sol.indepVar },
        yaxis: { title: sol.depVar }
      }));
    }
  });
}
