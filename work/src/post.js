import * as THREE from 'three';
// Final image: contact shading from the depth buffer, light bloom, tone mapping
const VS = 'varying vec2 vU; void main(){ vU=uv; gl_Position=vec4(position.xy,0.,1.); }';
export class Post {
  constructor(R){
    this.R = R; const T = (o) => new THREE.WebGLRenderTarget(4, 4, { type: THREE.HalfFloatType, depthBuffer: false, ...o });
    this.rt = T({ samples: 4, depthBuffer: true }); this.rt.depthTexture = new THREE.DepthTexture(4, 4, THREE.UnsignedIntType);
    this.ao = T({ type: THREE.UnsignedByteType, minFilter: THREE.NearestFilter, magFilter: THREE.NearestFilter }); this.bl = T({ generateMipmaps: true, minFilter: THREE.LinearMipmapLinearFilter });
    const M = (u, fs) => new THREE.ShaderMaterial({ uniforms: u, vertexShader: VS, fragmentShader: fs, depthTest: false, depthWrite: false });
    const nf = { value: new THREE.Vector4() }, px = { value: new THREE.Vector2() }, D = `uniform sampler2D tD; uniform vec4 nf; varying vec2 vU; float lin(float d){ return nf.x*nf.y/(nf.y-d*(nf.y-nf.x)); }\n`; this.nf = nf; this.px = px;
    this.mAO = M({ tD: { value: this.rt.depthTexture }, nf, px }, D+`uniform vec2 px;
      vec3 vp(vec2 u){ float z=lin(texture2D(tD,u).r); return vec3((u*2.-1.)*nf.zw*z,-z); }
      void main(){ vec3 p=vp(vU); float z=-p.z; if(z>260.){ gl_FragColor=vec4(1.); return; }
        vec2 e=px; vec3 a=vp(vU+vec2(e.x,0.))-p, b=p-vp(vU-vec2(e.x,0.)), c=vp(vU+vec2(0.,e.y))-p, d=p-vp(vU-vec2(0.,e.y)); vec3 n=normalize(cross(abs(a.z)<abs(b.z)?a:b,abs(c.z)<abs(d.z)?c:d));
        float R=mix(.75,2.6,smoothstep(8.,70.,z)), rs=min(R/(z*nf.w*2.),.16), r2=R*R, ph=fract(52.9829189*fract(dot(floor(gl_FragCoord.xy),vec2(.06711056,.00583715)))), s=0.;
        for(int i=0;i<14;i++){ float f=(float(i)+ph)/14., an=ph*6.2832+float(i)*2.39996*1.618; vec2 o=vec2(cos(an)*nf.w/nf.z,sin(an))*rs*mix(.04,1.,f); vec3 v=vp(vU+o)-p; float vv=dot(v,v), vn=dot(v,n); float q=max(r2-vv,0.)/r2; s+=q*q*max(vn-.012*z*.12-.02,0.)/(sqrt(vv)+.05); }
        float A=clamp(1.-s/14.*4.2,0.,1.); gl_FragColor=vec4(mix(A,1.,smoothstep(150.,260.,z))); }`);
    this.mBr = M({ tC: { value: this.rt.texture }, uT: { value: 1 } }, `uniform sampler2D tC; uniform float uT; varying vec2 vU; void main(){ vec3 c=min(texture2D(tC,vU).rgb,vec3(18.)); float l=max(c.r,max(c.g,c.b)); gl_FragColor=vec4(c*smoothstep(uT,uT*2.2,l),1.); }`);
    this.mF = M({ tC: { value: this.rt.texture }, tA: { value: this.ao.texture }, tB: { value: this.bl.texture }, tD: { value: this.rt.depthTexture }, nf, px, uB: { value: .1 } }, D+`uniform sampler2D tC,tA,tB; uniform vec2 px; uniform float uB;
      void main(){ vec3 c=texture2D(tC,vU).rgb; float z=lin(texture2D(tD,vU).r), w=0., a=0.; if(z<260.){ for(int i=-2;i<=1;i++) for(int j=-2;j<=1;j++){ vec2 u=vU+(vec2(float(i),float(j))+.5)*px; float q=exp(-abs(lin(texture2D(tD,u).r)-z)/(.04*z+.05)*1.5); a+=q*texture2D(tA,u).r; w+=q; } a/=max(w,1e-4); float l=dot(c,vec3(.33)); c*=mix(vec3(1.),mix(vec3(a),vec3(1.),.10+.25*smoothstep(.5,1.6,l))*vec3(1.),.92); }
        vec3 b=textureLod(tB,vU,1.).rgb*.4+textureLod(tB,vU,2.5).rgb*.3+textureLod(tB,vU,4.).rgb*.2+textureLod(tB,vU,5.5).rgb*.15; c+=b*uB; vec2 q=vU-.5; c*=1.-dot(q,q)*.28; gl_FragColor=vec4(c,1.);
        #include <tonemapping_fragment>
        #include <colorspace_fragment>
      }`);
    this.q = new THREE.Mesh(new THREE.PlaneGeometry(2, 2), this.mF); this.q.frustumCulled = false; this.s = new THREE.Scene(); this.s.add(this.q); this.c = new THREE.Camera(); this.v = new THREE.Vector2();
  }
  pass(m, t){ this.q.material = m; this.R.setRenderTarget(t); this.R.render(this.s, this.c); }
  render(scene, cam, night){
    const R = this.R, { x, y } = R.getDrawingBufferSize(this.v); if (this.w !== x || this.h !== y) { this.w = x; this.h = y; this.rt.setSize(x, y); this.ao.setSize(x >> 1, y >> 1); this.bl.setSize(x >> 2, y >> 2); this.px.value.set(2/x, 2/y); }
    const t = Math.tan(cam.fov*Math.PI/360); this.nf.value.set(cam.near, cam.far, t*cam.aspect, t); this.mF.uniforms.uB.value = .12+.5*night; this.mBr.uniforms.uT.value = 1.15-.7*night;
    R.setRenderTarget(this.rt); R.render(scene, cam); this.info = { ...R.info.render }; const sh = R.shadowMap.autoUpdate; R.shadowMap.autoUpdate = false; this.pass(this.mAO, this.ao); this.pass(this.mBr, this.bl); this.pass(this.mF, null); R.shadowMap.autoUpdate = sh;
  }
}
