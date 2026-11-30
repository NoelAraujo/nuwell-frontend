/**
 * @module ode-field/streamlines
 * @description Linhas de corrente de espaçamento uniforme (Jobard-Lefer):
 * a alternativa estática às partículas animadas, com densidade constante em
 * vez de aglomerar onde o campo é lento.
 *
 * Portado de `mockup/ode_vector_field/streamlines.js` sem mudança de
 * comportamento — só o empacotamento saiu de IIFE-sobre-window para ESM.
 */


export class SampleGrid {
    constructor(width, height, cellSize) {
        this.cellSize = cellSize;
        this.cols = Math.max(1, Math.ceil(width / cellSize));
        this.rows = Math.max(1, Math.ceil(height / cellSize));
        this.cells = new Array(this.cols * this.rows);
    }

    _index(px, py) {
        const cx = Math.min(this.cols - 1, Math.max(0, Math.floor(px / this.cellSize)));
        const cy = Math.min(this.rows - 1, Math.max(0, Math.floor(py / this.cellSize)));
        return cy * this.cols + cx;
    }

    add(px, py) {
        const i = this._index(px, py);
        (this.cells[i] || (this.cells[i] = [])).push(px, py);
    }

    /**
     * True when no stored sample lies within `dist` of (px, py).
     * Only the 3x3 block of cells around the point can contain a sample
     * closer than one cell size, and cellSize >= dist by construction.
     */
    isFarEnough(px, py, dist) {
        const d2 = dist * dist;
        const cx = Math.floor(px / this.cellSize);
        const cy = Math.floor(py / this.cellSize);

        for (let j = cy - 1; j <= cy + 1; j++) {
            if (j < 0 || j >= this.rows) continue;
            for (let i = cx - 1; i <= cx + 1; i++) {
                if (i < 0 || i >= this.cols) continue;
                const cell = this.cells[j * this.cols + i];
                if (!cell) continue;
                for (let k = 0; k < cell.length; k += 2) {
                    const dx = cell[k] - px;
                    const dy = cell[k + 1] - py;
                    if (dx * dx + dy * dy < d2) return false;
                }
            }
        }
        return true;
    }
}

/**
 * @param {object} opts
 *   width, height      canvas size in pixels
 *   dSep               target separation between streamlines, in pixels
 *   dTestRatio         stop-growing distance as a fraction of dSep (paper: 0.5)
 *   stepSize           integration step, in pixels
 *   maxSteps           cap on samples per direction
 *   fieldAt(px, py)    -> [ux, uy] field in SCREEN space (y already flipped),
 *                         or null where the field is undefined
 *   maxLines           safety cap on the number of streamlines
 * @returns {Array<Float32Array>} polylines as flat [x0,y0,x1,y1,...]
 */
export function computeEvenlySpacedStreamlines(opts) {
    const {
        width, height,
        dSep = 12,
        dTestRatio = 0.5,
        stepSize = Math.max(1, dSep * 0.4),
        maxSteps = 2000,
        fieldAt,
        maxLines = 4000,
        seed = [width * 0.5, height * 0.5]
    } = opts;

    if (!fieldAt || width <= 0 || height <= 0) return [];

    const dTest = dSep * dTestRatio;
    const grid = new SampleGrid(width, height, dSep);
    const streamlines = [];

    const inside = (px, py) => px >= 0 && px <= width && py >= 0 && py <= height;

    // RK2 (midpoint) in screen space, on the normalised field: constant
    // arc-length steps keep sample spacing uniform along the line, which
    // is what the proximity test assumes.
    function advance(px, py, dir) {
        const v1 = fieldAt(px, py);
        if (!v1) return null;
        let [ux, uy] = v1;
        let m = Math.hypot(ux, uy);
        if (!isFinite(m) || m < 1e-9) return null; // fixed point / singularity
        ux = (ux / m) * dir;
        uy = (uy / m) * dir;

        const midX = px + ux * stepSize * 0.5;
        const midY = py + uy * stepSize * 0.5;
        const v2 = fieldAt(midX, midY);
        if (!v2) return null;
        let [vx, vy] = v2;
        m = Math.hypot(vx, vy);
        if (!isFinite(m) || m < 1e-9) return null;
        vx = (vx / m) * dir;
        vy = (vy / m) * dir;

        return [px + vx * stepSize, py + vy * stepSize];
    }

    /**
     * Grows one direction from the seed, stopping on: leaving the canvas,
     * reaching a fixed point, exceeding maxSteps, or — the Jobard-Lefer
     * rule — coming within dTest of an existing sample. `ownSamples` holds
     * the points of the line being built so it can also stop against
     * itself (closed orbits would otherwise spiral forever).
     */
    function grow(seedX, seedY, dir, ownSamples) {
        const out = [];
        let px = seedX, py = seedY;
        let sinceOwn = 0;

        for (let step = 0; step < maxSteps; step++) {
            const next = advance(px, py, dir);
            if (!next) break;
            const [nx, ny] = next;
            if (!inside(nx, ny)) break;

            if (!grid.isFarEnough(nx, ny, dTest)) break;

            // Self-proximity: skip the freshly laid neighbours, which are
            // trivially within dTest of the tip.
            sinceOwn++;
            if (sinceOwn > 4) {
                const skip = Math.ceil(dSep / stepSize) + 2;
                let tooClose = false;
                for (let k = 0; k < ownSamples.length - skip * 2; k += 2) {
                    const dx = ownSamples[k] - nx;
                    const dy = ownSamples[k + 1] - ny;
                    if (dx * dx + dy * dy < dTest * dTest) { tooClose = true; break; }
                }
                if (tooClose) break;
            }

            out.push(nx, ny);
            ownSamples.push(nx, ny);
            px = nx; py = ny;
        }
        return out;
    }

    function buildStreamline(seedX, seedY) {
        const own = [seedX, seedY];
        const fwd = grow(seedX, seedY, 1, own);
        const bwd = grow(seedX, seedY, -1, own);

        // backward samples are in reverse chronological order
        const pts = [];
        for (let i = bwd.length - 2; i >= 0; i -= 2) pts.push(bwd[i], bwd[i + 1]);
        pts.push(seedX, seedY);
        for (let i = 0; i < fwd.length; i += 2) pts.push(fwd[i], fwd[i + 1]);

        // A line shorter than the separation carries no information and
        // would only pollute the grid, blocking better candidates.
        if (pts.length < 6) return null;
        return pts;
    }

    function registerSamples(pts) {
        for (let i = 0; i < pts.length; i += 2) grid.add(pts[i], pts[i + 1]);
    }

    // --- seed the queue -------------------------------------------------
    let first = null;
    const [sx, sy] = seed;
    const seedTries = [[sx, sy]];
    // If the very centre sits on a fixed point, probe a few offsets rather
    // than giving up and returning an empty field.
    for (let r = 1; r <= 6; r++) {
        const rad = (Math.min(width, height) * 0.5) * (r / 7);
        for (let a = 0; a < 6; a++) {
            const ang = (a / 6) * Math.PI * 2;
            seedTries.push([sx + Math.cos(ang) * rad, sy + Math.sin(ang) * rad]);
        }
    }
    for (const [tx, ty] of seedTries) {
        if (!inside(tx, ty)) continue;
        first = buildStreamline(tx, ty);
        if (first) break;
    }
    if (!first) return [];

    registerSamples(first);
    streamlines.push(Float32Array.from(first));

    // --- breadth-first expansion ---------------------------------------
    // Candidates are taken perpendicular to each accepted line, at exactly
    // dSep on both sides — this is what produces the even spacing.
    const queue = [first];
    let head = 0;

    while (head < queue.length && streamlines.length < maxLines) {
        const parent = queue[head++];

        for (let i = 0; i < parent.length - 2; i += 2) {
            const px = parent[i], py = parent[i + 1];
            let tx = parent[i + 2] - px;
            let ty = parent[i + 3] - py;
            const m = Math.hypot(tx, ty);
            if (m < 1e-9) continue;
            tx /= m; ty /= m;

            // both normals
            for (const s of [1, -1]) {
                const cx = px - ty * dSep * s;
                const cy = py + tx * dSep * s;

                if (!inside(cx, cy)) continue;
                if (!grid.isFarEnough(cx, cy, dSep)) continue;

                const line = buildStreamline(cx, cy);
                if (!line) continue;

                registerSamples(line);
                streamlines.push(Float32Array.from(line));
                queue.push(line);

                if (streamlines.length >= maxLines) break;
            }
            if (streamlines.length >= maxLines) break;
        }
    }

    return streamlines;
}
