import * as THREE from 'three'
import { City, type P2 } from './map'
import { patch } from './glsl'

const GROUND = /* glsl */ `
vec2 w=vWPos.xz, muv=(w+uExtent)/(2.*uExtent); vec4 m=texture2D(uMask,muv);
float n2=fbm(w*1.3+40.), fine=hash21(floor(w*7.));
// yard paving: worn slabs
vec2 sl=w/vec2(1.1,.75); sl.x+=mod(floor(sl.y),2.)*.5; vec2 sf=fract(sl); float gap=step(sf.x,.07)+step(sf.y,.09);
vec3 col=mix(vec3(.085,.08,.072),vec3(.12,.112,.1),hash21(floor(sl)))*(1.-.45*min(gap,1.));
if(m.g>.5){ // cobbles
  vec2 c=(w+vec2(vnoise(w*.2),vnoise(w*.2+9.))*1.5)*vec2(1.9,2.5); c.x+=mod(floor(c.y),2.)*.5; vec2 f=fract(c)-.5; float id=hash21(floor(c));
  col=mix(vec3(.066,.063,.06),vec3(.115,.106,.094),id)*(1.-.42*smoothstep(.32,.5,max(abs(f.x),abs(f.y)))); }
if(m.r>.5){ // cracked asphalt
  float cr=abs(vnoise(w*.55+vnoise(w*1.7)*1.4)-.5); col=vec3(.05,.052,.058)*(.8+.4*fine); if(cr<.016+.02*uDecay) col*=.4;
  if(fbm(w*.4+90.)>.74-.12*uDecay) col=vec3(.075,.066,.055)*(.8+.4*fine); }
float kerb=max(m.r,m.g); if(kerb>.32&&kerb<.5) col=vec3(.17,.165,.15);
// plants and soil take over: first green areas, then cracks, wall edges and roads
float green=greenAt(w);
if(green>.42){ col=mix(vec3(.05,.042,.03),vec3(.07,.06,.04),fine); }
if(green>.52){ col=mix(vec3(.03,.042,.018),vec3(.058,.07,.028),n2*.7+fine*.4); }
if(green>.95){ col=mix(vec3(.022,.036,.015),vec3(.045,.06,.022),n2*.6+fine*.5); }
float litter=hash21(floor(w*5.)+9.); if(litter>.985) col=mix(col,vec3(.13,.07,.03),uOver);
if(green>.52) col=mix(mix(vec3(.05,.042,.024),vec3(.105,.085,.045),n2*.6+fine*.5),col*mix(1.,1.2,uFresh),uGrass); // dry grass outside the growing season
float fall=fbm(w*.5+60.)+m.a*.25+(uLitter-1.)*.9; if(fall>.42+.35*hash21(floor(w*5.5))) col=mix(vec3(.10,.045,.016),vec3(.19,.11,.03),hash21(floor(w*5.5)+3.))*mix(.45,1.,uAutumn);
float under=smoothstep(.05,-.6,vWPos.y-uLevel); col=mix(col,vec3(.03,.034,.026),under);
float puddle=smoothstep(.5,.62,fbm(w*.33+17.)+uWet*.16-.04)*uWet*(1.-smoothstep(.4,.6,green));
col*=1.-.42*uWet; col=mix(col,uSky*.22+col*.3,puddle*.85);
col*=1.-.55*m.a;
float trodden=1.-.16*m.r-.1*m.g; bool snowy=snowAt(w,trodden)>.5&&under<.1; if(snowy){ col=snowColour(w)*(1.-.3*m.a); puddle=0.; }
// Indoors the ground is the floor of a room.
vec4 room=texture2D(uRoom,muv), cellv=texelFetch(uRoom,ivec2(muv*vec2(textureSize(uRoom,0))),0); float indoors=step(.22,room.r);
if(indoors>.5){ float ty=cellv.r; vec2 e=vec2(cos(cellv.g*6.28),sin(cellv.g*6.28)), p=vec2(dot(w,e),dot(w,vec2(-e.y,e.x)));
  if(ty<.55){ p.y+=hash21(vec2(floor(p.x/.24),cellv.g))*3.; vec2 b=vec2(p.x/.24,p.y/2.2); col=mix(vec3(.075,.045,.026),vec3(.135,.085,.05),hash21(floor(b)))*(fract(b.x)<.14||fract(b.y)<.02?.45:1.); if(hash21(floor(b)+4.)<.07*uDecay) col=vec3(.018,.014,.011); }
  else if(ty<.85){ vec2 b=p/.55; bool dk=mod(floor(b.x)+floor(b.y),2.)<.5; col=(dk?vec3(.07,.072,.07):vec3(.16,.15,.13))*(.75+.4*hash21(floor(b)))*(fract(b.x)<.09||fract(b.y)<.09?.55:1.); }
  else { col=mix(vec3(.07,.068,.064),vec3(.115,.11,.1),n2)*(.85+.25*fine); vec2 b=p/4.; if(min(fract(b.x),fract(b.y))<.02) col*=.5; }
  float dirt=fbm(w*.9+cellv.g*30.); if(dirt>.62-.16*uDecay) col=mix(vec3(.055,.046,.036),vec3(.085,.074,.06),fine); if(dirt>.8-.14*uOver) col=vec3(.03,.044,.02);
  col*=1.55; puddle=0.; snowy=false; float hole=fbm(w*.21+cellv.g*90.); if(cellv.b>.3&&hole>1.02-(cellv.b>.8?.42:.36)*uDecay){ if(snowAt(w,1.)>.5) col=snowColour(w); else { col*=1.-.4*uWet; if(fine>.4) col=mix(col,vec3(.035,.055,.02),uOver); } } else col*=1.+.35*uWet; }
if(uArt>.5&&indoors>.5){ float ty=cellv.r; vec2 e=vec2(cos(cellv.g*6.28),sin(cellv.g*6.28)), p=vec2(dot(w,e),dot(w,vec2(-e.y,e.x)));
  col=ty<.55?vec3(.115,.071,.041)*ink(10.,p,1.):ty<.85?vec3(.12,.115,.102)*ink(14.,p,1.):vec3(.1,.097,.09)*ink(9.,p,.7);
  float dirt=fbm(w*.6+cellv.g*30.); if(dirt>.62-.16*uDecay) col*=.72; if(dirt>.8-.14*uOver) col=vec3(.04,.058,.026)*ink(6.,w,.6);
  col*=1.5; float hole=fbm(w*.21+cellv.g*90.); if(cellv.b>.3&&hole>1.02-(cellv.b>.8?.42:.36)*uDecay){ if(snowAt(w,1.)>.5) col=snowColour(w); else { col*=1.-.4*uWet; if(vnoise(w*1.7)>.55) col=mix(col,vec3(.045,.07,.026),uOver); } } else col*=1.+.35*uWet;
} else if(uArt>.5){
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
  if(snowy){ col=snowColour(w)*(1.-.3*steps(m.a,3.)); puddle=0.; } else if(snowAt(w+.18,trodden)>.5&&under<.1) col*=.7;
}
diffuseColor.rgb=col;
`
const GROUND_NORMAL = /* glsl */ `
{ vec2 q=vWPos.xz; float e=.12; float a=fbm(q*2.5); vec2 g=(uArt>.5?puddle:1.)*vec2(fbm((q+vec2(e,0))*2.5)-a,fbm((q+vec2(0,e))*2.5)-a)*(1.-puddle)*1.6;
  // rings from raindrops on standing water
  vec2 cell=floor(q*2.2), f=fract(q*2.2)-.5; float t=fract(uTime*1.3+hash21(cell)*7.); vec2 o=(hash22(cell+floor(uTime*1.3+hash21(cell)*7.))-.5)*.4;
  float d=length(f-o); g+=normalize(f-o+1e-4)*smoothstep(.07,.0,abs(d-t*.45))*(1.-t)*puddle*uRain*.9;
  if(uArt>.5&&puddle>.5) totalEmissiveRadiance+=mirrored(vWPos,g*.5+.05*sin(vWPos.zx*5.+floor(uTime*8.)*.7)*(.3+uWind))*1.6;
  normal=normalize((viewMatrix*vec4(normalize(vec3(-g.x,1.,-g.y)),0.)).xyz); }
`
const WATER = /* glsl */ `
vec2 w=vWPos.xz; float bed=texture2D(uHeight,(w+uExtent)/(2.*uExtent)).r; float depth=uLevel-bed; if(depth<.0) discard;
float wob=vnoise(w*.9+uTime*.35)*.5+vnoise(w*2.1-uTime*.5)*.5;
vec3 col=mix(vec3(.035,.05,.042),vec3(.012,.024,.03),smoothstep(0.,1.6,depth)); col=mix(col,uSky*.35,.25+.45*smoothstep(.45,.75,wob));
float algae=smoothstep(.56,.6,fbm(w*.28+uTime*.01)+uOver*.12-.05*smoothstep(1.,3.,depth))*step(hash21(floor(w*6.)),.8); col=mix(col,vec3(.045,.075,.02),algae);
if(depth<.05+.05*wob) col=vec3(.1,.11,.1);
// ice spreads from the shallows, with cracks and open leads in deep water
float ice=step(.0,uIce*1.5-.25-smoothstep(.2,4.5,depth)*.55-fbm(w*.09+5.)*.5); float alpha=mix(.5,.95,smoothstep(0.,1.1,depth));
if(ice>.5){ float cr=abs(vnoise(w*.35+vnoise(w*1.1)*1.2)-.5), cr2=abs(vnoise(w*.8+31.)-.5); col=mix(vec3(.075,.105,.12),vec3(.13,.165,.18),fbm(w*.6)); if(cr<.014) col=vec3(.24,.28,.3); else if(cr2<.01) col=vec3(.04,.06,.07); if(snowAt(w,.52)>.5) col=snowColour(w)*.92; alpha=.97; }
if(uArt>.5){ if(ice<.5){ float band=steps(wob,4.); col=mix(vec3(.034,.05,.048),vec3(.014,.027,.036),steps(smoothstep(0.,1.6,depth),3.)); col=mix(col,uSky*.35,band>.7?.6:band>.45?.36:.22); if(fbm(w*.28+uTime*.01)+uOver*.12-.05*smoothstep(1.,3.,depth)>.64) col=vec3(.05,.08,.024)*ink(12.,w,.35); if(depth<.06+.05*wob) col=vec3(.12,.13,.12); } }
diffuseColor=vec4(col,alpha);
`
const WATER_NORMAL = /* glsl */ `
{ vec2 q=vWPos.xz; float t=(uArt>.5?floor(uTime*10.)/10.:uTime)*(.5+uWind); float e=.15;
  #define WV(p) (vnoise((p)*1.1+vec2(t,t*.4))+vnoise((p)*2.9-vec2(t*.7,t))*.5)
  float a=WV(q); vec2 g=vec2(WV(q+vec2(e,0))-a,WV(q+vec2(0,e))-a)*(1.1+uWind)*(1.-.93*ice); if(uArt>.5&&ice<.5) totalEmissiveRadiance+=mirrored(vWPos,g*.25);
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
    cut: false, late: 'if(indoors>.5) outgoingLight*=sight(vWPos.xz);', colour: GROUND, ambient: 'if(indoors>.5) irradiance=irradiance*1.55+vec3(.075,.08,.095)*uIndoor;', normal: GROUND_NORMAL, specular: 'specularStrength=snowy?.03:indoors>.5?0.:uWet*(uArt>.5?.12*puddle:.10+.9*puddle); if(uArt>.5&&snowy) specularStrength=0.;',
  })
  const N = 8
  for (let i = 0; i < N; i++) for (let j = 0; j < N; j++) {
    const g = new THREE.PlaneGeometry(W / N, H / N, 52, 44).rotateX(-Math.PI / 2).translate(-city.hx + (W / N) * (i + 0.5), 0, -city.hz + (H / N) * (j + 0.5))
    const p = g.attributes.position
    for (let k = 0; k < p.count; k++) p.setY(k, city.height(p.getX(k), p.getZ(k)))
    const m = new THREE.Mesh(g, mat); m.receiveShadow = true; group.add(m)
  }
  const water = new THREE.Mesh(new THREE.PlaneGeometry(W, H).rotateX(-Math.PI / 2), patch(new THREE.MeshPhongMaterial({ color: 0xffffff, specular: 0xaab8c4, shininess: 90, transparent: true }), { cut: false, colour: WATER, normal: WATER_NORMAL, specular: 'specularStrength=mix(1.,.25,ice)*(uArt>.5?.2:1.);' }))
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
