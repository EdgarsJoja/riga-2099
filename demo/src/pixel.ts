// Renders the scene small, then adds fog, outlines and a limited palette, and scales it up in hard pixels.
import * as THREE from 'three'
import { settings } from './settings'
import { PALETTES } from './palettes'
import { LIT, NOISE, U } from './glsl'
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
      uniforms: { ...U, tCol: { value: this.scenePass.texture }, tDepth: { value: this.scenePass.depthTexture }, uInv: { value: new THREE.Matrix4() }, uRes: { value: new THREE.Vector2() }, uRange: { value: 499 }, uFog: { value: 0 }, uFogCol: { value: sky.fogColour }, uPal: { value: Array.from({ length: MAXP }, () => new THREE.Vector3()) }, uPalN: { value: 0 }, uDither: { value: 0 }, uOutline: { value: 0 }, uBeams: { value: 0 }, uBack: { value: new THREE.Vector3() }, uExposure: { value: 1 } , uSun: { value: new THREE.Vector2() } },
      vertexShader: QUAD,
      fragmentShader: /* glsl */ `${NOISE}
        varying vec2 vUv; uniform sampler2D tCol,tDepth; uniform mat4 uInv; uniform vec2 uRes,uSnap; uniform vec2 uSun; uniform float uAutumn,uSnow,uFresh,uRange,uFog,uTime,uWind,uDither,uOutline,uExposure; uniform vec3 uFogCol,uPlayer; uniform vec4 uGlow[5]; uniform vec3 uGlowCol[5]; uniform vec3 uPal[${MAXP}]; uniform int uPalN; uniform sampler2D uRoom,uRays; uniform vec2 uExtent,uDrift; uniform vec4 uTorch[4],uTorchDir[4]; uniform float uBeams,uRain,uFall,uIn,uHide,uSunny; uniform vec3 uBack,uSunCol; uniform mat4 uSunMat; uniform highp sampler2DShadow uSunMap;
        ${LIT}
        float room(vec3 p){ return p.y<uPlayer.y+2.95?step(.22,texture2D(uRoom,(p.xz+uExtent)/(2.*uExtent)).r):0.; }
        float open(vec2 p){ if(uHide<.5) return 1.; vec2 d=p-uPlayer.xz; int i=int(floor(atan(d.y,d.x)/6.2831853*1024.+.5)); return step(length(d),texelFetch(uRays,ivec2((i+2048)%1024,0),0).r+.1); }
        float sunAt(vec3 p){ vec4 s=uSunMat*vec4(p,1.); vec3 q=s.xyz/s.w; return q.x<0.||q.y<0.||q.x>1.||q.y>1.?1.:texture(uSunMap,vec3(q.xy,q.z-.0015)); }
        // Light in the air along the line from this spot to the camera: sun shafts and flashlight beams.
        vec3 inAir(vec3 w,float j){ vec3 sum=vec3(0.); if(uBeams<.01) return sum;
          float base=uPlayer.y, top=uIn>.5?2.9:6., a=max(0.,(base+.05-w.y)/uBack.y), b=(base+top-w.y)/uBack.y; 
          if(b>a&&dot(uSunCol,vec3(1.))>.004){ float n=0., dt=(b-a)/10.; for(int i=0;i<10;i++){ vec3 p=w+uBack*(a+(float(i)+j)*dt); float in_=room(p); float dens=in_>.5?(uIn>.5&&open(p.xz)>.5?.5:0.):uFog*uFog*.3; if(dens>.004) n+=sunAt(p)*dens*dt; } sum+=uSunCol*n; }
          b=(base+2.9-w.y)/uBack.y; if(b>a&&uTorch[0].w+uTorch[1].w+uTorch[2].w>.01){ float n=0., dt=(b-a)/9.; for(int i=0;i<9;i++){ vec3 p=w+uBack*(a+(float(i)+j)*dt); for(int k=0;k<4;k++) n+=beam(k,p)*dt; } sum+=vec3(1.,.93,.78)*n*(.012+.05*uFog+.022*uRain+.03*uFall+.01*uIn); }
          return sum*uBeams*1.6; }
        bool person(vec2 o){ return texture2D(tCol,vUv+o/uRes).a<.6; }
        float dep(vec2 o){ return texture2D(tDepth,vUv+o/uRes).r*uRange; }
        void main(){
          vec3 c=texture2D(tCol,vUv).rgb; float d=texture2D(tDepth,vUv).r; vec4 wp=uInv*vec4(vUv*2.-1.,d*2.-1.,1.); vec3 w=wp.xyz/wp.w;
          float dd=d*uRange, dots=bayer4(gl_FragCoord.xy+uSnap)-.5;
          { // Dark line behind an edge, light line on the edge that faces the light. Flat surfaces, however steep, get none.
            float l=dep(vec2(-1,0))-dd, r=dep(vec2(1,0))-dd, u=dep(vec2(0,1))-dd, b=dep(vec2(0,-1))-dd;
            bool far=(min(l,r)<-.8&&abs(l+r)>.6)||(min(u,b)<-.8&&abs(u+b)>.6), lit=(uSun.x>0.?r:l)>.8&&abs(l+r)>.6||(uSun.y>-.2&&u>.8&&abs(u+b)>.6);
            if(far) c*=1.-min(1.,uOutline*1.5)*.8; else if(lit) c*=1.+uOutline*.9;
            bool me=texture2D(tCol,vUv).a<.6; if(!me){ if(person(vec2(1,0))||person(vec2(-1,0))||person(vec2(0,1))||person(vec2(0,-1))) c*=.08; } else if(!person(vec2(0,1))||!person(vec2(uSun.x>0.?1:-1,0))) c=c*1.7+.012; }
          // Shadows of passing clouds, on what the sun can reach.
          if(uSunny>.02&&room(w)<.5){ float cl=fbm((w.xz+w.y*.6)*.021-uDrift*.021); c*=1.-uSunny*.34*step(.53+dots*.02,cl); }
          float hgt=max(0.,w.y-uPlayer.y+.6), away=length(w.xz-uPlayer.xz);
          float bank=fbm(w.xz*.055+vec2(uTime*.03*(.4+uWind),uTime*.012)); float f=uFog*(1.15*exp(-hgt*.5)*smoothstep(.42,.8,bank)+.4*smoothstep(16.,60.,away)); f=clamp(f,0.,.93); if(w.y<uPlayer.y+3.&&texture2D(uRoom,(w.xz+uExtent)/(2.*uExtent)).r>.22) f*=.12; // rooms stay clear
          f=clamp(floor(f*7.+.5+dots*.45)/7.,0.,.93);
          vec3 fc=uFogCol; for(int i=0;i<5;i++){ vec3 v=w-uGlow[i].xyz; fc+=uGlowCol[i]*exp(-dot(v,v)/(uGlow[i].w*uGlow[i].w*3.)); }
          c=mix(c,fc,f);
          // Halos: seen in the air in front of whatever lies behind, wider and stronger in wet air.
          for(int i=0;i<5;i++){ vec3 v=uGlow[i].xyz-w; float k=dot(v,uBack); if(k<-1.) continue; vec3 o=v-uBack*k; float s=uGlow[i].w*(.75+.8*uFog+.25*uRain); c+=uGlowCol[i]*(.05+.32*uFog+.12*uRain+.12*uFall)*uBeams*1.6*exp(-dot(o,o)/(s*s)); }
          vec3 air=inAir(w,dots+.5); float al=dot(air,vec3(.33)); if(al>.0005) c+=air*(floor(al*28.+.5+dots*.7)/28.)/al;
          c*=mix(mix(mix(vec3(1.03,1.01,.95),vec3(.98,1.05,.96),uFresh),vec3(1.1,.99,.88),uAutumn),vec3(1.,1.,1.02),min(1.,uSnow*1.5));
          c*=uExposure; c=c*(2.51*c+.03)/(c*(2.43*c+.59)+.14); // filmic curve
          c=pow(clamp(c,0.,1.),vec3(1./2.2));
          float b=bayer4(gl_FragCoord.xy+uSnap)-.5;
          if(uPalN>0){ vec3 q=c+b*uDither*.13*clamp(f*1.2-.1,0.,.45); float best=1e9; vec3 pick=c; for(int i=0;i<${MAXP};i++){ if(i>=uPalN) break; vec3 v=(q-uPal[i])*vec3(.9,1.2,.75); float s=dot(v,v); if(s<best){ best=s; pick=uPal[i]; } } c=pick; }
          else c+=b*uDither*.02;
          gl_FragColor=vec4(c,1.); }`,
    })
    this.show = new THREE.ShaderMaterial({ depthTest: false, depthWrite: false, uniforms: { t: { value: this.gradePass.texture }, uSize: { value: new THREE.Vector2() }, uFrost: U.uFrost, uSky: U.uSky, uOff: this.offset ? { value: this.offset } : { value: new THREE.Vector2() } }, vertexShader: QUAD, fragmentShader: /* glsl */ `${NOISE} varying vec2 vUv; uniform sampler2D t; uniform vec2 uSize,uOff; uniform float uFrost; uniform vec3 uSky;
      void main(){ vec3 c=texture2D(t,(vUv*(uSize-2.)+1.+uOff)/uSize).rgb;
        if(uFrost>.01){ // ice crystals growing from the edges of the screen
          vec2 s=uSize-2., p=floor(vUv*s), e=min(p,s-1.-p)/s.y; float in_=min(e.x,e.y), n=vnoise(p*.035)*.6+vnoise(p*.11)*.4, grow=uFrost*(.015+.21*n)-in_;
          if(grow>0.){ float needles=1.; for(int i=0;i<3;i++){ float a=float(i)*1.047+vnoise(p*.02+float(i)*9.)*.9; vec2 d=vec2(cos(a),sin(a)); needles=min(needles,abs(fract(dot(p,d)*.085+vnoise(p*.06+float(i))*.9)-.5)); }
            float k=grow*9.-needles*2.6; float tone=clamp(.2+dot(uSky,vec3(.9)),0.,1.); if(k>.0) c=mix(c,(k>.55?vec3(.82,.89,.93):k>.2?vec3(.6,.7,.77):vec3(.4,.49,.57))*tone,k>.2?.85:.55); } }
        gl_FragColor=vec4(c,1.); }` })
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
    U.uSunMap.value = l.shadow.map?.depthTexture ?? null; U.uSunMat.value.copy(l.shadow.matrix); g.uBeams.value = settings.beams; g.uBack.value.set(up[8], up[9], up[10])
    this.quad.material = this.grade; r.setRenderTarget(this.gradePass); r.render(this.quad, this.cam)
    this.show.uniforms.uSize.value.set(this.w, this.h); this.quad.material = this.show; r.setRenderTarget(null); r.render(this.quad, this.cam)
  }
}
