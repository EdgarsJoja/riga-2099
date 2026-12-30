import * as THREE from 'three'
import { City, type P2 } from './map'
import { patch } from './glsl'

const GROUND = /* glsl */ `
vec2 w=vWPos.xz, muv=(w+uExtent)/(2.*uExtent); vec4 m=texture2D(uMask,muv);
float green=greenAt(w), kerb=max(m.r,m.g); vec3 col; // how far plants and soil have taken over
float fall=fbm(w*.5+60.)+m.a*.25+(uLitter-1.)*.9;
float under=smoothstep(.05,-.6,vWPos.y-uLevel);
float puddle=smoothstep(.5,.62,fbm(w*.33+17.)+uWet*.16-.04)*uWet*(1.-smoothstep(.4,.6,green));
float trodden=1.-.16*m.r-.1*m.g; bool snowy=snowAt(w,trodden)>.5&&under<.1; if(snowy) puddle=0.;
// Indoors the ground is the floor of a room.
vec4 room=texture2D(uRoom,muv), cellv=texelFetch(uRoom,ivec2(muv*vec2(textureSize(uRoom,0))),0); float indoors=step(.22,room.r);
if(indoors>.5){ float ty=cellv.r; vec2 e=vec2(cos(cellv.g*6.28),sin(cellv.g*6.28)), p=vec2(dot(w,e),dot(w,vec2(-e.y,e.x)));
  col=ty<.55?vec3(.115,.071,.041)*ink(10.,p,1.):ty<.85?vec3(.12,.115,.102)*ink(14.,p,1.):vec3(.1,.097,.09)*ink(9.,p,.7);
  float dirt=fbm(w*.6+cellv.g*30.); if(dirt>.62-.16*uDecay) col*=.72; if(dirt>.8-.14*uOver) col=vec3(.04,.058,.026)*ink(6.,w,.6);
  col*=1.5; float hole=fbm(w*.21+cellv.g*90.); if(cellv.b>.3&&hole>1.02-(cellv.b>.8?.42:.36)*uDecay){ if(snowAt(w,1.)>.5) col=snowColour(w); else { col*=1.-.4*uWet; if(vnoise(w*1.7)>.55) col=mix(col,vec3(.045,.07,.026),uOver); } } else col*=1.+.35*uWet;
  puddle=0.; snowy=false;
} else {
  float detail=smoothstep(.42,.66,fbm(w*.3+21.)), tone=.92+.08*steps(vnoise(w*.13+3.)*2.,2.), g2=smoothstep(.45,.55,vnoise(w*.5+8.));
  col=vec3(.103,.1,.093)*ink(11.,w,.15+.7*detail);
  if(m.g>.5) col=vec3(.102,.099,.094)*ink(4.,w,.12+.8*detail);
  if(m.r>.5){ col=vec3(.062,.066,.076)*ink(5.,w,.2+.6*detail); float hole=fbm(w*.28+90.); if(hole>.7-.12*uDecay) col=vec3(.078,.069,.057)*ink(7.,w,.6); else if(hole>.685-.12*uDecay) col*=.6; }
  if(kerb>.32&&kerb<.5) col=vec3(.17,.165,.15); col*=tone;
  if(green>.40) col*=.7;
  if(green>.44) col=vec3(.072,.058,.04)*ink(7.,w,.5);
  if(green>.55){ vec3 fresh=mix(vec3(.046,.066,.026),vec3(.062,.084,.03),g2)*(green>.95?vec3(.8,.92,.85):vec3(1.))*mix(1.,1.2,uFresh), dry=mix(vec3(.082,.066,.036),vec3(.105,.086,.046),g2); col=mix(dry,fresh,uGrass)*ink(6.,w,.25+.5*g2); }
  if(fall>.5+.3*vnoise(w*1.4)) col=mix(vec3(.12,.055,.02),vec3(.185,.1,.028),step(.5,vnoise(w*.9+3.)))*ink(12.,w,.75)*mix(.5,1.,uAutumn);
  col=mix(col,vec3(.03,.034,.026),steps(under,3.)); col*=1.-.36*uWet; puddle=smoothstep(.45,.5,puddle);
  if(puddle>.5) col=uSky*.2+col*.3; col*=1.-.55*steps(m.a,3.);
  if(snowy){ col=snowColour(w)*(1.-.3*steps(m.a,3.)); float trail=worn(w).a; if(trail>.45) col*=vec3(.615,.672,.745); else if(trail>.12) col*=1.12; // trodden, with a raised edge
    float blow=vnoise(vec2(dot(w-uDrift*2.2,vec2(.92,.39))*.22,dot(w,vec2(-.39,.92))*1.7)); if(blow>.7&&gustAt(w)>.3&&uSnow>.3&&trail<.3) col*=1.2; } else { if(snowAt(w+.18,trodden)>.5&&under<.1) col*=.7; if(green>.55&&gustAt(w)>.5) col*=1.14; col=mix(col,vec3(.2,.23,.26),min(1.,drops(w)*(green>.55?.35:.8)+(puddle>.5?rings(w):0.))); }
}
diffuseColor.rgb=col;
`
const GROUND_NORMAL = /* glsl */ `
{ vec2 q=vWPos.xz; vec2 g=vec2(0.);
  // rings from raindrops on standing water
  vec2 cell=floor(q*2.2), f=fract(q*2.2)-.5; float t=fract(uTime*1.3+hash21(cell)*7.); vec2 o=(hash22(cell+floor(uTime*1.3+hash21(cell)*7.))-.5)*.4;
  float d=length(f-o); g+=normalize(f-o+1e-4)*smoothstep(.07,.0,abs(d-t*.45))*(1.-t)*puddle*uRain*.9;
  if(puddle>.5) totalEmissiveRadiance+=mirrored(vWPos,g*.5+.05*sin(vWPos.zx*5.+floor(uTime*8.)*.7)*(.3+uWind))*1.6;
  normal=normalize((viewMatrix*vec4(normalize(vec3(-g.x,1.,-g.y)),0.)).xyz); }
`
const WATER = /* glsl */ `
vec2 w=vWPos.xz; float bed=texture2D(uHeight,(w+uExtent)/(2.*uExtent)).r; float depth=uLevel-bed; if(depth<.0) discard;
float wob=vnoise(w*.9+uTime*.35)*.5+vnoise(w*2.1-uTime*.5)*.5;
vec3 col;
// ice spreads from the shallows, with cracks and open leads in deep water
float ice=step(.0,uIce*1.5-.25-smoothstep(.2,4.5,depth)*.55-fbm(w*.09+5.)*.5); float alpha=mix(.5,.95,smoothstep(0.,1.1,depth));
if(ice>.5){ float cr=abs(vnoise(w*.35+vnoise(w*1.1)*1.2)-.5), cr2=abs(vnoise(w*.8+31.)-.5); col=mix(vec3(.075,.105,.12),vec3(.13,.165,.18),fbm(w*.6)); if(cr<.014) col=vec3(.24,.28,.3); else if(cr2<.01) col=vec3(.04,.06,.07); if(snowAt(w,.52)>.5) col=snowColour(w)*.92; alpha=.97; }
if(ice<.5){ float band=steps(wob,4.); col=mix(vec3(.034,.05,.048),vec3(.014,.027,.036),steps(smoothstep(0.,1.6,depth),3.)); col=mix(col,uSky*.35,band>.7?.6:band>.45?.36:.22); if(fbm(w*.28+uTime*.01)+uOver*.12-.05*smoothstep(1.,3.,depth)>.64) col=vec3(.05,.08,.024)*ink(12.,w,.35); if(depth<.06+.05*wob) col=vec3(.12,.13,.12); }
if(ice<.5) col=mix(col,uSky*.7+.06,min(1.,rings(w)+drops(w)*.6));
diffuseColor=vec4(col,alpha);
`
const WATER_NORMAL = /* glsl */ `
{ vec2 q=vWPos.xz; float t=floor(uTime*10.)/10.*(.5+uWind); float e=.15;
  #define WV(p) (vnoise((p)*1.1+vec2(t,t*.4))+vnoise((p)*2.9-vec2(t*.7,t))*.5)
  float a=WV(q); vec2 g=vec2(WV(q+vec2(e,0))-a,WV(q+vec2(0,e))-a)*(.3+.35*uWind)*(1.-.93*ice); if(ice<.5) totalEmissiveRadiance+=mirrored(vWPos,g*.25);
  normal=normalize((viewMatrix*vec4(normalize(vec3(-g.x,1.,-g.y)),0.)).xyz); }
`

/** A flat strip that follows the ground, used for tram rails. */
function ribbon(city: City, pts: P2[], off: number, width: number, lift: number, out: number[]) {
  for (let i = 1; i < pts.length; i++) {
    const [a, b] = [pts[i - 1], pts[i]], len = Math.hypot(b[0] - a[0], b[1] - a[1]), n = Math.ceil(len / 3)
    if (len < 0.01) continue
    const nx = -(b[1] - a[1]) / len, nz = (b[0] - a[0]) / len
    for (let k = 0; k < n; k++) {
      const at = (t: number, s: number) => { const x = a[0] + (b[0] - a[0]) * t + nx * (off + s), z = a[1] + (b[1] - a[1]) * t + nz * (off + s); return [x, city.height(x, z) + lift, z] }
      if (Math.abs(a[0] + (b[0] - a[0]) * (k / n)) > city.hx || Math.abs(a[1] + (b[1] - a[1]) * (k / n)) > city.hz) continue
      const p = at(k / n, -width / 2), q = at((k + 1) / n, -width / 2), r = at((k + 1) / n, width / 2), s = at(k / n, width / 2)
      out.push(...p, ...r, ...q, ...p, ...s, ...r)
    }
  }
}

export function createGround(city: City) {
  const group = new THREE.Group(), W = city.hx * 2, H = city.hz * 2
  const mat = patch(new THREE.MeshPhongMaterial({ color: 0xffffff, specular: 0x9aa4b0, shininess: 45 }), {
    cut: false, late: 'if(indoors>.5) outgoingLight*=sight(vWPos.xz);', colour: GROUND, ambient: 'if(indoors>.5) irradiance=irradiance*1.55+vec3(.075,.08,.095)*uIndoor;', normal: GROUND_NORMAL, specular: 'specularStrength=snowy||indoors>.5?0.:uWet*.12*puddle;',
  })
  const N = 8
  for (let i = 0; i < N; i++) for (let j = 0; j < N; j++) {
    const g = new THREE.PlaneGeometry(W / N, H / N, 52, 44).rotateX(-Math.PI / 2).translate(-city.hx + (W / N) * (i + 0.5), 0, -city.hz + (H / N) * (j + 0.5))
    const p = g.attributes.position
    for (let k = 0; k < p.count; k++) p.setY(k, city.height(p.getX(k), p.getZ(k)))
    const m = new THREE.Mesh(g, mat); m.receiveShadow = true; group.add(m)
  }
  const water = new THREE.Mesh(new THREE.PlaneGeometry(W, H).rotateX(-Math.PI / 2), patch(new THREE.MeshPhongMaterial({ color: 0xffffff, specular: 0xaab8c4, shininess: 90, transparent: true }), { cut: false, colour: WATER, normal: WATER_NORMAL, specular: 'specularStrength=mix(1.,.25,ice)*.2;' }))
  water.receiveShadow = true; group.add(water)

  const v: number[] = []
  for (const r of city.d.rails) for (const o of [-0.76, 0.76]) ribbon(city, r, o, 0.14, 0.05, v)
  const ties: number[] = []
  for (const r of city.d.railways ?? []) {
    for (const o of [-0.76, 0.76]) ribbon(city, r, o, 0.13, 0.14, v)
    for (let i = 1; i < r.length; i++) {
      const [a, b] = [r[i - 1], r[i]], len = Math.hypot(b[0] - a[0], b[1] - a[1]), dx = (b[0] - a[0]) / len, dz = (b[1] - a[1]) / len
      for (let t = 0; t < len; t += 0.8) { const x = a[0] + dx * t, z = a[1] + dz * t; if (Math.abs(x) < city.hx - 2 && Math.abs(z) < city.hz - 2) ribbon(city, [[x + dz * 1.3, z - dx * 1.3], [x - dz * 1.3, z + dx * 1.3]], 0, 0.26, 0.07, ties) }
    }
  }
  if (ties.length) { const tg = new THREE.BufferGeometry(); tg.setAttribute('position', new THREE.Float32BufferAttribute(ties, 3)); tg.computeVertexNormals(); const m = new THREE.Mesh(tg, new THREE.MeshLambertMaterial({ color: 0x3a332c, side: THREE.DoubleSide })); m.receiveShadow = true; group.add(m) }
  const rg = new THREE.BufferGeometry(); rg.setAttribute('position', new THREE.Float32BufferAttribute(v, 3)); rg.computeVertexNormals()
  const rails = new THREE.Mesh(rg, new THREE.MeshPhongMaterial({ color: 0x4a382e, specular: 0x887766, side: THREE.DoubleSide })); rails.receiveShadow = true; group.add(rails)
  return { group, water }
}
