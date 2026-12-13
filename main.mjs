import * as T from 'three';
import {environment,gull,landmark,waterfront} from './scene.mjs';
import {streamer} from './stream.mjs';

const element=id=>document.getElementById(id);
function fail(error) {
  console.error(error);
  element('error').textContent='Uçuş başlatılamadı. WebGL 2 ve yerel sunucuyu kontrol edin.';
  element('error').hidden=false;
}
async function start() {
  const response=await fetch('./world.json');
  if (!response.ok) throw Error(`World ${response.status}`);
  const world=await response.json();
  if (world.coverage!=='sketch') {
    const link=document.createElement('a');
    link.href='https://www.openstreetmap.org/copyright';link.textContent=world.attribution;
    element('source').append(link,world.coverage==='osm-land' ? ' · OSM kıyısı (20 m), arazi düz' :
      world.coverage==='hybrid' ? ' · Kısmi veri, kıyı yaklaşık' : ' · Yaklaşık kıyı ve yapı yükseklikleri');
  } else {
    const link=document.createElement('a');
    link.href='https://www.openstreetmap.org/copyright';link.textContent='Köprü · OSM';
    element('source').append('Şematik kıyı ve yapılar · ',link);
  }
  const scene=new T.Scene();
  const renderer=new T.WebGLRenderer({antialias:true,powerPreference:'high-performance'});
  renderer.setPixelRatio(Math.min(devicePixelRatio,1.5));
  element('flight').prepend(renderer.domElement);
  renderer.domElement.addEventListener('webglcontextlost',event=>{event.preventDefault();fail(Error('WebGL context lost'));});
  renderer.domElement.addEventListener('webglcontextrestored',()=>{element('error').hidden=true;});
  const camera=new T.PerspectiveCamera(64,1,.5,14500);
  const {time,sky}=environment(scene);
  const tiles=streamer(scene,world);
  scene.add(waterfront(world.waterfront || []));
  const bird=gull();scene.add(bird.root);
  const objects=world.landmarks.map(item=>landmark(item));scene.add(...objects);
  if(world.models.length) {
    const loader=import('three/addons/loaders/GLTFLoader.js').then(({GLTFLoader})=>new GLTFLoader());
    const load=id=>loader.then(value=>value.loadAsync(`./models/${id}.glb`)).then(result=>result.scene);
    const replace=(target,model)=>{
      target.traverse(object=>object.geometry?.dispose());
      target.clear();target.add(model);
    };
    if(world.models.includes('gull')) load('gull').then(model=>{
      model.scale.setScalar(2.4);
      replace(bird.shape,model);
      bird.wings=['WingLeft','WingRight'].map(name=>model.getObjectByName(name)).filter(Boolean);
    }).catch(error=>console.warn('Using procedural gull',error));
    if(world.models.includes('galata')) load('galata').then(model=>{
      const index=world.landmarks.findIndex(item=>item.id==='galata');
      replace(objects[index],model);
    }).catch(error=>console.warn('Using procedural Galata',error));
  }
  const route=['topkapi','hagia','blue','galata','maiden','bridge']
    .map(id=>world.landmarks.find(item=>item.id===id));
  const marker=new T.Mesh(new T.TorusGeometry(41,2,7,28),new T.MeshBasicMaterial({color:0xffd087}));
  scene.add(marker);
  const keys=new Set(), valid=new Set(['ArrowLeft','ArrowRight','ArrowUp','ArrowDown','KeyW','KeyS']);
  addEventListener('keydown',event=>{if(!(event.target instanceof HTMLSelectElement) && valid.has(event.code)){event.preventDefault();keys.add(event.code);}});
  addEventListener('keyup',event=>keys.delete(event.code));
  addEventListener('blur',()=>keys.clear());
  for(const button of document.querySelectorAll('[data-key]')) {
    button.addEventListener('pointerdown',event=>{button.setPointerCapture(event.pointerId);keys.add(button.dataset.key);});
    button.addEventListener('lostpointercapture',()=>keys.delete(button.dataset.key));
  }
  const resize=()=>{
    camera.aspect=innerWidth/innerHeight;
    camera.updateProjectionMatrix();
    renderer.setSize(innerWidth,innerHeight);
  };
  resize();addEventListener('resize',resize);
  const params=new URLSearchParams(location.search);
  const testing=params.has('diagnostics');
  const referenceView=testing ? params.get('view') : null;
  let yaw,pitch,speed,checkpoint,bank;
  const position=new T.Vector3(), forward=new T.Vector3(), target=new T.Vector3();
  const ideal=new T.Vector3(), look=new T.Vector3();
  function reset() {
    if(referenceView==='uskudar') position.set(2350,142,-970);
    else if(referenceView==='adalar') position.set(6900,310,14930);
    else position.set(460,116,-580);
    const focus=referenceView==='uskudar' ? route[4] : route[0];
    yaw=referenceView==='adalar' ? Math.PI : Math.atan2(focus.position[0]-position.x,position.z-focus.position[1]);
    pitch=0;speed=24;checkpoint=0;bank=0;keys.clear();
    camera.position.set(position.x-12*Math.sin(yaw),position.y+5,position.z+12*Math.cos(yaw));
  }
  element('reset').addEventListener('click',reset);reset();
  let last=performance.now(),updateAt=0,frameMs=0,distance=0;
  const frameIntervals=[];
  renderer.setAnimationLoop(now=>{
    const elapsed=now-last;last=now;
    if (elapsed>0 && testing) {
      frameIntervals.push(elapsed);
      if(frameIntervals.length>180) frameIntervals.shift();
    }
    const dt=Math.max(0,Math.min(elapsed/1000,.05));frameMs=elapsed;
    const turn=Number(keys.has('ArrowRight'))-Number(keys.has('ArrowLeft'));
    const climb=Number(keys.has('ArrowUp'))-Number(keys.has('ArrowDown'));
    const throttle=Number(keys.has('KeyW'))-Number(keys.has('KeyS'));
    yaw+=turn*dt*1.05;
    pitch=T.MathUtils.damp(pitch,climb*.66,4,dt);
    bank=T.MathUtils.damp(bank,-turn*.58,5,dt);
    speed=T.MathUtils.clamp(speed+throttle*dt*17,12,66);
    forward.set(Math.sin(yaw)*Math.cos(pitch),Math.sin(pitch),-Math.cos(yaw)*Math.cos(pitch));
    position.addScaledVector(forward,speed*dt);
    const [west,north,east,south]=world.bounds;
    position.x=T.MathUtils.clamp(position.x,west,east);
    position.z=T.MathUtils.clamp(position.z,north,south);
    position.y=T.MathUtils.clamp(position.y,8,460);
    bird.root.position.copy(position);bird.root.rotation.set(pitch,-yaw,bank,'YXZ');
    bird.wings.forEach((wing,i)=>{wing.rotation.z=(i===0?-1:1)*Math.sin(now*.008)*.16;});
    ideal.copy(position).addScaledVector(forward,-14);ideal.y+=5.5;
    camera.position.lerp(ideal,1-Math.exp(-6*dt));
    look.copy(position).addScaledVector(forward,45);look.y-=7;
    camera.lookAt(look);
    sky.position.copy(camera.position);time.value=now/1000;
    const next=route[checkpoint];
    marker.visible=Boolean(next);
    if(next) {
      target.set(next.position[0],Math.max(82,next.height+16),next.position[1]);
      marker.position.copy(target);
      marker.rotation.y=-yaw;
      distance=Math.hypot(position.x-target.x,position.z-target.z);
      if (distance<120) checkpoint++;
    }
    if (now>=updateAt) {
      updateAt=now+95;tiles.update(position);
      for(const object of objects) object.visible=object.position.distanceToSquared(position)<3900**2;
      const bearing=(Math.round(T.MathUtils.radToDeg(yaw))%360+360)%360;
      element('altitude').value=Math.round(position.y);
      element('speed').value=Math.round(speed*3.6);
      element('bearing').value=String(bearing).padStart(3,'0');
      element('count').textContent=checkpoint<route.length?`ROTA · ${checkpoint+1}/${route.length}`:'ROTA TAMAMLANDI';
      element('target').textContent=route[checkpoint]?.name || 'Serbest uçuş';
      const heading=Math.atan2(target.x-position.x,position.z-target.z);
      const delta=Math.atan2(Math.sin(heading-yaw),Math.cos(heading-yaw));
      element('distance').textContent=checkpoint<route.length?
        `${Math.round(distance)} m · ${Math.abs(delta)<.14?'İleri':delta<0?'Sola dön':'Sağa dön'}`:
        'Boğazı keşfet';
    }
    renderer.render(scene,camera);
  });
  if(testing) window.martiDiagnostics=()=>({position:position.toArray(),yaw,checkpoint,frameMs,
    frames:[...frameIntervals],renderer:renderer.info.render.calls,coverage:world.coverage, ...tiles.stats()});
}
start().catch(fail);
