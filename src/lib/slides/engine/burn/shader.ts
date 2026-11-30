/* =======================================================================
   burn/shader.ts — as fontes GLSL do fogo.

   São DADOS, não lógica: ficam separadas do encanamento de WebGL
   (burn/stage.ts) para que um ajuste de aparência seja um diff só no
   shader, e para que a matemática da linha de queima — que precisa bater
   com a máscara — fique visível num lugar só.

   O shader recebe a irregularidade da linha por textura (u_rag) e repete
   aqui as MESMAS fórmulas de burn/geometry.ts. Se uma mudar, a outra muda:
   é o único acoplamento que o efeito não pode perder.
   ======================================================================= */

/** Cobre a tela inteira com um triângulo: um draw, sem buffer de vértices. */
export const VERT = `
attribute vec2 p;
void main(){ gl_Position = vec4(p, 0.0, 1.0); }
`;

/** Fogo, brasas, fagulhas e a borda carbonizada, tudo na linha da máscara. */
export const FRAG = `
precision highp float;
uniform vec2  u_res;
uniform float u_time;
uniform float u_prog;
uniform float u_dir;
uniform float u_amp;
uniform float u_pad;
uniform sampler2D u_rag;
uniform vec3  u_colMid;
uniform vec3  u_colHot;
uniform vec3  u_colCore;
uniform vec3  u_colEmber;
uniform vec3  u_colChar;
uniform vec3  u_colSpark;
uniform vec3  u_rnd;
uniform float u_scale;
uniform float u_speed;
uniform float u_lean;
uniform float u_flare;

float hash(vec2 p){
  p = fract(p * vec2(123.34, 456.21));
  p += dot(p, p + 45.32);
  return fract(p.x * p.y);
}
float noise(vec2 p){
  vec2 i = floor(p), f = fract(p);
  vec2 u = f*f*(3.0-2.0*f);
  float a = hash(i),              b = hash(i+vec2(1.0,0.0));
  float c = hash(i+vec2(0.0,1.0)), d = hash(i+vec2(1.0,1.0));
  return mix(mix(a,b,u.x), mix(c,d,u.x), u.y);
}
float fbm(vec2 p){
  float v = 0.0, a = 0.5;
  mat2 r = mat2(0.8, 0.6, -0.6, 0.8);
  for(int i=0;i<4;i++){ v += a*noise(p); p = r*p*2.03; a *= 0.5; }
  return v;
}

void main(){
  vec2 uv = gl_FragCoord.xy / u_res;
  float aspect = u_res.x / u_res.y;
  float yb = uv.y;

  /* linha de queima — MESMA matemática da máscara */
  float rn = (texture2D(u_rag, vec2(uv.x, 0.5)).r * 2.0 - 1.0) * u_amp;
  float tUp = 1.0 + 2.0*u_amp + u_pad;
  float tDn = 1.0 + 4.0*u_amp + 2.0*u_pad;
  float yF = (u_dir > 0.0)
    ? (u_prog*tUp - (u_amp + u_pad) + rn)
    : ((1.0 + u_amp) - rn - u_prog*tDn);

  /* d > 0: lado intacto; d < 0: lado já consumido */
  float d = u_dir * (yb - yF);
  float burnt = max(-d, 0.0);

  /* vento: as pontas pendem mais que a base */
  float gust = sin(u_time*0.9 + u_rnd.x*30.0)*0.6 + sin(u_time*2.3 + u_rnd.y*20.0)*0.4;
  float dx = d * u_lean * (0.55 + 0.45*gust) * 1.2;

  /* faixa da chama: alta para o lado intacto, sangrando pouco no consumido */
  float w = (d > 0.0) ? 0.095 : 0.022;
  float band = exp(-(d*d)/(w*w));

  float adv = u_time * u_speed;
  vec2 base = vec2(uv.x*aspect*u_scale + dx, d*18.0 - adv);
  vec2 warp = vec2(fbm(base*0.7 + u_rnd.xy), fbm(base*0.7 + u_rnd.yz));
  vec2 fq = base + (warp - 0.5) * vec2(1.9, 0.9);

  float n1 = fbm(fq);
  float n2 = fbm(fq*2.4 + vec2(n1*1.8, -adv*0.65));
  float n3 = fbm(fq*5.5 + vec2(n2*1.2, -adv*1.3));
  float tongue = n1*0.58 + n2*0.45 + n3*0.30;

  float taper = 1.0 - clamp(d/0.115, 0.0, 1.0)*0.55;
  tongue = clamp(tongue * taper - 0.34, 0.0, 1.35);
  tongue = pow(tongue, 1.10);

  float clus = 0.55 + 0.6*fbm(vec2(uv.x*3.2 + u_time*0.30 + u_rnd.z*10.0, 3.7 + u_rnd.x*5.0));
  float flarePos = fbm(vec2(uv.x*1.7 + u_time*0.55 + u_rnd.y*7.0, 11.3));
  float flare = 1.0 + u_flare * smoothstep(0.62, 0.92, flarePos) * 1.35;

  float fire = band * tongue * clus * flare;
  fire *= 0.78 + 0.30*sin(u_time*7.0 + uv.x*11.0 + u_rnd.z*20.0)
              + 0.12*sin(u_time*23.0 + uv.x*37.0 + n1*9.0);

  float core = exp(-(d*d)/(0.0085*0.0085))
             * (0.72 + 0.5*noise(vec2(uv.x*42.0 + u_rnd.x*30.0, u_time*6.0 + u_rnd.y*20.0)));

  /* brasas piscando no lado consumido */
  float zz = (d + 0.030)/0.028;
  float en = noise(vec2(uv.x*(70.0 + u_scale*22.0) + u_rnd.z*40.0,
                        d*150.0 + u_time*0.7 + u_rnd.y*15.0));
  float embers = exp(-zz*zz) * smoothstep(0.60, 0.78, en)
               * (0.55 + 0.45*sin(u_time*(4.0 + u_rnd.x*3.0) + uv.x*60.0));

  float glow = exp(-max(d, 0.0)*7.5) * 0.32;

  /* fuligem: a borda carbonizada. Em papel claro é ela que faz ler como
     queima — sem isso sobraria uma linha de chama "flutuando" no branco.

     O gate é obrigatório: burnt satura em 0 para todo d > 0 (o lado
     INTACTO), então sem ele a fuligem ficaria máxima justamente onde as
     chamas vivem — e, entrando depois delas no mix, apagaria o fogo e
     deixaria a página inteira marrom. A carbonização só existe atrás da
     linha, onde o papel já virou carvão. */
  float gate = 1.0 - smoothstep(-0.006, 0.004, d);
  float charN = fbm(vec2(uv.x*aspect*9.0 + u_rnd.z*7.0, burnt*40.0));
  float rim  = gate * exp(-burnt/0.016) * (0.60 + 0.40*charN);
  float soot = gate * exp(-burnt/0.085) * 0.30 * (0.5 + 0.5*charN);
  float charMask = clamp(rim*0.90 + soot, 0.0, 1.0);

  /* fagulhas: poucas, nascidas na linha, subindo e apagando */
  float spark = 0.0;
  for(int i=0;i<6;i++){
    float fi = float(i);
    float h1 = hash(vec2(fi*7.13, 3.7));
    float h2 = hash(vec2(fi*3.31, 9.1));
    float h3 = hash(vec2(fi*11.7, 1.3));
    float life = 0.30 + 0.35*h2;
    float local = (u_prog - h1*0.75) / life;
    if(local > 0.0 && local < 1.0){
      float sx = 0.06 + 0.88*h2 + u_lean*0.05*local;
      float sd = local * (0.06 + 0.10*h3);
      float ax = (uv.x - sx) * aspect;
      float ay = d - sd;
      float dist2 = ax*ax + ay*ay;
      float flick = 0.55 + 0.45*sin(u_time*26.0 + fi*2.1);
      spark += (exp(-dist2/0.000010)*1.5 + exp(-dist2/0.00020)*0.45)
             * flick * (1.0 - smoothstep(0.55, 1.0, local));
    }
  }

  vec3 fireCol = mix(u_colMid, u_colHot, smoothstep(0.08, 0.65, fire));
  fireCol = mix(fireCol, u_colCore, smoothstep(0.62, 1.05, fire));

  vec3 col = fireCol * fire * 1.55;
  col += u_colCore * core * 0.85;
  col += u_colEmber * embers * 0.90;
  col += u_colMid * glow;
  col += u_colSpark * spark * 1.30;

  /* a fuligem entra por ÚLTIMO: ela cobre a chama onde o papel já virou
     carvão, e é o que dá a borda escura */
  col = mix(col, u_colChar + u_colEmber*0.10*rim, charMask);

  float alpha = clamp(max(col.r, max(col.g, col.b)) * 1.6, 0.0, 1.0);
  alpha = max(alpha, charMask * 0.94);
  alpha = max(alpha, clamp(spark * 1.5, 0.0, 1.0));

  gl_FragColor = vec4(col, alpha);
}
`;
