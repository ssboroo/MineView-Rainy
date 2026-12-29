import {test,expect} from "vitest";
import {Vector3,Matrix4,InstancedMesh} from "three";
import {sectionPlanes} from "./geometry";
import {drillGroup} from "./loaders/drill";
import {parseCsv} from "./loaders/csv";
import {omfToGroup} from "./loaders/omf";

test("minimum curvature with unordered stations and linked assays",()=>{
  const collar=parseCsv("HoleID,X,Y,Z,EOH\nA,500000,5000000,800,100");
  const survey=parseCsv("HoleID,MD,Azimuth,Dip\nA,100,90,0\nA,0,90,-90");
  const assay=parseCsv("HoleID,From,To,Cu\nA,20,80,1.2");
  const items=drillGroup([assay,survey,collar]).children.map(c=>c.userData);
  const toe=items.find(c=>c.kind==="trace")!.toe;
  expect(toe[0]).toBeCloseTo(500000+200/Math.PI,6);
  expect(toe[2]).toBeCloseTo(800-200/Math.PI,6);
  expect(items.some(c=>c.holeId==="A" && c.cu===1.2)).toBe(true);
  expect(()=>drillGroup([collar,assay])).toThrow(/survey/);
  expect(()=>drillGroup([survey])).toThrow(/collar/);
});
test("opposed oblique planes keep the requested width",()=>{
  const c=new Vector3(1e5,2e6,700);
  const [a,b]=sectionPlanes(c,38,23,5,10);
  const m=c.clone().addScaledVector(b.normal,5);
  expect(a.normal.dot(b.normal)).toBeCloseTo(-1);
  for(const p of [a,b])expect(p.distanceToPoint(m)).toBeCloseTo(10);
});
test("rotated nonuniform grid",()=>{
  const g=omfToGroup({surfaces:[],lineSets:[],pointSets:[],volumes:[{name:"G",cellCount:2,volumeM3:36,axes:[[0,1,0],[-1,0,0],[0,0,1]],origin:[1,2,3],widths:[[1,2],[3],[4]]}]});
  const mesh=g.children[0] as InstancedMesh;
  const m=new Matrix4();
  mesh.getMatrixAt(1,m);
  expect(new Vector3().setFromMatrixPosition(m).add(mesh.position).toArray()).toEqual([-.5,4,5]);
});
