// Shaders dos fluxos. O mundo da cena já é o do olhar (a câmera olha para -z): x à direita, y para cima, z para quem vê.
// Uma unidade do mundo vale um pixel de layout no plano focal, então tamanhos em "px" abaixo são medidos no mundo.

const COMUM = /* glsl */ `
  const float PI = 3.14159265;
  const float TAU = 6.28318531;
`;

/** Efeitos, na ordem de EFEITOS_DE_FLUXO. */
export const PONTOS_VERT = /* glsl */ `
  ${COMUM}
  uniform vec3 uA;
  uniform vec3 uB;
  uniform vec3 uU;
  uniform vec3 uV;
  uniform vec3 uBend;
  uniform vec3 uCor;
  uniform vec3 uEspuma;
  uniform float uR;
  uniform float uT;
  uniform float uEscala;
  uniform float uRazao;
  uniform float uBias;
  uniform float uEfeito;
  attribute vec4 aSeed;
  attribute float aIdx;
  attribute float aN;
  attribute float aK;
  varying vec3 vCor;
  varying vec3 vCorB;
  varying float vAlpha;
  varying float vShape;
  varying float vAng;
  varying float vAchata;
  varying float vPx;
  varying float vExtra;

  void main() {
    int e = int(uEfeito + 0.5);
    float f = aSeed.x, g = aSeed.y, j = aSeed.z, h = aSeed.w;
    vec3 dir = uB - uA;
    float len = length(dir);
    vec3 dn = dir / max(len, 1e-3);
    vec2 telaDir = vec2(dn.x, -dn.y);
    float angDir = atan(telaDir.y, telaDir.x);
    float angDisco = angDir + PI * 0.5;
    float achataDisco = max(0.14, abs(dn.z));
    float tam = uEscala * (1.4 + g * 3.3);
    float p = fract(uT * (0.26 + 0.42 * g) + j);
    float env = sin(PI * p);
    float drift = uR * (2.0 * f - 1.0);
    float ci = cos(aIdx);
    vec3 base = uA + dir * p;

    vec3 pos = uA;
    float px = 4.0;
    float alpha = 0.0;
    float shape = 0.0;
    float ang = 0.0;
    float achata = 1.0;
    float extra = 0.2;
    vec3 cor = uCor;
    vec3 corB = uEspuma;

    if (e == 0) {
      if (aIdx < 0.0) {
        bool fim = aIdx < -1.5 && aIdx > -2.5 || aIdx < -3.5;
        pos = fim ? uB : uA;
        bool branco = aIdx > -2.5;
        px = branco ? 15.0 : 9.0;
        cor = branco ? vec3(1.0) : uCor;
        alpha = 1.0;
      } else {
        float q = fract(uT * 0.37 + aIdx / aN);
        pos = uA + dir * q + uBend * 4.0 * q * (1.0 - q);
        vec3 tg = dir + uBend * 4.0 * (1.0 - 2.0 * q);
        ang = atan(-tg.y, tg.x);
        shape = 5.0;
        px = 17.0;
        alpha = 1.0;
      }
    } else if (e == 1) {
      if (aK > 1.5) {
        pos = uB;
        shape = 6.0;
        px = 2.0 * 1.64 * uR;
        ang = angDisco;
        achata = achataDisco;
        alpha = 0.34;
      } else if (aK > 0.5) {
        float q = fract(uT * 0.54 + aIdx * 0.25);
        pos = uB;
        shape = 3.0;
        px = 2.0 * uR * (0.88 + q * 1.18);
        ang = angDisco;
        achata = achataDisco;
        alpha = 0.8 * (1.0 - q);
        cor = uEspuma;
      } else if (h < 0.5) {
        float s = p * (0.24 + 0.76 * p);
        float w = 0.78 - 0.21 * sin(PI * p) + 0.31 * p * p;
        pos = uA + dir * s + uU * uR * w * (2.13 * f - 1.06);
        px = 2.0 * uEscala * (0.8 + g * 1.5);
        alpha = 0.9 * env;
        cor = uEspuma;
      } else {
        float q = fract(uT * (1.0 + g) + j);
        float th = TAU * f;
        float rad = uR * (0.55 + g * q * 1.05);
        pos = uB + (uU * cos(th) + uV * sin(th)) * rad - dn * uR * (q - q * q) * 2.0 * g;
        px = 2.0 * uEscala * (0.8 + 3.0 * (1.0 - q) * (1.0 - q));
        alpha = 0.95 * (1.0 - q);
        cor = h > 0.8 ? uCor : uEspuma;
      }
    } else if (e == 2) {
      vec3 lado = uU * drift * 1.6 + uV * uR * 0.26 * ci;
      if (p > 0.8) {
        pos = uB + lado;
        shape = 3.0;
        px = 2.0 * (uR * 0.24 + uR * (p - 0.8) * 1.6);
        ang = angDisco;
        achata = achataDisco;
        alpha = max(0.0, 1.0 - (p - 0.8) * 5.0);
      } else {
        pos = base + lado;
        shape = 4.0;
        px = clamp(len * 0.07, 12.0, 34.0);
        ang = angDir;
        achata = clamp(2.6 * max(1.0, uEscala) / px, 0.08, 0.5);
        alpha = 0.85 * smoothstep(0.0, 0.1, p);
      }
    } else if (e == 3) {
      pos = base + uU * (drift * 0.85 + uR * 0.17 * sin(aIdx + p * 10.0)) + uV * uR * 0.17 * cos(aIdx + p * 8.0);
      shape = 1.0;
      px = 2.0 * tam * (1.0 + 2.0 * p);
      alpha = env;
    } else if (e == 4) {
      float s = drift * (1.0 - p * 0.6) + uR * 0.19 * sin(aIdx + 9.0 * p + uT);
      pos = base + uU * s + uV * uR * 0.12 * ci;
      shape = 2.0;
      px = 7.0 * tam;
      extra = 0.2;
      alpha = 0.75 * env;
      corB = mod(aIdx, 3.0) < 0.5 ? vec3(1.0, 0.72, 0.2) : uEspuma;
    } else if (e == 5) {
      float q = max(0.0, p - 0.004 * aK);
      float off = uR * sin(PI * q);
      float th = TAU * q + aIdx * 4.0 + uT;
      pos = uA + dir * q + (uU * cos(th) + uV * sin(th)) * off;
      float fade = 1.0 - aK / 28.0;
      if (aK < 0.5) {
        shape = 2.0;
        px = 2.0 * 16.0 * uEscala;
        extra = 0.16;
        corB = vec3(1.0);
        alpha = env;
      } else {
        px = 2.0 * tam * fade + 1.0;
        alpha = env * fade;
      }
    } else if (e == 6) {
      float th = 5.0 * TAU * p + uT * 2.0;
      float rad = uR * (0.14 + abs(2.0 * p - 1.0)) * (0.8 + 0.2 * f);
      pos = base + (uU * cos(th) + uV * sin(th)) * rad;
      px = 1.24 * tam + 1.0;
      alpha = 0.88 * smoothstep(0.0, 0.06, p) * (1.0 - smoothstep(0.94, 1.0, p));
    } else if (e == 7) {
      pos = base + uU * drift * env + uV * uR * 0.28 * ci * env;
      px = 2.0 * tam;
      alpha = env;
    } else {
      float q = fract(uT * 0.45 + aIdx / aN);
      pos = uA + dir * q;
      shape = 3.0;
      px = 2.0 * uR * (0.35 + q * 0.6);
      ang = angDisco;
      achata = achataDisco;
      alpha = sin(PI * q);
    }

    vCor = cor;
    vCorB = corB;
    vAlpha = alpha;
    vShape = shape;
    vAng = ang;
    vAchata = achata;
    vExtra = extra;
    vPx = px;
    vec4 mv = viewMatrix * vec4(pos + vec3(0.0, 0.0, uBias), 1.0);
    gl_Position = projectionMatrix * mv;
    gl_PointSize = alpha <= 0.002 ? 0.0 : clamp(px * uRazao, 1.0, 256.0);
  }
`;

export const PONTOS_FRAG = /* glsl */ `
  varying vec3 vCor;
  varying vec3 vCorB;
  varying float vAlpha;
  varying float vShape;
  varying float vAng;
  varying float vAchata;
  varying float vPx;
  varying float vExtra;

  void main() {
    vec2 q = gl_PointCoord - 0.5;
    float c = cos(vAng), s = sin(vAng);
    q = vec2(c * q.x + s * q.y, -s * q.x + c * q.y);
    vec2 e = vec2(q.x * 2.0, q.y * 2.0 / vAchata);
    float d = length(e);
    int tipo = int(vShape + 0.5);
    vec3 col = vCor;
    float a = vAlpha;
    if (tipo == 5) {
      float dd = abs((0.38 - q.x) - abs(q.y)) * 0.7071;
      float miolo = 1.0 - smoothstep(0.05, 0.075, dd);
      float halo = 1.0 - smoothstep(0.11, 0.14, dd);
      col = mix(vec3(1.0), vCor, miolo);
      a *= halo * step(abs(q.y), 0.43) * step(q.x, 0.4);
    } else {
      if (d > 1.0) discard;
      if (tipo == 0) {
        col = mix(col, col * 0.72, smoothstep(0.55, 1.0, d));
        col = mix(col, vec3(1.0), (1.0 - smoothstep(0.0, 0.4, length(e - vec2(-0.3, -0.3)))) * 0.5);
        a *= 1.0 - smoothstep(0.78, 1.0, d);
      } else if (tipo == 1) {
        float miolo = 0.2 * (1.0 - smoothstep(0.9, 1.0, d));
        float aro = smoothstep(0.78, 0.9, d) * (1.0 - smoothstep(0.94, 1.0, d));
        float brilho = 1.0 - smoothstep(0.1, 0.22, length(e - vec2(-0.36, -0.4)));
        col = mix(col, vec3(1.0), brilho);
        a *= max(miolo + aro * 0.85, brilho);
      } else if (tipo == 2) {
        float brilho = pow(1.0 - d, 2.0);
        float miolo = 1.0 - smoothstep(vExtra * 0.7, vExtra, d);
        col = mix(col, vCorB, miolo);
        a *= max(brilho * 0.8, miolo);
      } else if (tipo == 3) {
        float l = clamp(4.4 / max(vPx, 8.0), 0.07, 0.4);
        a *= smoothstep(1.0 - l, 1.0 - l * 0.35, d) * (1.0 - smoothstep(0.95, 1.0, d));
      } else if (tipo == 4) {
        a *= (1.0 - smoothstep(0.55, 1.0, d)) * smoothstep(-1.0, 0.55, e.x);
      } else {
        a *= pow(1.0 - d, 1.4);
      }
    }
    gl_FragColor = vec4(col, a);
    #include <colorspace_fragment>
  }
`;

export const FITA_VERT = /* glsl */ `
  ${COMUM}
  uniform vec3 uA;
  uniform vec3 uB;
  uniform vec3 uU;
  uniform vec3 uBend;
  uniform float uLarg;
  uniform float uModo;
  uniform float uBias;
  attribute float aT;
  attribute float aLado;
  varying float vAcross;
  varying float vAlong;

  void main() {
    float s = aT;
    vec3 dir = uB - uA;
    vec3 centro;
    vec3 tg;
    float w = uLarg * 0.5;
    if (uModo < 0.5) {
      centro = uA + dir * s + uBend * 4.0 * s * (1.0 - s);
      tg = dir + uBend * 4.0 * (1.0 - 2.0 * s);
    } else {
      centro = uA + dir * (s * (0.24 + 0.76 * s));
      tg = dir * (0.24 + 1.52 * s);
      w *= 0.78 - 0.21 * sin(PI * s) + 0.31 * s * s;
    }
    vec3 lado = cross(tg, vec3(0.0, 0.0, 1.0));
    float l = length(lado);
    lado = l > 1e-3 * length(tg) ? lado / l : uU;
    vAcross = aLado;
    vAlong = s;
    vec4 mv = viewMatrix * vec4(centro + lado * w * aLado + vec3(0.0, 0.0, uBias), 1.0);
    gl_Position = projectionMatrix * mv;
  }
`;

export const FITA_FRAG = /* glsl */ `
  uniform vec3 uCor;
  uniform vec3 uEspuma;
  uniform float uModo;
  uniform float uT;
  varying float vAcross;
  varying float vAlong;

  float acaso(float x) {
    return fract(sin(x * 91.3458) * 47453.5453);
  }

  void main() {
    float x = abs(vAcross);
    vec3 col;
    float a;
    if (uModo < 0.5) {
      col = mix(uCor, vec3(1.0), smoothstep(0.42, 0.58, x));
      a = mix(0.92, 0.72, smoothstep(0.42, 0.58, x)) * (1.0 - smoothstep(0.88, 1.0, x));
    } else {
      float s = vAlong;
      vec3 topo = mix(uCor, vec3(0.7, 1.0, 0.97), 0.55);
      col = mix(topo, uCor, smoothstep(0.0, 0.14, s));
      col = mix(col, uEspuma, smoothstep(0.82, 1.0, s));
      float listra = 0.5 + 0.5 * sin(vAcross * 19.0 + 2.2 * sin(s * 9.0 - uT * 5.0) + floor(vAcross * 9.0) * 3.1);
      col = mix(col, col * 0.55, listra * 0.32);
      float coluna = floor(vAcross * 9.0 + 9.0);
      float queda = fract(s * 4.0 - uT * 1.6 + acaso(coluna));
      col = mix(col, uEspuma, (1.0 - smoothstep(0.0, 0.14, queda)) * 0.7);
      a = 0.9 * (1.0 - smoothstep(0.8, 1.0, x + 0.08 * sin(s * 30.0 - uT * 4.0 + acaso(coluna)))) * smoothstep(0.0, 0.04, s);
    }
    gl_FragColor = vec4(col, a);
    #include <colorspace_fragment>
  }
`;
