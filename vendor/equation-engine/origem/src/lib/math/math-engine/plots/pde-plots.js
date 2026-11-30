import { requireMath } from '../runtime.js';

/**
 * Override do domínio da PDE do calor (`pde_heat`).
 *
 * O motor tem dois parâmetros "duros": `length = 10` (espaço) e `Nt = 80`
 * (passos de tempo). O par (domainXMin, domainXMax) do schema entra como
 * override do `length` (com mesmo `Nx`); (domainYMin, domainYMax) reescala
 * a janela de tempo SEM mudar `Nt` (a malha do eixo t fica com o mesmo
 * número de pontos — só o `dt` muda porque o critério de estabilidade
 * `dt = 0.4 * (dx*dx) / maxAlpha` é em função do espaço).
 *
 * Devolve `{ xMin, xMax, tMin, tMax } | null` quando vazio.
 */
function resolvePdeHeatDomain(engine) {
  const settings = engine.settings || {};
  const xMin = engine.toDomainBound(settings.domainXMin);
  const xMax = engine.toDomainBound(settings.domainXMax);
  const tMin = engine.toDomainBound(settings.domainYMin);
  const tMax = engine.toDomainBound(settings.domainYMax);
  const hasX = xMin !== null && xMax !== null && xMax > xMin;
  const hasT = tMin !== null && tMax !== null && tMax > tMin;
  if (!hasX && !hasT) return null;
  return { xMin, xMax, tMin, tMax, hasX, hasT };
}

export function attachPdePlots(AdvancedPlotEngine) {
  Object.assign(AdvancedPlotEngine.prototype, {
    pdeHeat(candidate) {
      const math = requireMath();
      const theme = this.getPlotTheme();
      const isAlphaConstant = candidate.isAlphaConstant !== false;
      const alphaNum = candidate.alphaNum || candidate.alpha || 1;
      const alphaExpr = candidate.alphaExpr || candidate.alpha || '1';
      let compiledAlpha = null;

      // DOMAIN (W6.8): domainX substitui o `length` padrão (10); domainY
      // (que é t aqui) reescala a janela temporal sem mexer no Nt.
      const domainOverride = resolvePdeHeatDomain(this);

      const Nx = 60;
      const length = domainOverride?.hasX ? (domainOverride.xMax - domainOverride.xMin) : 10;
      const dx = length / (Nx - 1);
      const axisX = [];
      for (let index = 0; index < Nx; index += 1) axisX.push(index * dx);

      let maxAlpha = 0.001;
      if (!isAlphaConstant) {
        compiledAlpha = math.compile(alphaExpr);
        for (let i = 0; i < Nx; i += 1) {
          for (let tTest = 0; tTest <= 5; tTest += 0.5) {
            try {
              const value = Number(compiledAlpha.evaluate({ x: axisX[i], t: tTest }));
              if (value > maxAlpha) maxAlpha = value;
            } catch {}
          }
        }
      } else {
        if (alphaNum <= 0) throw new Error('O coeficiente de difusao constante deve ser positivo.');
        maxAlpha = alphaNum;
      }

      const dt = 0.4 * (dx * dx) / maxAlpha;
      const Nt = 80;
      const axisT = [];
      for (let step = 0; step < Nt; step += 1) axisT.push(step * dt);

      const zValues = [];
      let state = new Array(Nx).fill(0);
      for (let i = 0; i < Nx; i += 1) {
        state[i] = 10 * Math.exp(-Math.pow(axisX[i] - length / 2, 2));
      }
      zValues.push([...state]);

      for (let n = 1; n < Nt; n += 1) {
        const next = new Array(Nx).fill(0);
        const currentTime = n * dt;
        for (let i = 1; i < Nx - 1; i += 1) {
          let alpha = isAlphaConstant ? maxAlpha : Number(compiledAlpha.evaluate({ x: axisX[i], t: currentTime }));
          if (alpha < 0) alpha = 0;
          next[i] = state[i] + alpha * (dt / (dx * dx)) * (state[i + 1] - 2 * state[i] + state[i - 1]);
        }
        next[0] = 0;
        next[Nx - 1] = 0;
        state = [...next];
        zValues.push([...state]);
      }

      // Translada o eixo X pelo offset do override e reescala o eixo T para
      // cobrir a janela temporal digitada (sem mudar Nt).
      const xOffset = domainOverride?.xMin ?? 0;
      const axisXShifted = axisX.map((v) => v + xOffset);
      const tScale = domainOverride?.hasT
        ? ((domainOverride.tMax - domainOverride.tMin) / axisT[axisT.length - 1])
        : 1;
      const tOffset = domainOverride?.hasT ? domainOverride.tMin : 0;
      const axisTScaled = axisT.map((v) => tOffset + v * tScale);

      return this.plot([{
        x: axisXShifted,
        y: axisTScaled,
        z: zValues,
        type: 'surface',
        colorscale: theme.heatScale,
        contours: {
          x: { show: theme.showGrid, color: theme.contourColor, width: 1.2 },
          y: { show: theme.showGrid, color: theme.contourColor, width: 1.2 }
        },
        lighting: {
          ambient: 0.7,
          diffuse: 0.8,
          specular: 0.1,
          roughness: 0.9
        }
      }], {
        title: `EDP Difusao: ∂${candidate.depVar}/∂t = (${alphaExpr}) ∂²${candidate.depVar}/∂x²`,
        scene: {
          xaxis: { title: 'Espaco (x)' },
          yaxis: { title: 'Tempo (t)' },
          zaxis: { title: `Temperatura/Concentracao (${candidate.depVar})` }
        },
        margin: { t: 60 }
      });
    }
  });
}
