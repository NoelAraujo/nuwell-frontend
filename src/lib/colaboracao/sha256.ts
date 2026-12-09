// SHA-256 síncrono: a sala precisa do identificador de uma imagem no mesmo instante em
// que grava a alteração (`crypto.subtle` é assíncrono).
const primos: number[] = [];
for (let n = 2; primos.length < 64; n++) if (primos.every((p) => n % p)) primos.push(n);
const fracao = (x: number) => ((x - Math.floor(x)) * 2 ** 32) | 0;
const K = primos.map((p) => fracao(Math.cbrt(p)));
const INICIAL = primos.slice(0, 8).map((p) => fracao(Math.sqrt(p)));
const girar = (x: number, n: number) => (x >>> n) | (x << (32 - n));

export function sha256(dados: Uint8Array): string {
  const total = ((dados.length + 72) >> 6) << 6;
  const bloco = new Uint8Array(total);
  bloco.set(dados);
  bloco[dados.length] = 0x80;
  const vista = new DataView(bloco.buffer);
  vista.setUint32(total - 8, Math.floor(dados.length / 2 ** 29));
  vista.setUint32(total - 4, (dados.length << 3) >>> 0);
  const h = [...INICIAL];
  const w = new Int32Array(64);
  for (let inicio = 0; inicio < total; inicio += 64) {
    for (let i = 0; i < 64; i++) {
      if (i < 16) w[i] = vista.getInt32(inicio + i * 4);
      else {
        const a = w[i - 15]!;
        const b = w[i - 2]!;
        w[i] =
          (w[i - 16]! +
            (girar(a, 7) ^ girar(a, 18) ^ (a >>> 3)) +
            w[i - 7]! +
            (girar(b, 17) ^ girar(b, 19) ^ (b >>> 10))) |
          0;
      }
    }
    let [a, b, c, d, e, f, g, j] = h as [number, number, number, number, number, number, number, number];
    for (let i = 0; i < 64; i++) {
      const t1 = (j + (girar(e, 6) ^ girar(e, 11) ^ girar(e, 25)) + ((e & f) ^ (~e & g)) + K[i]! + w[i]!) | 0;
      const t2 = ((girar(a, 2) ^ girar(a, 13) ^ girar(a, 22)) + ((a & b) ^ (a & c) ^ (b & c))) | 0;
      [j, g, f, e, d, c, b, a] = [g, f, e, (d + t1) | 0, c, b, a, (t1 + t2) | 0];
    }
    [a, b, c, d, e, f, g, j].forEach((v, i) => (h[i] = (h[i]! + v) | 0));
  }
  return h.map((v) => (v >>> 0).toString(16).padStart(8, '0')).join('');
}
