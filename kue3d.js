import * as T from "https://cdn.jsdelivr.net/npm/three@0.170.0/build/three.module.min.js";

const R = 1.5, H = 1.5, PI2 = Math.PI * 2;
let benih = 7;
const rnd = () => (benih = (benih * 16807) % 2147483647) / 2147483647;
const lerp = (a, b, t) => a + (b - a) * t;
const jepit = (x, a = 0, b = 1) => Math.max(a, Math.min(b, x));

// permukaan parametrik: f(u,v) -> [x,y,z]
function permukaan(nu, nv, f) {
  const p = [], uv = [], ix = [];
  for (let j = 0; j <= nv; j++) for (let i = 0; i <= nu; i++) { p.push(...f(i / nu * PI2, j / nv)); uv.push(i / nu, j / nv); }
  for (let j = 0; j < nv; j++) for (let i = 0; i < nu; i++) { const a = j * (nu + 1) + i, b = a + nu + 1; ix.push(a, b, a + 1, b, b + 1, a + 1); }
  const g = new T.BufferGeometry();
  g.setAttribute("position", new T.Float32BufferAttribute(p, 3)); g.setAttribute("uv", new T.Float32BufferAttribute(uv, 2)); g.setIndex(ix); g.computeVertexNormals();
  // haluskan sambungan
  const n = g.attributes.normal;
  for (let j = 0; j <= nv; j++) { const a = j * (nu + 1), b = a + nu; const v = new T.Vector3(n.getX(a) + n.getX(b), n.getY(a) + n.getY(b), n.getZ(a) + n.getZ(b)).normalize(); n.setXYZ(a, v.x, v.y, v.z); n.setXYZ(b, v.x, v.y, v.z); }
  return g;
}
function kanvas(w, h, gambar, warna = true) {
  const c = document.createElement("canvas"); c.width = w; c.height = h; gambar(c.getContext("2d"), w, h);
  const t = new T.CanvasTexture(c); t.wrapS = t.wrapT = T.RepeatWrapping; if (warna) t.colorSpace = T.SRGBColorSpace; t.anisotropy = 4; return t;
}

export function buat(canvas) {
  const re = new T.WebGLRenderer({ canvas, alpha: true, antialias: true });
  re.toneMapping = T.NeutralToneMapping; re.shadowMap.enabled = true; re.shadowMap.type = T.PCFSoftShadowMap; re.shadowMap.autoUpdate = false;
  const sc = new T.Scene(), cam = new T.PerspectiveCamera(28, 1, .1, 80), kue = new T.Group(); sc.add(kue);

  // pantulan studio
  {
    const s = new T.Scene(); s.background = new T.Color(0x1a1016);
    const kotak = (w, h, x, y, z, c, k) => { const m = new T.Mesh(new T.PlaneGeometry(w, h), new T.MeshBasicMaterial({ color: new T.Color(c).multiplyScalar(k), side: T.DoubleSide })); m.position.set(x, y, z); m.lookAt(0, 0, 0); s.add(m); };
    kotak(6, 4, 0, 7, 2, 0xffffff, 7); kotak(2, 6, -7, 2, 3, 0xffe2ee, 6); kotak(2, 5, 7, 2, 1, 0xfff1d8, 5); kotak(8, 2, 0, 1, 8, 0xffffff, 1.4); kotak(5, 3, 0, 2, -8, 0xff86bd, 3);
    const pm = new T.PMREMGenerator(re); sc.environment = pm.fromScene(s, .03).texture; pm.dispose();
  }

  /* ---- gigitan: bola yang memotong kue lewat shader ---- */
  const GMAX = 10, gig = { uB: { value: Array.from({ length: GMAX }, () => new T.Vector4()) }, uN: { value: 0 }, uInv: { value: new T.Matrix4() } };
  const potong = (m, dalam = false) => {
    m.onBeforeCompile = s => {
      Object.assign(s.uniforms, gig);
      s.vertexShader = s.vertexShader.replace("#include <common>", "#include <common>\nuniform mat4 uInv;varying vec3 vG;")
        .replace("#include <project_vertex>", "#include <project_vertex>\nvec4 wg=vec4(transformed,1.);\n#ifdef USE_INSTANCING\nwg=instanceMatrix*wg;\n#endif\nvG=(uInv*modelMatrix*wg).xyz;");
      s.fragmentShader = s.fragmentShader.replace("#include <common>", `#include <common>\nuniform vec4 uB[${GMAX}];uniform int uN;varying vec3 vG;`)
        .replace("#include <clipping_planes_fragment>", `#include <clipping_planes_fragment>
for(int i=0;i<${GMAX};i++){if(i>=uN)break;if(distance(vG,uB[i].xyz)<uB[i].w-${dalam ? ".012" : "0."})discard;}
${dalam ? `if(length(vG.xz)>${(R - .005).toFixed(3)}||vG.y>${(H + .02).toFixed(3)}||vG.y<.01)discard;` : ""}`);
      if (dalam) s.fragmentShader = s.fragmentShader.replace("#include <map_fragment>", `
float remah=fract(sin(dot(floor(vG*46.),vec3(12.9,78.2,37.7)))*43758.5);float lubang=fract(sin(dot(floor(vG*21.),vec3(39.3,11.1,83.1)))*24634.6);
diffuseColor.rgb=mix(vec3(.105,.036,.014),vec3(.19,.075,.03),remah);diffuseColor.rgb*=lubang>.86?.55:1.;
float ly=fract(vG.y/.5+.02);float krim=smoothstep(.80,.83,ly)*(1.-smoothstep(.97,1.,ly));
diffuseColor.rgb=mix(diffuseColor.rgb,mix(vec3(.93,.80,.62),vec3(.85,.10,.18),smoothstep(.5,.62,fract(vG.y/.5+.02+.5)-.0)*step(.9,ly)),krim);
float tepi=smoothstep(${(R - .07).toFixed(2)},${(R - .05).toFixed(2)},length(vG.xz));diffuseColor.rgb=mix(diffuseColor.rgb,vec3(.10,.03,.012),tepi);`);
    };
    return m;
  };
  const fisik = (c, o = {}) => new T.MeshPhysicalMaterial({ color: c, roughness: .5, ...o });
  const pasang = (g, m, bayang = true) => { const x = new T.Mesh(g, m); x.castShadow = bayang; x.receiveShadow = true; kue.add(x); return x; };
  const banyak = (g, m, n) => { const x = new T.InstancedMesh(g, m, n); x.castShadow = x.receiveShadow = true; x.frustumCulled = false; kue.add(x); return x; };
  const D = new T.Object3D();

  /* ---- badan kue ---- */
  const guratan = kanvas(1024, 256, (c, w, h) => {
    c.fillStyle = "#808080"; c.fillRect(0, 0, w, h);
    for (let i = 0; i < 900; i++) { const v = 90 + rnd() * 90 | 0; c.fillStyle = `rgba(${v},${v},${v},.28)`; const y = rnd() * h, x = rnd() * w, l = 60 + rnd() * 420; c.fillRect(x, y, l, 1 + rnd() * 2.5); c.fillRect(x - w, y, l, 1 + rnd() * 2.5); }
  }, false);
  const profil = [[0, 0], [R - .04, 0], [R, .04], ...Array.from({ length: 12 }, (_, i) => [R, .04 + (H - .14) * (i + 1) / 12]), [R - .03, H - .03], [R - .1, H], [0, H]].map(a => new T.Vector2(...a));
  const badan = pasang(new T.LatheGeometry(profil, 128), potong(fisik(0x74391c, { roughness: .58, bumpMap: guratan, bumpScale: 1.6, sheen: .4, sheenColor: new T.Color(0x9a5a34), sheenRoughness: .5 })));

  /* ---- ganache meleleh ---- */
  const tetes = []; for (let i = 0; i < 17; i++) tetes.push({ a: (i + .5 + (rnd() - .5) * .5) / 17 * PI2, l: .22 + rnd() * .62, w: .085 + rnd() * .045 });
  const panjang = a => { let l = .13 + .025 * Math.sin(a * 5) + .02 * Math.sin(a * 11 + 1), k = 0; for (const t of tetes) { let d = Math.abs(a - t.a); d = Math.min(d, PI2 - d); const e = Math.exp(-Math.pow(d / t.w, 4)); l += t.l * e; k = Math.max(k, e); } return [l, k]; };
  const cache = new Map();
  const ganache = pasang(permukaan(560, 40, (u, v) => {
    let q = cache.get(u); if (!q) cache.set(u, q = panjang(u));
    const [L, k] = q; let r, y; const riak = .006 * Math.sin(u * 9) + .004 * Math.sin(u * 23);
    if (v < .25) { r = (R - .06) * v / .25; y = H + .045 + .008 * Math.sin(r * 9 + u * 3) * (r / R); }
    else if (v < .42) { const s = (v - .25) / .17 * Math.PI / 2; r = R - .06 + .1 * Math.sin(s); y = H + .045 - .1 * (1 - Math.cos(s)); }
    else { const s = (v - .42) / .58, ujung = jepit((s - .72) / .28); r = R + .04 + riak + k * .035 * Math.sin(Math.min(1, s * 1.1) * Math.PI * .8) + k * .022 * jepit((s - .5) / .3); y = H - .055 - L * (s < .72 ? s * 1.0 : .72 + .28 * Math.sin(ujung * Math.PI / 2)); r = lerp(r, R - .012, 1 - Math.sqrt(1 - ujung * ujung * .9999)); }
    return [Math.sin(u) * r, y, Math.cos(u) * r];
  }), potong(fisik(0x1f0a05, { roughness: .2, clearcoat: 1, clearcoatRoughness: .06, side: T.DoubleSide })));

  /* ---- krim semprot ---- */
  const mawar = (r, h) => permukaan(56, 26, (u, v) => { const b = Math.min(1, Math.sqrt(v / .12)), s = r * b * Math.pow(1 - v, .72) * (1 + .15 * Math.cos(u * 7 + v * 6)) * (1 + .1 * Math.sin(v * PI2 * 2.6 + u)); return [Math.sin(u) * s, h * v, Math.cos(u) * s]; });
  const mKrim = potong(fisik(0xfff0dc, { roughness: .42, sheen: .5, sheenColor: new T.Color(0xffd9b0), side: T.DoubleSide }));
  const krim = banyak(mawar(.235, .36), mKrim, 7), bawah = banyak(mawar(.15, .17), mKrim, 34);
  for (let i = 0; i < 34; i++) { const a = i / 34 * PI2; D.position.set(Math.sin(a) * (R + .05), -.005, Math.cos(a) * (R + .05)); D.rotation.set(0, a * 3, 0); D.scale.setScalar(1); D.updateMatrix(); bawah.setMatrixAt(i, D.matrix); }

  /* ---- stroberi ---- */
  const kulit = kanvas(512, 256, (c, w, h) => { const g = c.createLinearGradient(0, 0, 0, h); g.addColorStop(0, "#f3c08a"); g.addColorStop(.12, "#e8283a"); g.addColorStop(1, "#c40d22"); c.fillStyle = g; c.fillRect(0, 0, w, h); for (let j = 0; j < 9; j++) for (let i = 0; i < 15; i++) { const x = (i + (j % 2) * .5) * w / 15 + 6, y = 26 + j * 26; c.fillStyle = "rgba(110,0,14,.55)"; c.beginPath(); c.ellipse(x, y + 1, 7, 8, 0, 0, 7); c.fill(); c.fillStyle = "#f5cf6b"; c.beginPath(); c.ellipse(x, y, 3.2, 5.4, 0, 0, 7); c.fill(); } });
  const bij = kanvas(512, 256, (c, w, h) => { c.fillStyle = "#fff"; c.fillRect(0, 0, w, h); for (let j = 0; j < 9; j++) for (let i = 0; i < 15; i++) { const x = (i + (j % 2) * .5) * w / 15 + 6, y = 26 + j * 26; c.fillStyle = "#555"; c.beginPath(); c.ellipse(x, y, 7, 9, 0, 0, 7); c.fill(); c.fillStyle = "#ccc"; c.beginPath(); c.ellipse(x, y, 3, 5, 0, 0, 7); c.fill(); } }, false);
  const gBeri = permukaan(36, 24, (u, v) => { const r = .2 * Math.pow(Math.sin(Math.PI * Math.pow(v, .72)), .72) * (1 - .12 * v); return [Math.sin(u) * r, .42 * v, Math.cos(u) * r]; });
  const gDaun = permukaan(70, 6, (u, v) => { const r = v * .19 * (.3 + .7 * Math.pow(Math.abs(Math.cos(u * 3.5)), 1.4)); return [Math.sin(u) * r, .43 + .02 * v - .11 * v * v, Math.cos(u) * r]; });
  const beri = banyak(gBeri, potong(fisik(0xffffff, { map: kulit, bumpMap: bij, bumpScale: 2, roughness: .28, clearcoat: .8, clearcoatRoughness: .2 })), 7);
  const daun = banyak(gDaun, potong(fisik(0x4f9a22, { roughness: .55, side: T.DoubleSide })), 7);
  for (let i = 0; i < 14; i++) {
    const a = (i + .5) / 14 * PI2, s = i >> 1; D.position.set(Math.sin(a) * 1.21, H + .03, Math.cos(a) * 1.21);
    if (i % 2) { D.rotation.set(0, rnd() * 6, 0); D.scale.setScalar(1); D.updateMatrix(); krim.setMatrixAt(s, D.matrix); }
    else { D.rotation.set(Math.cos(a) * .32, rnd() * .4, -Math.sin(a) * .32); D.scale.setScalar(.92 + rnd() * .18); D.updateMatrix(); beri.setMatrixAt(s, D.matrix); daun.setMatrixAt(s, D.matrix); }
  }

  /* ---- meses ---- */
  const WR = [0xff4f9a, 0xffd23a, 0xb9e82c, 0x4fbfff, 0xfff6ea, 0x9a6bff, 0xff8a2e], NM = 420;
  const meses = banyak(new T.CapsuleGeometry(.0155, .062, 3, 8), potong(fisik(0xffffff, { roughness: .3, clearcoat: .6 })), NM), N3 = new T.Vector3(), Q = new T.Quaternion(), Zs = new T.Vector3(0, 0, 1);
  for (let i = 0; i < NM; i++) {
    const a = rnd() * PI2; if (i < 330) { const y = .16 + Math.pow(rnd(), 2.1) * .72; D.position.set(Math.sin(a) * (R + .012), y, Math.cos(a) * (R + .012)); N3.set(Math.sin(a), 0, Math.cos(a)); }
    else { const r = Math.sqrt(rnd()) * .98; D.position.set(Math.sin(a) * r, H + .058, Math.cos(a) * r); N3.set(0, 1, 0); }
    D.quaternion.setFromUnitVectors(Zs, N3); Q.setFromAxisAngle(Zs, rnd() * PI2); D.quaternion.multiply(Q); D.scale.setScalar(.85 + rnd() * .35); D.updateMatrix(); meses.setMatrixAt(i, D.matrix); meses.setColorAt(i, new T.Color(WR[i % 7]));
  }

  /* ---- piring kaki ---- */
  const tatakan = [[0, 0], [1.86, 0], [1.98, .05], [2.05, .075], [2.09, .05], [2.05, -.01], [1.8, -.07], [.9, -.13], [.42, -.2], [.25, -.34], [.22, -.48], [.32, -.62], [.7, -.72], [.95, -.77], [.97, -.81], [.93, -.83], [0, -.83]].map(a => new T.Vector2(...a));
  const halus = new T.SplineCurve(tatakan.slice(1, 16)).getPoints(90);
  pasang(new T.LatheGeometry([tatakan[0], ...halus, tatakan[16]], 128), fisik(0xff8fbe, { roughness: .22, clearcoat: 1, clearcoatRoughness: .05, side: T.DoubleSide }));
  const bulatT = kanvas(128, 128, (c, w) => { const g = c.createRadialGradient(w / 2, w / 2, 0, w / 2, w / 2, w / 2); g.addColorStop(0, "rgba(255,255,255,1)"); g.addColorStop(.25, "rgba(255,255,255,.55)"); g.addColorStop(.6, "rgba(255,255,255,.13)"); g.addColorStop(1, "rgba(255,255,255,0)"); c.fillStyle = g; c.fillRect(0, 0, w, w); });
  const lantai = new T.Mesh(new T.PlaneGeometry(4.6, 4.6), new T.MeshBasicMaterial({ map: bulatT, color: 0x000000, transparent: true, opacity: .55, depthWrite: false })); lantai.rotation.x = -Math.PI / 2; lantai.position.y = -.835; sc.add(lantai);

  /* ---- lilin ---- */
  const lilin = [], V = (x, y, z = 0) => new T.Vector3(x, y, z);
  const ruas = (g, k, r, m, s = 1) => { const a = new T.Mesh(new T.TubeGeometry(k, s, r, 18), m); a.castShadow = a.receiveShadow = true; g.add(a); for (const p of [k.getPoint(0), k.getPoint(1)]) { const b = new T.Mesh(new T.SphereGeometry(r, 18, 12), m); b.position.copy(p); b.castShadow = true; g.add(b); } };
  const garis = (a, b) => new T.LineCurve3(a, b);
  const lurik = w => kanvas(128, 128, (c, n) => { c.fillStyle = "#fffaf2"; c.fillRect(0, 0, n, n); c.fillStyle = w; for (let i = -1; i < 2; i++) { c.beginPath(); c.moveTo(i * n, n); c.lineTo(i * n + n * .5, n); c.lineTo(i * n + n * 1.5, 0); c.lineTo(i * n + n, 0); c.fill(); } });
  const apiU = [];
  const VS = `varying vec2 p;uniform float uS;void main(){p=vec2(uv.x*1.9-.95,uv.y*1.35-.3);vec4 m=modelViewMatrix*vec4(0.,0.,0.,1.);m.xy+=p*uS;m.z+=.06;gl_Position=projectionMatrix*m;}`;
  const FS = `precision highp float;varying vec2 p;uniform float uL,uW,uP,t,s;
float h1(vec2 q){return fract(sin(dot(q,vec2(127.1,311.7)))*43758.5453);}
float n2(vec2 q){vec2 i=floor(q),f=fract(q);f=f*f*(3.-2.*f);return mix(mix(h1(i),h1(i+vec2(1.,0.)),f.x),mix(h1(i+vec2(0.,1.)),h1(i+vec2(1.,1.)),f.x),f.y);}
void main(){if(uL<.02)discard;
 float h=.62*uL*(1.-.22*uP)*(1.+.09*(n2(vec2(t*5.,s))-.5)*(1.+4.*uP))+.015;
 vec2 q=p;float r=length(q);float a=uW*(.35+.85*smoothstep(0.,h*.9,r));
 q=vec2(q.x*cos(a)-q.y*sin(a),q.x*sin(a)+q.y*cos(a));
 float yy=clamp(q.y/h,0.,1.);
 q.x+=(n2(vec2(q.y*5.-t*(3.+9.*uP),s*7.))-.5)*(.05+.22*uP)*yy;
 float y=q.y/h;float yc=clamp(y+.1,0.,1.1);
 float w=(.125*(.55+.45*uL)*(1.-.3*uP))*pow(yc,.55)*pow(max(0.,1.-y),.8)*1.55+.0001;
 float d=abs(q.x)/w;float ada=step(-.1,y)*step(y,1.);
 float b=smoothstep(1.,.25,d)*ada;
 float robek=n2(vec2(q.x*14.,q.y*11.-t*9.)+s*3.);b*=mix(1.,smoothstep(.1,.55,robek+(1.-y)*.45),uP*.85);
 float inti=smoothstep(.85,0.,d)*smoothstep(-.05,.3,y)*smoothstep(1.,.45,y);
 vec3 c=mix(vec3(1.,.30,.03),vec3(1.,.66,.16),smoothstep(1.,.3,d));c=mix(c,vec3(1.,.95,.74),inti);
 float biru=smoothstep(.24,-.06,y)*smoothstep(1.1,.2,d);c=mix(c,vec3(.12,.3,1.),biru*(.75+.25*uP));
 float al=b*(1.-.55*smoothstep(.16,-.02,y)*smoothstep(.7,0.,d));
 gl_FragColor=vec4(c*al*1.25,al*.55);}`;
  const tempat = [{ x: -.87, z: -.2, t: .98, w: "#ff6fae" }, { x: -.62, z: -.52, t: 1.2, w: "#8bd12a" }, { x: -.33, z: .16, a: "2", w: 0xff3f8e }, { x: .33, z: .16, a: "4", w: 0x36a9f5 }, { x: .66, z: -.52, t: 1.2, w: "#ff9a2e" }, { x: .87, z: -.2, t: .98, w: "#8f5bff" }];
  const cahayaM = () => new T.SpriteMaterial({ map: bulatT, color: 0xff9a3c, blending: T.AdditiveBlending, depthWrite: false, depthTest: false, transparent: true });
  const mSumbu = new T.MeshStandardMaterial({ color: 0x1c1210, roughness: 1 });
  tempat.forEach((o, i) => {
    const g = new T.Group(); g.position.set(o.x, H + .04, o.z); kue.add(g); let puncak, m, px = 0;
    if (o.a) {
      m = fisik(o.w, { roughness: .3, clearcoat: .7, clearcoatRoughness: .15, emissive: o.w }); const q = .082, yo = .16, S = 1.12, K = (x, y) => V(x * S, y * S + yo);
      if (o.a === "2") { ruas(g, new T.CatmullRomCurve3([K(-.2, .6), K(-.15, .73), K(0, .8), K(.15, .73), K(.2, .58), K(.14, .42), K(.0, .26), K(-.12, .12), K(-.21, 0)]), q, m, 60); ruas(g, garis(K(-.21, 0), K(.22, 0)), q, m); }
      else { px = .07 * S; ruas(g, garis(K(.07, .8), K(-.23, .27)), q, m); ruas(g, garis(K(-.23, .27), K(.25, .27)), q, m); ruas(g, garis(K(.07, .8), K(.07, 0)), q, m); }
      const st = new T.Mesh(new T.CylinderGeometry(.03, .03, .2), fisik(0xfff6ea)); st.position.set(px, .06, 0); g.add(st); puncak = .8 * S + yo + q;
    } else {
      const tx = lurik(o.w); tx.repeat.set(1, 3); m = fisik(0xffffff, { map: tx, roughness: .38, clearcoat: .4, emissive: 0xff9a4a }); const b = new T.Mesh(new T.CylinderGeometry(.056, .06, o.t, 24), m); b.position.y = o.t / 2; b.castShadow = b.receiveShadow = true; g.add(b);
      const k = new T.Mesh(new T.SphereGeometry(.058, 20, 10), fisik(0xfffaf2, { roughness: .25, clearcoat: .8 })); k.scale.y = .35; k.position.y = o.t; g.add(k); puncak = o.t;
    }
    const sb = new T.Mesh(new T.CylinderGeometry(.011, .013, .1, 8), mSumbu); sb.position.set(px, puncak + .05, 0); g.add(sb);
    const bara = new T.Mesh(new T.SphereGeometry(.018, 10, 8), new T.MeshBasicMaterial({ color: 0xff5a1a, transparent: true, opacity: 0 })); bara.position.set(px, puncak + .1, 0); g.add(bara);
    const u = { uL: { value: 0 }, uW: { value: 0 }, uP: { value: 0 }, t: { value: 0 }, s: { value: i * 1.7 + 1 }, uS: { value: .86 } }; apiU.push(u);
    const f = new T.Mesh(new T.PlaneGeometry(1, 1), new T.ShaderMaterial({ uniforms: u, vertexShader: VS, fragmentShader: FS, transparent: true, depthWrite: false, blending: T.CustomBlending, blendSrc: T.OneFactor, blendDst: T.OneMinusSrcAlphaFactor, side: T.DoubleSide })); f.position.set(px, puncak + .07, 0); f.frustumCulled = false; f.renderOrder = 5; g.add(f);
    const gl = new T.Sprite(cahayaM()); gl.position.set(px, puncak + .28, 0); gl.renderOrder = 4; g.add(gl);
    lilin.push({ g, m, gl, bara, sumbu: V(o.x + px, H + .04 + puncak + .12, o.z), w: 0, vw: 0, hidup: 0, asap: 0, k: .8 + rnd() * .5 });
  });

  /* ---- cahaya ---- */
  const hemi = new T.HemisphereLight(0xc9b4ff, 0x3a1838, .3), kunci = new T.DirectionalLight(0xfff4e6, .2), tepi = new T.DirectionalLight(0xff5fae, 1.1), tepi2 = new T.DirectionalLight(0x6f8bff, .9), depan = new T.DirectionalLight(0xffa765, 0);
  kunci.position.set(3.2, 6.5, 4.5); kunci.castShadow = true; kunci.shadow.mapSize.set(1024, 1024); Object.assign(kunci.shadow.camera, { left: -2.6, right: 2.6, top: 3.4, bottom: -2.6, near: 1, far: 16 }); kunci.shadow.radius = 5; kunci.shadow.bias = -.0006; kunci.shadow.normalBias = .02;
  tepi.position.set(-5, 3, -4); tepi2.position.set(5, 3, -4); depan.position.set(0, 2.6, 6); kue.add(kunci, kunci.target); sc.add(hemi, tepi, tepi2, depan);
  const titikA = new T.PointLight(0xff9a42, 0, 8, 1.5), titikB = titikA.clone(); titikA.position.set(-.5, H + 1.45, .35); titikB.position.set(.5, H + 1.45, .35); kue.add(titikA, titikB);
  const aura = new T.Sprite(new T.SpriteMaterial({ map: bulatT, color: 0xff8a3a, blending: T.AdditiveBlending, depthWrite: false, transparent: true })); aura.scale.setScalar(11); aura.position.set(0, H + .9, -2.6); aura.renderOrder = -2; sc.add(aura);

  /* ---- partikel: angin, percikan, asap ---- */
  const NP = 260, P = Array.from({ length: NP }, () => ({ u: 1, m: 1 })), pg = new T.BufferGeometry(), aP = new Float32Array(NP * 3), aC = new Float32Array(NP * 4), aS = new Float32Array(NP * 3); let ip = 0;
  pg.setAttribute("position", new T.BufferAttribute(aP, 3)); pg.setAttribute("aC", new T.BufferAttribute(aC, 4)); pg.setAttribute("aS", new T.BufferAttribute(aS, 3));
  const pU = { uK: { value: 1 } };
  const titik = new T.Points(pg, new T.ShaderMaterial({ uniforms: pU, transparent: true, depthWrite: false, blending: T.CustomBlending, blendSrc: T.OneFactor, blendDst: T.OneMinusSrcAlphaFactor,
    vertexShader: `attribute vec4 aC;attribute vec3 aS;varying vec4 c;varying vec2 k;uniform float uK;void main(){c=aC;k=aS.yz;vec4 m=modelViewMatrix*vec4(position,1.);gl_Position=projectionMatrix*m;gl_PointSize=min(400.,aS.x*uK/-m.z);}`,
    fragmentShader: `precision highp float;varying vec4 c;varying vec2 k;void main(){vec2 q=gl_PointCoord-.5;q.y=-q.y;float a;if(k.y>.5){q=vec2(q.x*.94+q.y*.34,-q.x*.34+q.y*.94);a=exp(-q.x*q.x*26.-q.y*q.y*900.)*smoothstep(.5,.3,abs(q.x));}else a=smoothstep(.5,.0,length(q));a*=c.a;gl_FragColor=vec4(c.rgb*a,a*k.x);}` })); titik.frustumCulled = false; titik.renderOrder = 6; sc.add(titik);
  const lahir = o => { P[ip] = { u: 0, ...o }; ip = (ip + 1) % NP; };
  const dunia = new T.Vector3();

  /* ---- ukuran & kamera ---- */
  let lebar = 0, tinggi = 0, mutu = 2, rata = 16, hitung = 0;
  function ukur() {
    const w = innerWidth, h = innerHeight; if (w === lebar && h === tinggi) return; lebar = w; tinggi = h;
    re.setPixelRatio(Math.min(mutu, devicePixelRatio || 1)); re.setSize(w, h, false); cam.aspect = w / h;
    const tg = Math.tan(cam.fov * Math.PI / 360), d = Math.max(4.75 / 2 / (tg * cam.aspect), 7.6 / 2 / tg), e = .3, yT = .92; cam.position.set(0, yT + d * Math.sin(e), d * Math.cos(e)); cam.lookAt(0, yT, 0); cam.updateProjectionMatrix();
    pU.uK.value = h * re.getPixelRatio() / (2 * tg);
  }

  let pesta = 0, target = 0, putar = 0, putarT = 0, seret = null, T0 = 0, terang = 0, sisaAngin = 0;
  const api = {
    /* hidup: 0..1 per lilin, k: kuat tiupan 0..1 */
    update(ms, dt, hidup, k) {
      if (ms) { rata += (dt * 1000 - rata) * .06; if (++hitung > 60 && rata > 30 && mutu > 1.15) { mutu = Math.max(1.15, Math.min(mutu, devicePixelRatio || 1) * .75); hitung = 0; rata = 18; lebar = 0; } } ukur(); const t = ms / 1000; T0 = t; pesta += (target - pesta) * Math.min(1, dt * 3);
      let jml = 0;
      lilin.forEach((l, i) => {
        // api seperti pegas: makin kencang tiupan makin rebah dan bergetar, lalu balik berayun
        const gusar = k * (.22 * Math.sin(t * 27 * l.k + i * 2) + .16 * Math.sin(t * 43 + i)), sasaran = k * 1.45 * (.88 + .12 * l.k) + gusar + .05 * Math.sin(t * 1.9 + i * 1.3);
        for (let q = 0, n = Math.ceil(dt / .017), h = dt / n; q < n; q++) { l.vw += ((sasaran - l.w) * 150 - l.vw * 11) * h; l.w = jepit(l.w + l.vw * h, -1.2, 1.75); }
        const a = hidup[i], u = apiU[i], ked = 1 + .05 * Math.sin(t * 11 * l.k + i * 3) + .04 * Math.sin(t * 23 + i);
        u.uL.value = a * ked; u.uW.value = l.w; u.uP.value += (k - u.uP.value) * Math.min(1, dt * 14); u.t.value = t; jml += a;
        l.gl.material.opacity = .62 * a * ked * (1 - .35 * k); l.gl.scale.setScalar((1.5 + .5 * a) * (1 - .15 * k)); l.gl.position.x = l.sumbu.x - l.g.position.x + Math.sin(l.w) * .22;
        l.m.emissiveIntensity = a * ked * (l.m.map ? .16 : .2);
        if (l.hidup > .05 && a <= .001) { l.asap = 1.5; l.bk = 1; for (let j = 0; j < 9; j++) this.percik(l, .8 + k); } l.hidup = a;
        l.bk = Math.max(0, (l.bk || 0) - dt * .5); l.bara.material.opacity = l.bk;
        if (l.asap > 0) { l.asap -= dt; if (Math.random() < dt * 26) { dunia.copy(l.sumbu).applyMatrix4(kue.matrixWorld); lahir({ m: 1.5 + Math.random() * .7, x: dunia.x, y: dunia.y, z: dunia.z, vx: .08 + k * 1.6 + (Math.random() - .5) * .16, vy: .62 + Math.random() * .3, vz: -k * .8, s0: .1, s1: .62, a: .2, c: [.80, .77, .84], o: 1, g: 0, st: 0, ay: Math.random() * 6 }); } }
        if (a > .1 && k > .12 && Math.random() < dt * k * k * 26) this.percik(l, k);
      });
      // garis hembusan napas, jumlah & kecepatannya ikut kuat tiupan
      sisaAngin += dt * k * 95; while (sisaAngin > 1) { sisaAngin--; const v = 3.5 + 7 * k; lahir({ m: .75 - .25 * k, x: -3 + Math.random() * 2, y: H + .1 + Math.random() * 1.9 - .9, z: 1.6 + Math.random(), vx: v * .8, vy: v * .2, vz: -v * .42, s0: .7 + .9 * k, s1: 1.4 + 1.2 * k, a: .16 + .34 * k, c: [.92, .95, 1], o: 0, g: 0, st: 1 }); }
      for (let i = 0; i < NP; i++) {
        const p = P[i]; p.u += dt; if (p.u >= p.m) { aC[i * 4 + 3] = 0; aS[i * 3] = 0; continue; } const f = p.u / p.m;
        if (p.ay !== undefined) p.vx += Math.sin(p.u * 4 + p.ay) * dt * .5; p.vx *= 1 - dt * (p.st ? .3 : .9); p.vy -= p.g * dt; p.x += p.vx * dt; p.y += p.vy * dt; p.z += p.vz * dt;
        aP[i * 3] = p.x; aP[i * 3 + 1] = p.y; aP[i * 3 + 2] = p.z; aC[i * 4] = p.c[0]; aC[i * 4 + 1] = p.c[1]; aC[i * 4 + 2] = p.c[2]; aC[i * 4 + 3] = p.a * Math.min(1, f * 6) * (1 - f) * 1.2; aS[i * 3] = lerp(p.s0, p.s1, f); aS[i * 3 + 1] = p.o; aS[i * 3 + 2] = p.st;
      }
      pg.attributes.position.needsUpdate = pg.attributes.aC.needsUpdate = pg.attributes.aS.needsUpdate = true;
      const g = jml / 6; terang += (g - terang) * Math.min(1, dt * 9); const kd = 1 + .07 * Math.sin(t * 13) + .05 * Math.sin(t * 29) + k * .18 * Math.sin(t * 47);
      titikA.intensity = titikB.intensity = 5.2 * terang * kd; titikA.position.x = -.5 + k * .3; titikB.position.x = .5 + k * .3; depan.intensity = 2.1 * terang * kd; aura.material.opacity = .5 * terang * kd * (1 - pesta);
      hemi.intensity = lerp(.32 + .4 * terang, 1.2, pesta); kunci.intensity = lerp(.18 + .3 * terang, 2.7, pesta); tepi.intensity = lerp(1.2, .8, pesta); tepi2.intensity = lerp(1, .5, pesta); sc.environmentIntensity = lerp(.16 + .3 * terang, .85, pesta); lantai.material.opacity = lerp(.6, .4, pesta);
      if (seret === null) putarT *= 1 - dt * .8; putar += (putarT - putar) * Math.min(1, dt * 9);
      kue.rotation.y = putar + Math.sin(t * .55) * .13 * (1 - pesta) + Math.sin(t * 1.5) * .34 * pesta; const l = Math.abs(Math.sin(t * 4.2)) * pesta; kue.position.y = l * .16; kue.scale.set(1 + (.5 - l) * .035 * pesta, 1 - (.5 - l) * .05 * pesta, 1 + (.5 - l) * .035 * pesta);
      kue.updateMatrixWorld(); gig.uInv.value.copy(kue.matrixWorld).invert(); re.render(sc, cam);
    },
    mutu: () => [mutu, rata | 0], percik(l, k) { dunia.copy(l.sumbu).applyMatrix4(kue.matrixWorld); const v = 1.2 + 3.4 * k; lahir({ m: .35 + Math.random() * .45, x: dunia.x + Math.sin(l.w) * .2, y: dunia.y + .1 + Math.random() * .14, z: dunia.z, vx: v * (.6 + Math.random() * .6), vy: .4 + Math.random() * 1.5, vz: -v * .3, s0: .075, s1: .02, a: 1, c: [1, .55 + Math.random() * .3, .16], o: 0, g: 2.2, st: 0 }); },
    pesta() { target = 1; },
    gigit(x, y) {
      if (gig.uN.value >= GMAX) return false; const r = new T.Raycaster(); r.setFromCamera(new T.Vector2(x / innerWidth * 2 - 1, 1 - y / innerHeight * 2), cam); const h = r.intersectObjects([badan, ganache], false)[0]; if (!h) return false;
      const p = kue.worldToLocal(h.point.clone()), rr = .4 + Math.random() * .07, n = gig.uN.value; gig.uB.value[n].set(p.x, p.y, p.z, rr); gig.uN.value = n + 1;
      const m = new T.Mesh(new T.SphereGeometry(rr, 40, 28), mIsi); m.position.copy(p); kue.add(m); return true;
    },
    seret(dx) { seret = 1; putarT = jepit(putarT + dx * .009, -1.3, 1.3); }, lepas() { seret = null; }
  };
  const mIsi = potong(new T.MeshStandardMaterial({ color: 0xffffff, roughness: .95, side: T.BackSide }), true);
  // pemanasan supaya tidak tersendat saat adegan dibuka
  ukur(); const cadangan = new T.Mesh(new T.SphereGeometry(.01), mIsi); cadangan.position.y = -5; kue.add(cadangan); re.shadowMap.needsUpdate = true; api.update(0, .016, [1, 1, 1, 1, 1, 1], 0); lilin.forEach(l => { l.hidup = 0; });
  return api;
}
