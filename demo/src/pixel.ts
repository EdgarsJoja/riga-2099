// Renders the scene small, then adds fog, outlines and a limited palette, and scales it up in hard pixels.
import * as THREE from 'three'
import { settings } from './settings'
import { PALETTES } from './palettes'
import { NOISE, U } from './glsl'
import type { Sky } from './sky'

const MAXP = 56
const QUAD = 'varying vec2 vUv; void main(){ vUv=uv; gl_Position=vec4(position.xy,0.,1.); }'

export class PixelView {
  camera = new THREE.OrthographicCamera(-1, 1, 1, -1, 1, 500)
  right = new THREE.Vector3(); forward = new THREE.Vector3(); toCam = new THREE.Vector3(); yaw = Math.PI / 4
  w = 0; h = 0
  private scenePass: THREE.WebGLRenderTarget; private gradePass: THREE.WebGLRenderTarget; private quad: THREE.Mesh; private cam = new THREE.Camera(); private offset = new THREE.Vector2()
  private grade: THREE.ShaderMaterial; private show: THREE.ShaderMaterial; private yawNow = Math.PI / 4; private paletteName = ''

  constructor(private renderer: THREE.WebGLRenderer, private sky: Sky) {
    this.scenePass = new THREE.WebGLRenderTarget(4, 4, { type: THREE.HalfFloatType, magFilter: THREE.NearestFilter, minFilter: THREE.NearestFilter }); this.scenePass.depthTexture = new THREE.DepthTexture(4, 4, THREE.UnsignedIntType)
    this.gradePass = new THREE.WebGLRenderTarget(4, 4, { magFilter: THREE.NearestFilter, minFilter: THREE.NearestFilter, depthBuffer: false })
    this.grade = new THREE.ShaderMaterial({
      depthTest: false, depthWrite: false,
      uniforms: { ...U, tCol: { value: this.scenePass.texture }, tDepth: { value: this.scenePass.depthTexture }, uInv: { value: new THREE.Matrix4() }, uRes: { value: new THREE.Vector2() }, uRange: { value: 499 }, uFog: { value: 0 }, uFogCol: { value: sky.fogColour }, uPal: { value: Array.from({ length: MAXP }, () => new THREE.Vector3()) }, uPalN: { value: 0 }, uDither: { value: 0 }, uOutline: { value: 0 }, uExposure: { value: 1 } , uSun: { value: new THREE.Vector2() } },
      vertexShader: QUAD,
      fragmentShader: /* glsl */ `${NOISE}
        varying vec2 vUv; uniform sampler2D tCol,tDepth; uniform mat4 uInv; uniform vec2 uRes,uSnap; uniform vec2 uSun; uniform float uArt,uAutumn,uSnow,uFresh,uRange,uFog,uTime,uWind,uDither,uOutline,uExposure; uniform vec3 uFogCol,uPlayer; uniform vec4 uGlow[5]; uniform vec3 uGlowCol[5]; uniform vec3 uPal[${MAXP}]; uniform int uPalN; uniform sampler2D uRoom; uniform vec2 uExtent;
        bool person(vec2 o){ return texture2D(tCol,vUv+o/uRes).a<.6; }
        float dep(vec2 o){ return texture2D(tDepth,vUv+o/uRes).r*uRange; }
        void main(){
          vec3 c=texture2D(tCol,vUv).rgb; float d=texture2D(tDepth,vUv).r; vec4 wp=uInv*vec4(vUv*2.-1.,d*2.-1.,1.); vec3 w=wp.xyz/wp.w;
          // darken the far side of depth jumps: outlines without extra geometry
          float dd=d*uRange, e; if(uArt<.5){ e=max(max(dd-dep(vec2(1,0)),dd-dep(vec2(-1,0))),max(dd-dep(vec2(0,1)),dd-dep(vec2(0,-1)))); c*=1.-uOutline*.75*smoothstep(.45,1.3,e); }
          else { // Dark line behind an edge, light line on the edge that faces the light. Flat surfaces, however steep, get none.
            float l=dep(vec2(-1,0))-dd, r=dep(vec2(1,0))-dd, u=dep(vec2(0,1))-dd, b=dep(vec2(0,-1))-dd;
            bool far=(min(l,r)<-.8&&abs(l+r)>.6)||(min(u,b)<-.8&&abs(u+b)>.6), lit=(uSun.x>0.?r:l)>.8&&abs(l+r)>.6||(uSun.y>-.2&&u>.8&&abs(u+b)>.6);
            if(far) c*=1.-min(1.,uOutline*1.5)*.8; else if(lit) c*=1.+uOutline*.9;
            bool me=texture2D(tCol,vUv).a<.6; if(!me){ if(person(vec2(1,0))||person(vec2(-1,0))||person(vec2(0,1))||person(vec2(0,-1))) c*=.08; } else if(!person(vec2(0,1))||!person(vec2(uSun.x>0.?1:-1,0))) c=c*1.7+.012; }
          float hgt=max(0.,w.y-uPlayer.y+.6), away=length(w.xz-uPlayer.xz);
          float bank=fbm(w.xz*.055+vec2(uTime*.03*(.4+uWind),uTime*.012)); float f=uFog*(1.15*exp(-hgt*.5)*smoothstep(.42,.8,bank)+.4*smoothstep(16.,60.,away)); f=clamp(f,0.,.93); if(w.y<uPlayer.y+3.&&texture2D(uRoom,(w.xz+uExtent)/(2.*uExtent)).r>.22) f*=.12; // rooms stay clear
          float dots=bayer4(gl_FragCoord.xy+uSnap)-.5; if(uArt>.5) f=clamp(floor(f*7.+.5+dots*.45)/7.,0.,.93);
          vec3 fc=uFogCol; for(int i=0;i<5;i++){ vec3 v=w-uGlow[i].xyz; fc+=uGlowCol[i]*exp(-dot(v,v)/(uGlow[i].w*uGlow[i].w*3.)); }
          c=mix(c,fc,f);
          for(int i=0;i<5;i++){ vec3 v=w-uGlow[i].xyz; c+=uGlowCol[i]*(.04+.22*uFog)*exp(-dot(v,v)/(uGlow[i].w*uGlow[i].w)); }
          if(uArt>.5) c*=mix(mix(mix(vec3(1.03,1.01,.95),vec3(.98,1.05,.96),uFresh),vec3(1.1,.99,.88),uAutumn),vec3(1.,1.,1.02),min(1.,uSnow*1.5));
          c*=uExposure; c=c*(2.51*c+.03)/(c*(2.43*c+.59)+.14); // filmic curve
          c=pow(clamp(c,0.,1.),vec3(1./2.2));
          float b=bayer4(gl_FragCoord.xy+uSnap)-.5;
          if(uPalN>0){ vec3 q=c+b*uDither*.13*(uArt>.5?clamp(f*1.2-.1,0.,1.):1.); float best=1e9; vec3 pick=c; for(int i=0;i<${MAXP};i++){ if(i>=uPalN) break; vec3 v=(q-uPal[i])*vec3(.9,1.2,.75); float s=dot(v,v); if(s<best){ best=s; pick=uPal[i]; } } c=pick; }
          else c+=b*uDither*.02;
          gl_FragColor=vec4(c,1.); }`,
    })
    this.show = new THREE.ShaderMaterial({ depthTest: false, depthWrite: false, uniforms: { t: { value: this.gradePass.texture }, uSize: { value: new THREE.Vector2() }, uOff: this.offset ? { value: this.offset } : { value: new THREE.Vector2() } }, vertexShader: QUAD, fragmentShader: 'varying vec2 vUv; uniform sampler2D t; uniform vec2 uSize,uOff; void main(){ gl_FragColor=vec4(texture2D(t,(vUv*(uSize-2.)+1.+uOff)/uSize).rgb,1.); }' })
    this.quad = new THREE.Mesh(new THREE.PlaneGeometry(2, 2), this.grade); this.quad.frustumCulled = false
  }

  resize() {
    const px = settings.pixelSize, dpr = window.devicePixelRatio || 1, W = Math.round(innerWidth * dpr), H = Math.round(innerHeight * dpr), w = Math.ceil(W / px) + 2, h = Math.ceil(H / px) + 2
    if (this.renderer.domElement.width !== W || this.renderer.domElement.height !== H) this.renderer.setSize(W, H, false)
    if (w !== this.w || h !== this.h) { this.w = w; this.h = h; this.scenePass.setSize(w, h); this.gradePass.setSize(w, h) }
  }

  /** Place the camera on a whole pixel. The remainder is applied when scaling up, so movement stays smooth. */
  follow(target: THREE.Vector3, dt: number) {
    this.resize()
    this.yawNow += (this.yaw - this.yawNow) * (1 - Math.exp(-dt * 9)); if (Math.abs(this.yaw - this.yawNow) < 0.001) this.yawNow = this.yaw
    const p = (settings.pitch * Math.PI) / 180, c = this.camera, texel = settings.viewHeight / (this.h - 2)
    this.toCam.set(Math.cos(this.yawNow), 0, Math.sin(this.yawNow)); this.forward.copy(this.toCam).negate(); this.right.set(this.toCam.z, 0, -this.toCam.x)
    const back = new THREE.Vector3(this.toCam.x * Math.cos(p), Math.sin(p), this.toCam.z * Math.cos(p)), up = new THREE.Vector3().crossVectors(back, this.right)
    const r = target.dot(this.right), u = target.dot(up), rs = Math.round(r / texel) * texel, us = Math.round(u / texel) * texel
    this.offset.set((r - rs) / texel, (u - us) / texel); U.uSnap.value.set(((Math.round(r / texel) % 4) + 4) % 4, ((Math.round(u / texel) % 4) + 4) % 4)
    c.position.set(0, 0, 0).addScaledVector(this.right, rs).addScaledVector(up, us).addScaledVector(back, target.dot(back) + 220)
    c.quaternion.setFromRotationMatrix(new THREE.Matrix4().makeBasis(this.right, up, back))
    c.top = (texel * this.h) / 2; c.bottom = -c.top; c.right = (texel * this.w) / 2; c.left = -c.right; c.updateProjectionMatrix(); c.updateMatrixWorld()
    U.uCamH.value.copy(this.toCam)
  }

  render(scene: THREE.Scene) {
    const g = this.grade.uniforms, r = this.renderer
    if (this.paletteName !== settings.palette) { this.paletteName = settings.palette; const p = PALETTES[settings.palette] || []; p.forEach((h, i) => { const n = parseInt(h, 16); g.uPal.value[i].set((n >> 16) / 255, ((n >> 8) & 255) / 255, (n & 255) / 255) }); g.uPalN.value = p.length }
    g.uInv.value.multiplyMatrices(this.camera.matrixWorld, this.camera.projectionMatrixInverse); g.uRes.value.set(this.w, this.h); g.uFog.value = settings.fog; g.uDither.value = settings.dither; g.uOutline.value = settings.outline; g.uExposure.value = settings.exposure
    const l = this.sky.key, sx = l.position.x - l.target.position.x, sy = l.position.y - l.target.position.y, sz = l.position.z - l.target.position.z, up = this.camera.matrixWorld.elements; g.uSun.value.set((sx * this.right.x + sz * this.right.z) / 200, (sx * up[4] + sy * up[5] + sz * up[6]) / 200)
    r.setRenderTarget(this.scenePass); r.render(scene, this.camera)
    this.quad.material = this.grade; r.setRenderTarget(this.gradePass); r.render(this.quad, this.cam)
    this.show.uniforms.uSize.value.set(this.w, this.h); this.quad.material = this.show; r.setRenderTarget(null); r.render(this.quad, this.cam)
  }
}
