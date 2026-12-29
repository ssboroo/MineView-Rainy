import {Mesh,Plane,Vector3} from "three";

// Strike clockwise from north, signed tilt of the horizontal normal toward +Z.
export function sectionPlanes(center:Vector3,azimuth:number,dip:number,offset:number,half:number){
  const a=azimuth*Math.PI/180,d=dip*Math.PI/180;
  const n=new Vector3(Math.cos(a)*Math.cos(d),-Math.sin(a)*Math.cos(d),Math.sin(d)).normalize();
  const position=n.dot(center)+offset;
  return [new Plane(n.clone().negate(),position+half),new Plane(n,half-position)];
}

export function triangles(mesh:Mesh){
  mesh.updateWorldMatrix(true,false);
  const p=mesh.geometry.getAttribute("position");
  const index=mesh.geometry.index;
  const length=index?.count??p.count;
  if(length%3!==0||length>900000)throw Error("Expected ≤ 300 000 triangles");
  const result=new Float64Array(length*3);
  const v=new Vector3();
  for(let i=0;i<length;i++){
    v.fromBufferAttribute(p,index?index.getX(i):i).applyMatrix4(mesh.matrixWorld).toArray(result,i*3);
  }
  return result;
}
