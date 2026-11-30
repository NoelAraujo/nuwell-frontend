import { requireMath } from '../runtime.js';
import { resolveDomainPair } from './domain-range.js';
import { passoGrade } from '../../seguranca/limites.js';

/**
 * Resolve o domínio (caixa de amostragem do campo) do `vector_field_2d` /
 * `vector_field_3d` a partir do que o usuário digitou no menu.
 *
 * O motor sem override usa a heurística `domain = min(4, max(1.5, 6/medianMag))`
 * que olha a magnitude mediana do campo num grid amostrado. Aqui o override
 * do schema (`domainXMin/Max`, `domainYMin/Max`, `domainZMin/Max`) vence quando
 * o usuário digitou um par válido — é o que o cartão chama de "domínio de
 * amostragem". Vazio = automático (volta à heurística).
 *
 * Devolve um par `{x: [min, max], y: [...], z: [...]}` por eixo. Um limite
 * ausente preserva o default da família; `vector_field_2d` só lê `x`/`y` e
 * `vector_field_3d` lê os três.
 */
function resolveVectorFieldBounds(engine) {
  const settings = engine.settings || {};
  const pick = (rawMin, rawMax, fallback) => {
    return resolveDomainPair(engine.toDomainBound.bind(engine), rawMin, rawMax, null, fallback);
  };
  return {
    x: pick(settings.domainXMin, settings.domainXMax, [-4, 4]),
    y: pick(settings.domainYMin, settings.domainYMax, [-4, 4]),
    z: pick(settings.domainZMin, settings.domainZMax, [-2, 2]),
  };
}

export function attachVectorPlots(AdvancedPlotEngine) {
  Object.assign(AdvancedPlotEngine.prototype, {
    vectorField2D(candidate) {
      const math = requireMath();
      const theme = this.getPlotTheme();
      const [var1, var2] = candidate.vars || ['x', 'y'];
      const exprU = math.parse(candidate.exprs[0]).compile();
      const exprV = math.parse(candidate.exprs[1]).compile();

      function velocity(x, y) {
        try {
          const u = exprU.evaluate({ [var1]: x, [var2]: y });
          const v = exprV.evaluate({ [var1]: x, [var2]: y });
          return [Number.isFinite(u) ? u : 0, Number.isFinite(v) ? v : 0];
        } catch {
          return [0, 0];
        }
      }

      // DOMAIN (W6.8): se o usuário digitou domainX/Y, a caixa de amostragem
      // é a digitada; senão, a heurística `min(4, max(1.5, 6/medianMag))`.
      const override = resolveVectorFieldBounds(this);
      const hasDomainOverride = [
        this.settings?.domainXMin, this.settings?.domainXMax,
        this.settings?.domainYMin, this.settings?.domainYMax
      ].some((value) => this.toDomainBound(value) !== null);
      const xLo = override.x[0];
      const xHi = override.x[1];
      const yLo = override.y[0];
      const yHi = override.y[1];
      const xCenter = (xLo + xHi) / 2;
      const yCenter = (yLo + yHi) / 2;
      const xHalf = (xHi - xLo) / 2;
      const yHalf = (yHi - yLo) / 2;
      const sampleMags = [];
      const probeX = [xLo, xHi];
      const probeY = [yLo, yHi];
      const passoProbeX = passoGrade(probeX[0], probeX[1], 0.5, 400);
      const passoProbeY = passoGrade(probeY[0], probeY[1], 0.5, 400);
      for (let x = probeX[0]; x <= probeX[1]; x += passoProbeX) {
        for (let y = probeY[0]; y <= probeY[1]; y += passoProbeY) {
          const [u, v] = velocity(x, y);
          const mag = Math.sqrt(u * u + v * v);
          if (Number.isFinite(mag) && mag > 0) sampleMags.push(mag);
        }
      }
      sampleMags.sort((a, b) => a - b);
      const medianMag = sampleMags[Math.floor(sampleMags.length * 0.5)] || 1;
      // Quando há override, `domain` é o TAMANHO do lado do quadrado; senão
      // é a heurística de magnitude mediana. Para override simétrico, usamos
      // a média das metades do x ou do y (a heurística assume simetria).
      let domain;
      if (hasDomainOverride) {
        domain = Math.max(xHalf, yHalf);
      } else {
        domain = Math.min(4, Math.max(1.5, 6 / medianMag));
      }

      function streamline(x0, y0, sign, maxArcLen = domain * 8) {
        const xs = [x0];
        const ys = [y0];
        let px = x0;
        let py = y0;
        let arc = 0;
        // Perto de uma singularidade (F → ∞ num ponto), o passo adaptativo
        // abaixo evita NaN, mas não evita a linha ficar reamassando a MESMA
        // região por centenas de pontos (é isso que suja o desenho, não um
        // erro numérico). Uma grade grosseira detecta quando isso acontece:
        // se a linha já visitou a mesma célula muitas vezes, ela está presa
        // circulando um ponto e não tem mais nada de novo a mostrar.
        const cellSize = domain * 0.03;
        const visitedCells = new Set();
        let revisits = 0;
        const REVISIT_LIMIT = 25;
        for (let stepIndex = 0; stepIndex < 3000; stepIndex += 1) {
          const [u1, v1] = velocity(px, py);
          const speed = Math.sqrt(u1 * u1 + v1 * v1);
          if (speed < 1e-6) break;
          const step = sign * Math.min(domain / 40, Math.max(domain / 4000, 0.12 / speed));
          const [u2, v2] = velocity(px + step * u1 / 2, py + step * v1 / 2);
          const [u3, v3] = velocity(px + step * u2 / 2, py + step * v2 / 2);
          const [u4, v4] = velocity(px + step * u3, py + step * v3);
          const nx = px + step * (u1 + 2 * u2 + 2 * u3 + u4) / 6;
          const ny = py + step * (v1 + 2 * v2 + 2 * v3 + v4) / 6;
          if (!Number.isFinite(nx) || !Number.isFinite(ny)) break;
          const ds = Math.sqrt((nx - px) ** 2 + (ny - py) ** 2);
          arc += ds;
          xs.push(nx);
          ys.push(ny);
          px = nx;
          py = ny;
          if (Math.abs(px - xCenter) > xHalf * 1.05 || Math.abs(py - yCenter) > yHalf * 1.05 || arc > maxArcLen) break;
          if (stepIndex > 50) {
            const dist0 = Math.sqrt((px - x0) ** 2 + (py - y0) ** 2);
            if (dist0 < domain * 0.02 && arc > domain * 0.5) break;
          }
          const cellKey = `${Math.round(px / cellSize)},${Math.round(py / cellSize)}`;
          if (visitedCells.has(cellKey)) {
            revisits += 1;
            if (revisits > REVISIT_LIMIT) break;
          } else {
            visitedCells.add(cellKey);
          }
        }
        return { xs, ys };
      }

      const seeds = [];
      const seedStep = domain * 0.38;
      for (let x = xLo + seedStep * 0.3; x <= xHi; x += seedStep) {
        for (let y = yLo + seedStep * 0.3; y <= yHi; y += seedStep) {
          seeds.push([x, y]);
        }
      }
      for (const radius of [domain * 0.15, domain * 0.35, domain * 0.6, domain * 0.85]) {
        for (let angle = 0; angle < Math.PI * 2; angle += Math.PI / 6) {
          seeds.push([xCenter + radius * Math.cos(angle), yCenter + radius * Math.sin(angle)]);
        }
      }

      // Semear EM CIMA de uma singularidade só garante que a linha nasça já
      // espiralando ali — o limite de revisita acima contém o estrago, mas é
      // melhor nem começar: pula sementes onde o campo já está uma ordem de
      // grandeza acima do resto do domínio (proxy simples de "perto demais").
      const seedMagnitudeCap = medianMag * 12;
      const validSeeds = seeds.filter(([sx, sy]) => {
        const [u, v] = velocity(sx, sy);
        return Math.sqrt(u * u + v * v) <= seedMagnitudeCap;
      });

      const xLines = [];
      const yLines = [];
      const annotations = [];
      for (const [sx, sy] of validSeeds) {
        const forward = streamline(sx, sy, 1);
        const backward = streamline(sx, sy, -1);
        backward.xs.reverse();
        backward.ys.reverse();
        if (backward.xs.length > 1) {
          backward.xs.pop();
          backward.ys.pop();
        }
        const fullX = backward.xs.concat(forward.xs);
        const fullY = backward.ys.concat(forward.ys);
        if (fullX.length < 5) continue;
        xLines.push(...fullX, null);
        yLines.push(...fullY, null);

        if (forward.xs.length > 6) {
          const idx = Math.min(Math.floor(forward.xs.length * 0.45), forward.xs.length - 3);
          const idx2 = idx + 2;
          const dx = forward.xs[idx2] - forward.xs[idx];
          const dy = forward.ys[idx2] - forward.ys[idx];
          const len = Math.sqrt(dx * dx + dy * dy);
          if (len > 1e-5) {
            annotations.push({
              x: forward.xs[idx2], y: forward.ys[idx2],
              ax: forward.xs[idx2] - dx / len * 0.18, ay: forward.ys[idx2] - dy / len * 0.18,
              xref: 'x', yref: 'y', axref: 'x', ayref: 'y',
              showarrow: true, arrowhead: 2, arrowsize: 1, arrowwidth: 1.5,
              arrowcolor: theme.arrow
            });
          }
        }
      }

      const pad = domain * 0.08;
      return this.plot([{ x: xLines, y: yLines, type: 'scatter', mode: 'lines', line: { color: theme.lineSoft, width: 1.3 }, hoverinfo: 'skip', showlegend: false }], this.applyWindowToLayout({
        title: `Campo Vetorial 2D — Streamlines<br>F(${var1}, ${var2})`,
        xaxis: { range: [xLo - pad, xHi + pad], title: var1, showgrid: true, zeroline: true },
        yaxis: {
          range: [yLo - pad, yHi + pad],
          title: var2,
          ...(this.settings.enforce1to1 !== false ? { scaleanchor: 'x' } : {}),
          showgrid: true,
          zeroline: true
        },
        annotations,
        showlegend: false,
        margin: { t: 70 }
      }));
    },

    vectorField3D(candidate) {
      const math = requireMath();
      const theme = this.getPlotTheme();
      const [var1, var2, var3] = candidate.vars || ['x', 'y', 'z'];
      const x = [];
      const y = [];
      const z = [];
      const u = [];
      const v = [];
      const w = [];
      // DOMAIN (W6.8): se o usuário digitou domainX/Y/Z, a grade de cones é
      // reamostrada nessa caixa; senão, mantemos o [-2, 2]³ padrão.
      const bounds = resolveVectorFieldBounds(this);
      const xLo = bounds.x[0];
      const xHi = bounds.x[1];
      const yLo = bounds.y[0];
      const yHi = bounds.y[1];
      const zLo = bounds.z[0];
      const zHi = bounds.z[1];
      const passoX = passoGrade(xLo, xHi, 1, 200);
      const passoY = passoGrade(yLo, yHi, 1, 200);
      const passoZ = passoGrade(zLo, zHi, 1, 200);
      for (let i = xLo; i <= xHi; i += passoX) {
        for (let j = yLo; j <= yHi; j += passoY) {
          for (let k = zLo; k <= zHi; k += passoZ) {
            try {
              const uu = math.evaluate(candidate.exprs[0], { [var1]: i, [var2]: j, [var3]: k });
              const vv = math.evaluate(candidate.exprs[1], { [var1]: i, [var2]: j, [var3]: k });
              const ww = math.evaluate(candidate.exprs[2], { [var1]: i, [var2]: j, [var3]: k });
              if (!Number.isFinite(uu) || !Number.isFinite(vv) || !Number.isFinite(ww)) continue;
              x.push(i); y.push(j); z.push(k); u.push(uu); v.push(vv); w.push(ww);
            } catch {}
          }
        }
      }
      return this.plot([{ type: 'cone', x, y, z, u, v, w, sizeref: 0.5, colorscale: theme.sequentialScale, showscale: true }], this.applyWindowToLayout({
        title: `Campo Vetorial 3D: F(${var1}, ${var2}, ${var3})`,
        scene: { xaxis: { title: var1 }, yaxis: { title: var2 }, zaxis: { title: var3 } },
        margin: { t: 60 }
      }));
    }
  });
}
