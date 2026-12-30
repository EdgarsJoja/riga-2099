// Shared shader code. patch() adds world-space detail to the standard three.js materials,
// so all of it is lit and shadowed by the normal lighting code.
import * as THREE from 'three'

export const U = {
  uTime: { value: 0 }, uPlayer: { value: new THREE.Vector3() }, uCamH: { value: new THREE.Vector3(1, 0, 1) },
  uCut: { value: 0 }, uOver: { value: 0 }, uDecay: { value: 0 }, uWet: { value: 0 }, uRain: { value: 0 }, uWind: { value: 0 },
  uLevel: { value: 0 }, uSnow: { value: 0 }, uIce: { value: 0 }, uLeaves: { value: 1 }, uFresh: { value: 0 }, uAutumn: { value: 0 }, uGrass: { value: 1 }, uLitter: { value: 0 }, uSky: { value: new THREE.Color() }, uInside: { value: -1 }, uIn: { value: 0 }, uHide: { value: 0 }, uIndoor: { value: 1 }, uRays: { value: null as THREE.Texture | null }, uKnown: { value: null as THREE.Texture | null }, uKnownAt: { value: new THREE.Vector3() }, uRoom: { value: null as THREE.Texture | null }, uRoofs: { value: null as THREE.Texture | null },
  uDrift: { value: new THREE.Vector2() }, uFall: { value: 0 }, uMelt: { value: 0 }, uFrost: { value: 0 }, uSunny: { value: 0 }, uWear: { value: null as THREE.Texture | null }, uRings: { value: Array.from({ length: 8 }, () => new THREE.Vector4(0, 0, -99, 0)) },
  // Flashlights: position and brightness, then direction and reach. The player's own is the first.
  uTorch: { value: Array.from({ length: 4 }, () => new THREE.Vector4()) }, uTorchDir: { value: Array.from({ length: 4 }, () => new THREE.Vector4(1, 0, 0, 30)) },
  uSunMap: { value: null as THREE.Texture | null }, uSunMat: { value: new THREE.Matrix4() }, uSunCol: { value: new THREE.Vector3() },
  uSnap: { value: new THREE.Vector2() }, uTiles: { value: null as THREE.Texture | null }, uHearth: { value: Array.from({ length: 4 }, () => new THREE.Vector4(0, 0, -99, 0)) }, uGlow: { value: Array.from({ length: 5 }, () => new THREE.Vector4()) }, uGlowCol: { value: Array.from({ length: 5 }, () => new THREE.Vector3()) },
  uHeight: { value: null as THREE.Texture | null }, uMask: { value: null as THREE.Texture | null }, uExtent: { value: new THREE.Vector2() },
}

export const NOISE = /* glsl */ `
float hash21(vec2 p){ vec3 q=fract(vec3(p.xyx)*.1031); q+=dot(q,q.yzx+33.33); return fract((q.x+q.y)*q.z); }
vec2 hash22(vec2 p){ return vec2(hash21(p),hash21(p+71.7)); }
float vnoise(vec2 p){ vec2 i=floor(p),f=fract(p); f=f*f*(3.-2.*f);
  return mix(mix(hash21(i),hash21(i+vec2(1,0)),f.x),mix(hash21(i+vec2(0,1)),hash21(i+vec2(1,1)),f.x),f.y); }
float fbm(vec2 p){ return vnoise(p)*.55+vnoise(p*2.3+7.1)*.29+vnoise(p*5.1+3.7)*.16; }
float bayer4(vec2 p){ ivec2 i=ivec2(mod(p,4.)); int m[16]=int[16](0,8,2,10,12,4,14,6,3,11,1,9,15,7,13,5); return (float(m[i.y*4+i.x])+.5)/16.; }
`
export const UNIFORMS = /* glsl */ `
uniform float uTime,uCut,uOver,uDecay,uWet,uRain,uWind,uLevel,uSnow,uIce,uLeaves,uFresh,uAutumn,uGrass,uLitter,uInside,uIn,uHide,uIndoor; uniform vec3 uPlayer,uCamH,uSky,uKnownAt;
#ifndef ART_U
#define ART_U
uniform vec2 uSnap;
#endif
uniform vec4 uHearth[4],uRings[8],uGlow[5]; uniform vec2 uDrift; uniform sampler2D uWear; uniform vec3 uGlowCol[5]; uniform highp sampler2DArray uTiles;
uniform sampler2D uHeight,uMask,uRoom,uRays,uKnown; uniform vec2 uExtent;
`
/** Needs uPlayer, uGlow, uGlowCol, uTorch and uTorchDir. How much lamps, fires and flashlights light something small in the air. */
export const LIT = /* glsl */ `
float beam(int j,vec3 p){ vec4 T=uTorch[j]; if(T.w<.01) return 0.; vec3 d=p-T.xyz; float a=dot(d,uTorchDir[j].xyz); if(a<.1||a>uTorchDir[j].w) return 0.; return T.w*smoothstep(a*.56+.12,a*.36,length(d-uTorchDir[j].xyz*a))/(1.+a*a*.018); }
vec3 lit(vec3 p){ vec3 c=vec3(0.); for(int i=0;i<5;i++){ vec3 d=p-uGlow[i].xyz; c+=uGlowCol[i]*4./(1.+dot(d,d)*.35); } float b=0.; for(int j=0;j<4;j++) b+=beam(j,p); return c+vec3(1.,.93,.78)*b*1.1; }
`
export const SIGHT = /* glsl */ `
// 1 = in view, about a quarter = seen before, 0 = unexplored. For places indoors only.
float sight(vec2 p){ if(uHide<.5) return 1.; vec2 d=p-uPlayer.xz; float l=length(d), a=atan(d.y,d.x)/6.2831853*1024.; int i=int(floor(a)); 
  float r0=texelFetch(uRays,ivec2((i+2048)%1024,0),0).r, r1=texelFetch(uRays,ivec2((i+2049)%1024,0),0).r; float now=1.-smoothstep(.28,.42,l-mix(r0,r1,fract(a))); now*=1.-smoothstep(28.,33.,l);
  vec2 k=(p-uKnownAt.xy)*uKnownAt.z; float before=(k.x>0.&&k.y>0.&&k.x<1.&&k.y<1.)?smoothstep(.3,.7,texture2D(uKnown,k).r):0.; return max(now,before*.26); }
`
export const ART = /* glsl */ `
// A drawn tile (see art.ts). m is in metres; vis is how much of its detail shows, 0 to 1.
float ink(float tile,vec2 m,float vis){ vec4 t=texture(uTiles,vec3(m/4.,tile),-.4); return mix(1.,t.r*1.992,step(1.-vis,t.g+.004)); }
// Raindrops hitting a surface: a dot, then a small ring.
float drops(vec2 w){ if(uRain<.02) return 0.; vec2 q=w*2.4, c=floor(q); float t=uTime*2.3+hash21(c)*9., k=mod(floor(t),64.); if(hash21(c+k*1.37)>uRain*.38) return 0.; vec2 o=.5+(hash22(c+k*2.1)-.5)*.5; float a=fract(t), d=length(fract(q)-o); return a<.16?step(d,.15):a<.4?step(abs(d-.1-a*.6),.05)*.55:0.; }
// Spreading rings where somebody wades.
float rings(vec2 w){ float s=0.; for(int i=0;i<8;i++){ float t=uTime-uRings[i].z; if(t<0.||t>2.) continue; float d=length(w-uRings[i].xy); s+=(smoothstep(.13,.05,abs(d-t*1.5))+.6*smoothstep(.1,.04,abs(d-t*1.5+.45)))*(1.-t*.5)*uRings[i].w; } return s; }
vec4 worn(vec2 w){ vec2 o=abs(w-uPlayer.xz); return max(o.x,o.y)>31.?vec4(.5,.5,0.,0.):texture2D(uWear,w/64.); }
float gustAt(vec2 w){ return smoothstep(.52,.74,vnoise(w*.055-uDrift*.055))*smoothstep(.2,.7,uWind); }
float steps(float v,float n){ return floor(v*n+.5)/n; }
// Lamps and fires mirrored in still water, seen along the camera direction and bent by the ripples g.
vec3 mirrored(vec3 p,vec2 g){ vec3 v=vec3(viewMatrix[0][2],viewMatrix[1][2],viewMatrix[2][2]), r=normalize(vec3(-v.x-g.x,v.y,-v.z-g.y)), c=vec3(0.); for(int i=0;i<5;i++){ vec3 d=uGlow[i].xyz-p; float k=max(dot(d,r),0.); vec3 o=d-r*k; c+=uGlowCol[i]*exp(-dot(o,o)*1.6); } return c; }
`
export const PANE = /* glsl */ `
// Glass of a facade at u metres along and v metres up the wall. Must match the drawing code in buildings.ts.
bool paneAt(float k,float u,float v,float len,float H,float seed){
  if(k<.5){ if(v>H-.5||v<0.) return false; float bays=max(1.,floor(len/2.7)), fl=max(1.,floor(H/3.2)); vec2 cs=vec2(len/bays,H/fl), id=floor(vec2(u,v)/cs), f=fract(vec2(u,v)/cs)*cs; f.x-=cs.x*.5; return abs(f.x)<.55&&f.y>.95&&f.y<2.55&&hash21(id+floor(seed*977.))<=1.-.3*uDecay; }
  if(k<3.5||k>5.5||v<.3||v>H-.55) return false; float fl=max(1.,floor(H/3.7)), fh=H/fl, row=floor(v/fh), y=v-row*fh;
  if(k<4.5) return y>(row<.5?.35:1.)&&y<fh-.55&&u>.4&&u<len-.4;
  float cw=len/max(1.,floor(len/4.6)), x=fract(u/cw)*cw-cw*.5; return abs(x)<1.55&&y>.95&&y<fh-.5;
}
`
// How far nature has taken a spot: above 0.42 is soil, above 0.52 grass. Used by the ground and the grass.
export const GREEN = /* glsl */ `
vec3 snowColour(vec2 w){ return vec3(.43,.475,.54)*(vnoise(w*.45)>.62?1.12:1.); }
// 1 where snow lies. "hold" is how well the surface keeps it: 1 flat ground, 0 a wall.
float snowAt(vec2 w,float hold){ return step(.0,uSnow*1.45*hold-.12-fbm(w*.45+13.)*.75-.08*(1.-uSnow)); }

float greenAt(vec2 w){ vec4 m=texture2D(uMask,(w+uExtent)/(2.*uExtent)); return m.b*.6+fbm(w*.23)*1.5+m.a*.4-m.r*.2-m.g*.12+(uOver-1.)*.95+(fbm(w*1.3+40.)-.5)*.35; }
`
// Hide whatever stands between the camera and the player, above knee height. Shadows are unaffected.
const CUT = /* glsl */ `
if(uCut>0.05 && vWPos.y>uPlayer.y+1.0 && dot(vWPos.xz-uPlayer.xz,uCamH.xz)>.35){
  vec2 cd=(viewMatrix*vec4(vWPos-uPlayer-vec3(0,1,0),0.)).xy;
  if(length(cd)<uCut-bayer4(gl_FragCoord.xy)*2.) discard; }
`
type Patch = { attributes?: string; vertex?: string; assign?: string; varyings?: string; colour?: string; normal?: string; specular?: string; cut?: boolean; early?: string; ambient?: string; late?: string }

export function patch<T extends THREE.Material>(mat: T, p: Patch): T {
  mat.onBeforeCompile = (s) => {
    Object.assign(s.uniforms, U)
    const vary = `varying vec3 vWPos; ${p.varyings || ''}\n`
    s.vertexShader = UNIFORMS + NOISE + GREEN + vary + (p.attributes || '') + s.vertexShader.replace('#include <begin_vertex>', `#include <begin_vertex>
      ${p.vertex || ''}
      { vec4 wp4=vec4(transformed,1.);
      #ifdef USE_INSTANCING
        wp4=instanceMatrix*wp4;
      #endif
      vWPos=(modelMatrix*wp4).xyz; }
      ${p.assign || ''}`)
    s.fragmentShader = UNIFORMS + NOISE + GREEN + ART + PANE + SIGHT + vary + s.fragmentShader
      .replace('#include <color_fragment>', `#include <color_fragment>\n${p.early || ''}\n${p.cut === false ? '' : CUT}\n${p.colour || ''}`)
      .replace('#include <lights_fragment_end>', `${p.ambient ? `#if defined( RE_IndirectDiffuse )\n${p.ambient}\n#endif` : ''}\n#include <lights_fragment_end>`)
      .replace('#include <opaque_fragment>', `${p.late || ''}\n#include <opaque_fragment>`)
      .replace('#include <normal_fragment_begin>', `#include <normal_fragment_begin>\n${p.normal || ''}`)
      .replace('#include <specularmap_fragment>', `#include <specularmap_fragment>\n${p.specular || ''}`)
  }
  mat.customProgramCacheKey = () => JSON.stringify(p)
  return mat
}
