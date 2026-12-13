import * as T from 'three';
import {mergeGeometries} from 'three/addons/utils/BufferGeometryUtils.js';
const stone=new T.MeshLambertMaterial({color:0xe2c49f});
const roof=new T.MeshLambertMaterial({color:0x5e7776});
const dark=new T.MeshLambertMaterial({color:0x404c52});
const feather=new T.MeshLambertMaterial({color:0xfff7dd});
const sunDir=new T.Vector3(-0.32,0.27,-0.91).normalize();
const vertex=`
varying vec3 world;
void main(){ world=(modelMatrix*vec4(position,1.)).xyz; gl_Position=projectionMatrix*modelViewMatrix*vec4(position,1.); }
`;
export function environment(scene) {
  scene.fog=new T.FogExp2(0xb7a99a,0.00047);
  scene.add(new T.HemisphereLight(0xffedde,0x69757f,2));
  const sun=new T.DirectionalLight(0xffd3a3,2);
  scene.add(sun); sun.position.copy(sunDir).multiplyScalar(500);
  const sky=new T.Mesh(new T.SphereGeometry(9500,24,12),new T.ShaderMaterial({
    side:T.BackSide,depthWrite:false,uniforms:{sun:{value:sunDir}},vertexShader:vertex,
    fragmentShader:`
      varying vec3 world;uniform vec3 sun;
      void main(){
        vec3 d=normalize(world-cameraPosition);
        float h=smoothstep(-.08,.72,d.y);
        float sunDot=max(0.,dot(d,sun));
        vec3 col=mix(vec3(.78,.51,.33),vec3(.12,.36,.48),h);
        col+=vec3(.12,.10,.04)*pow(sunDot,12.);
        col=mix(col,vec3(1.,.83,.49),smoothstep(.9983,.9991,sunDot));
        gl_FragColor=vec4(col,1.);
      }`}));
  sky.renderOrder=-1;
  scene.add(sky);
  const time={value:0};
  const water=new T.Mesh(new T.PlaneGeometry(25000,25000).rotateX(-Math.PI/2),new T.ShaderMaterial({
    uniforms:{time,sun:{value:sunDir}},vertexShader:vertex,
    fragmentShader:`
      varying vec3 world;uniform float time;uniform vec3 sun;
      void main(){
        vec2 p=world.xz;
        float swell=sin(dot(p,vec2(.035,.019))-.65*time);
        float a=sin(dot(p,vec2(.24,.37))+1.9*time+1.7*swell);
        float b=sin(dot(p,vec2(.53,-.13))+1.4*time+1.4*sin(p.y*.052));
        float c=sin(dot(p,vec2(.10,.18))-1.2*time+.9*sin(p.x*.037));
        float dist=length(world-cameraPosition);
        float visible=1.-smoothstep(180.,1150.,dist);
        vec3 v=normalize(cameraPosition-world);
        vec3 n=normalize(vec3(.09*a+.07*b,1.,.10*c+.06*a));
        float glint=pow(max(0.,dot(reflect(-sun,n),v)),45.)*visible;
        vec3 col=vec3(.105,.30,.34)+visible*(.70*a+.42*b+c)*vec3(.012,.019,.019);
        col+=glint*vec3(.68,.46,.25);
        gl_FragColor=vec4(mix(col,vec3(.68,.59,.51),smoothstep(550.,5500.,dist)),1.);
      }`}));
  scene.add(water);
  return {time,sky};
}

function model(group,geometry,material,x,y,z) {
  const mesh=new T.Mesh(geometry,material);
  mesh.position.set(x,y,z);
  group.add(mesh);
  return mesh;
}
const box=(g,w,h,d,x,y,z,m=stone)=>model(g,new T.BoxGeometry(w,h,d),m,x,y,z);
const column=(g,top,bottom,h,x,y,z,m=stone)=>model(g,new T.CylinderGeometry(top,bottom,h,9),m,x,y,z);
function dome(g,r,h,x,y,z) {
  const mesh=model(g,new T.SphereGeometry(r,16,8,0,Math.PI*2,0,Math.PI/2),roof,x,y,z);
  mesh.scale.y=h/r;
}
function line(g,points,material) {
  g.add(new T.Line(new T.BufferGeometry().setFromPoints(points.map(p=>new T.Vector3(...p))),material));
}
export function landmark(item) {
  const g=new T.Group();
  g.position.set(item.position[0],0,item.position[1]);
  switch(item.kind) {
    case 'dome': {
      const wide=item.id==='hagia';
      const w=wide?72:63,d=wide?60:52,h=wide?37:28;
      box(g,w,h,d,0,h/2,0); dome(g,wide?16:13,wide?19:15,0,h,0);
      for(const x of [-1,1]) {
        dome(g,10,8,x*w*.31,h-10,0);
        for(const z of (wide?[-1,1]:[-1,0,1])) {
          column(g,1.5,2.1,h+15,x*(w/2+5),(h+15)/2,z*(d/2+4));
          column(g,0,2.1,7,x*(w/2+5),h+18.5,z*(d/2+4),roof);
        }
      }
      break;
    }
    case 'tower': {
      const h=item.height,tall=item.id==='galata',r=tall?8:4;
      if (!tall) box(g,30,2,19,0,1,0);
      column(g,r,r*1.06,h*.72,0,h*.36,0);
      column(g,r*1.15,r,h*.11,0,h*.775,0,dark);
      column(g,0,r*1.22,h*.17,0,h*.915,0,roof);
      break;
    }
    case 'palace':
      for(let i=0;i<5;i++) {
        box(g,22,10,17,i*17-32,5,Math.sin(i)*29);
        dome(g,8,5,i*17-32,10,Math.sin(i)*29);
      }
      box(g,14,20,14,-24,10,-45);
      column(g,0,9,10,-24,25,-45,roof);
      break;
    case 'bridge': {
      const [[ax,az],[bx,bz]]=item.span;
      const dx=bx-ax,dz=bz-az,length=Math.hypot(dx,dz);
      g.position.set((ax+bx)/2,0,(az+bz)/2); g.rotation.y=-Math.atan2(dz,dx);
      box(g,length,4,34,0,63,0,dark);
      for(const x of [-length*.344,length*.344]) {
        for(const z of [-17,17]) box(g,9,165,8,x,82.5,z);
        box(g,8,7,42,x,143,0);
      }
      const cable=new T.LineBasicMaterial({color:0x665d56});
      for(const z of [-17,17]){
        const n=32;
        const points=Array.from({length:n+1},(_,i)=>{
          const x=(i/n-.5)*length,t=Math.abs(x/length);
          const y=t<=.344?67+98*(t/.344)**2:165-100*(t-.344)/.156;
          return [x,y,z];
        });
        line(g,points,cable);
        const ties=[];
        for(const [x,y,z] of points) ties.push(x,65,z,x,y,z);
        g.add(new T.LineSegments(new T.BufferGeometry().setAttribute('position',
          new T.Float32BufferAttribute(ties,3)),cable));
      }
      break;
    }
  }
  return g;
}
export function gull() {
  const root=new T.Group(), shape=new T.Group();
  root.add(shape);
  const body=model(shape,new T.SphereGeometry(1,12,8),feather,0,0,0);
  body.scale.set(.36,.32,1.22);
  model(shape,new T.SphereGeometry(.32,10,8),feather,0,.15,-.91);
  const beak=model(shape,new T.ConeGeometry(.14,.45,6),new T.MeshLambertMaterial({color:0xe9ad4d}),0,.06,-1.28);
  beak.rotation.x=-Math.PI/2;
  const wings=[-1,1].map(side=>{
    const group=new T.Group();
    const geom=new T.BufferGeometry().setAttribute('position',new T.Float32BufferAttribute([
      0,0,-.6, side*1.65,.14,-.48, side*1.43,.04,.51,
      0,0,-.6, side*1.43,.04,.51, 0,0,.85,
      side*1.65,.14,-.48, side*3.45,.36,.39, side*1.43,.04,.51
    ],3));
    geom.addGroup(0,6,0);geom.addGroup(6,3,1);geom.computeVertexNormals();
    const mat=feather.clone();mat.side=T.DoubleSide;
    const tips=dark.clone();tips.side=T.DoubleSide;
    group.add(new T.Mesh(geom,[mat,tips]));shape.add(group);
    return group;
  });
  return {root,shape,wings};
}


export function waterfront(features) {
  const group=new T.Group();
  const quay=new T.MeshLambertMaterial({color:0x838178,side:T.DoubleSide});
  const facade=new T.MeshLambertMaterial({color:0xd9cbb6,side:T.DoubleSide});
  const hardscape=[], buildings=[];
  for (const feature of features) {
    if (feature.area) {
      const [start,...rest]=feature.points;
      const shape=new T.Shape();
      shape.moveTo(start[0],-start[1]);
      for(const [x,z] of rest) shape.lineTo(x,-z);
      shape.closePath();
      const depth=({palace:17,terminal:7,breakwater:2,bridge:2})[feature.kind] ?? 1.1;
      const geometry=new T.ExtrudeGeometry(shape,{depth,bevelEnabled:false}).rotateX(-Math.PI/2);
      if(feature.kind==='bridge') geometry.translate(0,5,0);
      (feature.kind==='palace'||feature.kind==='terminal'?buildings:hardscape).push(geometry);
      continue;
    }
    const width=feature.kind==='breakwater'?6:4;
    for(let i=1;i<feature.points.length;i++) {
      const [[x,z],[a,b]]=feature.points.slice(i-1,i+1);
      const length=Math.hypot(a-x,b-z);
      if(!length) continue;
      const box=new T.BoxGeometry(length+.25,1.4,width);
      const geometry=box.toNonIndexed().rotateY(-Math.atan2(b-z,a-x)).translate((x+a)/2,.5,(z+b)/2);
      box.dispose();
      hardscape.push(geometry);
    }
  }
  for(const [geometries,material] of [[hardscape,quay],[buildings,facade]]) {
    if (!geometries.length) continue;
    group.add(new T.Mesh(mergeGeometries(geometries),material));
    geometries.forEach(geometry=>geometry.dispose());
  }
  return group;
}
