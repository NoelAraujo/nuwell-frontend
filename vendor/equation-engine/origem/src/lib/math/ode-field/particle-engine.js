/**
 * @module ode-field/particle-engine
 * @description Enxame de partículas que escoa pelo campo vetorial, dando ao
 * retrato de fase o movimento que uma grade de setas não tem.
 *
 * Portado de `mockup/ode_vector_field/particle-engine.js` sem mudança de
 * comportamento — só o empacotamento saiu de IIFE-sobre-window para ESM.
 */


export class ParticleEngine {
    constructor(count = 1000, bounds = [-4, 4, -4, 4]) {
        this.count = count;
        this.bounds = bounds; // [xmin, xmax, ymin, ymax]
        this.speedMultiplier = 1.0;
        this.trailLength = 0.92;
        this.particles = [];
        this.init();
    }

    setBounds(bounds) {
        this.bounds = bounds;
    }

    setCount(newCount) {
        this.count = newCount;
        this.init();
    }

    setSpeedMultiplier(speed) {
        this.speedMultiplier = speed;
    }

    setTrailLength(trailLength) {
        this.trailLength = trailLength;
    }

    init() {
        const [xmin, xmax, ymin, ymax] = this.bounds;
        const xRange = xmax - xmin;
        const yRange = ymax - ymin;

        this.particles = [];
        for (let i = 0; i < this.count; i++) {
            this.particles.push({
                x: xmin + Math.random() * xRange,
                y: ymin + Math.random() * yRange,
                age: 0,
                maxAge: 100 + Math.floor(Math.random() * 200),
                speedScale: 0.8 + Math.random() * 0.4,
                speed: 0
            });
        }
    }

    /**
     * Updates particle positions using a numerical step callback: stepFn(x, y, dt) -> [nx, ny]
     * and vector evaluator callback: evalVectorFn(x, y) -> [u, v]
     */
    update(dt, stepFn, evalVectorFn) {
        const [xmin, xmax, ymin, ymax] = this.bounds;
        const xRange = xmax - xmin;
        const yRange = ymax - ymin;
        const effDt = dt * this.speedMultiplier * 1.2;

        this.particles.forEach(p => {
            p.age++;
            if (p.age > p.maxAge || p.x < xmin || p.x > xmax || p.y < ymin || p.y > ymax) {
                p.x = xmin + Math.random() * xRange;
                p.y = ymin + Math.random() * yRange;
                p.age = 0;
                p.maxAge = 100 + Math.floor(Math.random() * 200);
            }

            p.prevX = p.x;
            p.prevY = p.y;

            if (stepFn) {
                const [nx, ny] = stepFn(p.x, p.y, effDt * p.speedScale);
                p.x = nx;
                p.y = ny;
            }

            if (evalVectorFn) {
                const [u, v] = evalVectorFn(p.x, p.y);
                p.speed = Math.hypot(u, v);
            }
        });
    }
}
