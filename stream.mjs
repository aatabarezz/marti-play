import * as THREE from 'three';

export function streamer(scene,world) {
  const available=new Set(world.tiles);
  const loaded=new Map(), pending=new Map(), retry=new Map();
  const landMaterial=new THREE.MeshLambertMaterial({color:0xb6a47c});
  const cityMaterial=new THREE.MeshLambertMaterial({color:0xc2a58e,side:THREE.DoubleSide});
  const box=new THREE.BoxGeometry();
  const plane=new THREE.PlaneGeometry(1,1).rotateX(-Math.PI/2);
  const dummy=new THREE.Object3D();
  let errors=0;

  function instances(values,stride,mesh,transform) {
    for(let i=0;i<values.length;i+=stride) {
      transform(...values.slice(i,i+stride));
      dummy.updateMatrix();
      mesh.setMatrixAt(i/stride,dummy.matrix);
    }
    return mesh;
  }
  function make(tile) {
    const group=new THREE.Group();
    group.position.set(tile.origin[0],0,tile.origin[1]);
    const land=instances(tile.land,4,new THREE.InstancedMesh(plane,landMaterial,tile.land.length/4),
      (x,z,w,d)=>{dummy.position.set(x+w/2,0.4,z+d/2);dummy.scale.set(w,1,d);});
    group.add(land);
    if (tile.detail && tile.city.length) {
      const geometry=new THREE.BufferGeometry();
      geometry.setAttribute('position',new THREE.Float32BufferAttribute(tile.city,3));
      geometry.computeVertexNormals();
      group.add(new THREE.Mesh(geometry,cityMaterial));
    }
    if (!tile.detail && tile.city.length) {
      group.add(instances(tile.city,5,new THREE.InstancedMesh(box,cityMaterial,tile.city.length/5),
        (x,z,w,d,h)=>{dummy.position.set(x,h/2,z);dummy.scale.set(w,h,d);}));
    }
    return group;
  }
  function remove(group) {
    scene.remove(group);
    for (const mesh of group.children) {
      if(mesh.isInstancedMesh) mesh.dispose();
      else mesh.geometry.dispose();
    }
  }
  async function request(id,lod,controller) {
    try {
      const res=await fetch(`./tiles/${world.revision}/${id}-${lod}.json`,{signal:controller.signal});
      if (!res.ok) throw Error(`Tile ${res.status}`);
      const tile=await res.json();
      if (controller.signal.aborted) return;
      const group=make(tile);
      if (loaded.has(id)) remove(loaded.get(id).group);
      loaded.set(id,{group,lod}); scene.add(group);
      retry.delete(id);
    } catch(error) {
      if (error.name!=='AbortError') {errors++; retry.set(id,performance.now()+3000);}
    } finally {
      if (pending.get(id)?.controller===controller) pending.delete(id);
    }
  }
  function update(position) {
    const centerX=Math.floor(position.x/world.size), centerZ=Math.floor(position.z/world.size);
    const desired=new Map();
    for(let dx=-3;dx<=3;dx++) for(let dz=-3;dz<=3;dz++) {
      const ring=Math.max(Math.abs(dx),Math.abs(dz));
      if (ring>2 && Math.abs(dx)+Math.abs(dz)>4) continue;
      const id=`${centerX+dx}_${centerZ+dz}`;
      if (available.has(id)) desired.set(id,{ring,lod:ring<=1?'near':'far'});
    }
    for(const [id,{group}] of loaded) if(!desired.has(id)) {remove(group);loaded.delete(id);}
    for(const id of retry.keys()) if(!desired.has(id)) retry.delete(id);
    for(const [id,{controller,lod}] of pending) if(desired.get(id)?.lod!==lod) {controller.abort();pending.delete(id);}
    const queue=[...desired].sort(([,a],[,b])=>a.ring-b.ring);
    for(const [id,{lod}] of queue) {
      if (pending.size>=6) break;
      if (pending.has(id) || loaded.get(id)?.lod===lod || retry.get(id)>performance.now()) continue;
      const controller=new AbortController();
      pending.set(id,{controller,lod});
      void request(id,lod,controller);
    }
  }
  return {update,stats:()=>({active:loaded.size,pending:pending.size,errors,
    near:[...loaded.values()].filter(item=>item.lod==='near').length})};
}
