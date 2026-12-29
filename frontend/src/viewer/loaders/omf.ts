import {BoxGeometry,InstancedMesh,Matrix4,Vector3} from "three";
import {
  BufferAttribute,
  BufferGeometry,
  Float32BufferAttribute,
  Group,
  LineSegments,
  LineBasicMaterial,
  Mesh,
  MeshStandardMaterial,
  Points,
  PointsMaterial,
} from "three";

export function omfToGroup(data: {
  volumes?: Array<{name:string;origin:number[];axes:number[][];widths:number[][];cellCount:number;volumeM3:number}>;
  surfaces: Array<{ name: string; vertices: number[][]; triangles: number[][] }>;
  pointSets: Array<{ name: string; vertices: number[][] }>;
  lineSets: Array<{ name: string; vertices: number[][]; segments: number[][] }>;
}): Group {
  const group = new Group();
  for (const surface of data.surfaces ?? []) {
    const origin=surface.vertices[0]??[0,0,0];
    const positions: number[] = [];
    for (const tri of surface.triangles) {
      for (const idx of tri) {
        const v = surface.vertices[idx];
        positions.push(v[0]-origin[0], v[1]-origin[1], v[2]-origin[2]);
      }
    }
    const geo = new BufferGeometry();
    geo.setAttribute("position", new BufferAttribute(new Float32Array(positions), 3));
    geo.computeVertexNormals();
    const mesh = new Mesh(geo, new MeshStandardMaterial({ color: "#d4a054", side: 2 }));
    mesh.position.fromArray(origin);
    mesh.name=surface.name;
    mesh.userData.layerId = surface.name;
    group.add(mesh);
  }
  for (const set of data.pointSets ?? []) {
    const positions = set.vertices.flat();
    const geo = new BufferGeometry();
    geo.setAttribute("position", new Float32BufferAttribute(positions, 3));
    const pts = new Points(geo, new PointsMaterial({ color: "#7dd3fc", size: 3 }));
    pts.userData.layerId = set.name;
    group.add(pts);
  }
  for (const set of data.lineSets ?? []) {
    const positions: number[] = [];
    for (const seg of set.segments) {
      const a = set.vertices[seg[0]];
      const b = set.vertices[seg[1]];
      positions.push(a[0], a[1], a[2], b[0], b[1], b[2]);
    }
    const geo = new BufferGeometry();
    geo.setAttribute("position", new Float32BufferAttribute(positions, 3));
    const lines = new LineSegments(geo, new LineBasicMaterial({ color: "#f97316" }));
    lines.userData.layerId = set.name;
    group.add(lines);
  }
  for(const grid of data.volumes??[]){
    const [u,v,w]=grid.axes.map(axis=>new Vector3().fromArray(axis));
    const basis=new Matrix4().makeBasis(u,v,w);
    const [xs,ys,zs]=grid.widths;
    const count=xs.length*ys.length*zs.length;
    if(count!==grid.cellCount||!count||count>5000000)throw Error("Unsupported OMF cell count: "+count);
    const geo=new BoxGeometry(1,1,1);
    const cells=new InstancedMesh(geo,new MeshStandardMaterial({color:"#ce8351",roughness:0.8}),count);
    cells.position.fromArray(grid.origin);
    cells.name=grid.name;
    cells.userData.gridVolume=grid.volumeM3;
    const matrix=new Matrix4(),center=new Vector3(),size=new Vector3();
    let z=0,i=0;
    for(const dz of zs){
      let y=0;
      for(const dy of ys){
        let x=0;
        for(const dx of xs){
          center.set(x+dx/2,y+dy/2,z+dz/2).applyMatrix4(basis);
          matrix.copy(basis).scale(size.set(dx,dy,dz)).setPosition(center);
          cells.setMatrixAt(i++,matrix);
          x+=dx;
        }
        y+=dy;
      }
      z+=dz;
    }
    cells.instanceMatrix.needsUpdate=true;
    group.add(cells);
  }
  return group;
}
