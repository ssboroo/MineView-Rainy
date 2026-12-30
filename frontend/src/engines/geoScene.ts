import type * as Cesium from "cesium";
import {Matrix4,Vector3,Mesh,Line,Points,LineSegments,InstancedMesh,type Object3D} from "three";
import type {BlockResult,BlockSource} from "../viewer/importedBlocks";
import {rampColor} from "../viewer/colors";
import {projection,projectBlocks} from "./project";

type Engine=typeof Cesium;
export function blocks(C:Engine,group:Cesium.PrimitiveCollection,source:BlockSource,result:BlockResult,epsg:number){
  const samples=projectBlocks(result.selected,epsg);
  const metal=result.summary.filter.metal;
  const solid=samples.length<=1500 && epsg!==4326;
  const points=new C.PointPrimitiveCollection();
  if(!solid)group.add(points);
  const instances:Cesium.GeometryInstance[]=[];
  const project=projection(epsg);
  let padding=0;
  const positions=samples.map(({lon,lat,row})=>{
    const position=C.Cartesian3.fromDegrees(lon,lat,row.z);
    const color=C.Color.fromCssColorString("#"+(metal?rampColor(row[metal]!/(source.maxima[metal]||1)).getHexString():"df9460"));
    const id={row,lon,lat};
    if(!solid){
      points.add({position,color,pixelSize:6,id});
    }else{
      // Grid north differs from geographic north away from the central meridian.
      const north=project(row.x,row.y+(row.y>9999999?-1:1),row.z);
      const local=C.Transforms.eastNorthUpToFixedFrame(position);
      const axis=C.Matrix4.multiplyByPoint(C.Matrix4.inverseTransformation(local,new C.Matrix4()),
        C.Cartesian3.fromDegrees(north.lon,north.lat,row.z),new C.Cartesian3());
      const sign=row.y>9999999?-1:1;
      const rotation=C.Matrix3.fromRotationZ(Math.atan2(-sign*axis.x,sign*axis.y));
      const modelMatrix=C.Matrix4.multiplyByMatrix3(local,rotation,new C.Matrix4());
      const dimensions=new C.Cartesian3(row.dx,row.dy,row.dz);
      padding=Math.max(padding,C.Cartesian3.magnitude(dimensions)/2);
      instances.push(new C.GeometryInstance({id,modelMatrix,
        geometry:C.BoxGeometry.fromDimensions({dimensions,vertexFormat:C.PerInstanceColorAppearance.VERTEX_FORMAT}),
        attributes:{color:C.ColorGeometryInstanceAttribute.fromColor(color)}}));
    }
    return position;
  });
  if(instances.length)group.add(new C.Primitive({geometryInstances:instances,asynchronous:false,
    appearance:new C.PerInstanceColorAppearance({closed:true,translucent:false})}));
  const sphere=C.BoundingSphere.fromPoints(positions);
  sphere.radius+=padding;
  return {sphere,count:positions.length,solid};
}

export function geometry(C:Engine,group:Cesium.PrimitiveCollection,objects:readonly Object3D[],epsg:number){
  const project=projection(epsg);
  const points=new C.PointPrimitiveCollection();
  group.add(points);
  const spheres:Cesium.BoundingSphere[]=[];
  const v=new Vector3();
  let remaining=200000,limited=false;
  const batches:Cesium.GeometryInstance[][]=[[],[]];
  for(const obj of objects){
    if(!(obj instanceof Mesh||obj instanceof Line||obj instanceof Points))continue;
    const g=obj.geometry,p=g.getAttribute("position");
    if(!p?.count)continue;
    obj.updateWorldMatrix(true,false);
    const material=Array.isArray(obj.material)?obj.material[0]:obj.material;
    const color=C.Color.fromCssColorString("#"+(material?.color?.getHexString()??"48cdb1"));
    if(obj instanceof InstancedMesh){
      const transform=new Matrix4();
      const stride=Math.ceil(obj.count/Math.max(1,Math.min(50000,remaining)));
      const centers:Cesium.Cartesian3[]=[];
      limited=true;
      for(let i=0;i<obj.count&&remaining;i+=stride){
        obj.getMatrixAt(i,transform);
        v.setFromMatrixPosition(transform).applyMatrix4(obj.matrixWorld);
        const {lon,lat}=project(v.x,v.y,v.z);
        const position=C.Cartesian3.fromDegrees(lon,lat,v.z);
        points.add({position,pixelSize:5,color});
        centers.push(position);
        remaining--;
      }
      if(centers.length)spheres.push(C.BoundingSphere.fromPoints(centers));
      continue;
    }
    const cloud=obj instanceof Points || p.count>remaining;
    const step=cloud?Math.ceil(p.count/Math.max(1,Math.min(50000,remaining))):1;
    if(!remaining){limited=true;break}
    if(step>1||cloud&&!(obj instanceof Points))limited=true;
    const vertices=new Float64Array(Math.ceil(p.count/step)*3);
    for(let i=0,j=0;i<p.count;i+=step,j+=3){
      v.fromBufferAttribute(p,i).applyMatrix4(obj.matrixWorld);
      const {lon,lat}=project(v.x,v.y,v.z);
      const position=C.Cartesian3.fromDegrees(lon,lat,v.z);
      vertices[j]=position.x;vertices[j+1]=position.y;vertices[j+2]=position.z;
      if(cloud)points.add({position,pixelSize:5,color});
      remaining--;
    }
    const boundingSphere=C.BoundingSphere.fromVertices(vertices);
    spheres.push(boundingSphere);
    if(cloud)continue;
    const line=obj instanceof Line;
    const count=g.index?.count??p.count;
    const index=(i:number)=>g.index?.getX(i)??i;
    const strip=line&&!(obj instanceof LineSegments);
    const indices=Uint32Array.from({length:strip?(count-1)*2:count},(_,i)=>index(strip?Math.ceil(i/2):i));
    if(!indices.length)continue;
    const attributes=new C.GeometryAttributes();
    attributes.position=new C.GeometryAttribute({componentDatatype:C.ComponentDatatype.DOUBLE,componentsPerAttribute:3,values:vertices});
    batches[+line].push(new C.GeometryInstance({
      geometry:new C.Geometry({attributes,indices,boundingSphere,primitiveType:line?C.PrimitiveType.LINES:C.PrimitiveType.TRIANGLES}),
      attributes:{color:C.ColorGeometryInstanceAttribute.fromColor(color)}
    }));
  }
  for(const geometryInstances of batches)if(geometryInstances.length)group.add(new C.Primitive({
    geometryInstances,asynchronous:false,allowPicking:false,
    appearance:new C.PerInstanceColorAppearance({flat:true,translucent:false})
  }));
  return {sphere:C.BoundingSphere.fromBoundingSpheres(spheres),count:200000-remaining,limited};
}
