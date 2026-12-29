import {expect,test} from "vitest";
import {InstancedMesh} from "three";
import {projectBlocks} from "../engines/project";
import {periods} from "./schedule";
import {blockSource,filterBlocks,reportBlob} from "./importedBlocks";
import {csvToObject,parseCsv} from "./loaders/csv";

const csv="X,Y,Z,DX,DY,DZ,Cu,Density,Stage\n500000,0,10,2,2,2,1,3,10\n500001,0,20,1,1,1,2,2,2\n500002,0,30,1,2,1,3,2,1";
const src=blockSource("a","a",csvToObject(parseCsv(csv)).children[0] as InstancedMesh);
test("numeric and calendar ordering with invalid data rejected",()=>{
  expect(src.periods).toEqual(["1","2","10"]);
  expect(periods(["2026 Q1","2025 Q4"])[0]).toBe("2025 Q4");
  expect(periods(["2024-02-29","2024-01-01"])[0]).toBe("2024-01-01");
  for(const bad of [["1",""],["2025-02-29"],["2026-13"],["2025 Q5"]])expect(()=>periods(bad)).toThrow();
});
test("period, mined to date and remaining preserve mass and selection",async()=>{
  const filter={stage:"2",metal:"cu" as const,rock:null,cutoff:0};
  expect(filterBlocks(src,filter).summary.tonnage).toBe(2);
  const mined=filterBlocks(src,{...filter,mode:"cumulative"});
  expect(mined.summary.tonnage).toBe(6);
  expect(await reportBlob(mined,"csv").text()).toContain("stage");
  expect(filterBlocks(src,{...filter,mode:"remaining"}).summary.tonnage).toBe(24);
  expect(filterBlocks(src,{...filter,mode:"remaining",cutoff:2}).summary.volumeM3).toBe(0);
  expect(src.mesh.count).toBe(0);
});
test("north and south UTM central meridians, WGS84 and invalid inputs",()=>{
  const r=src.rows[0];
  for(const [epsg,x,y,lon] of [[32648,500000,0,105],[32719,500000,10000000,-69],[28350,500000,10000000,117],[26912,500000,0,-111],[4326,107,0,107]]){
    const p=projectBlocks([{...r,x,y}],epsg)[0];
    expect(p.lon).toBeCloseTo(lon,6);
    expect(p.lat).toBeCloseTo(0,6);
  }
  expect(()=>projectBlocks([r],4326)).toThrow();
  expect(()=>projectBlocks([{...r,x:0}],32648)).toThrow();
});

test("map sampling avoids a fixed stride across cyclic mining periods",()=>{
  const rows=Array.from({length:10},(_,i)=>({...src.rows[0],stage:String(i+1),x:500000+i}));
  const model=Array.from({length:1000000},(_,i)=>rows[i%10]);
  const samples=projectBlocks(model,32648);
  expect(samples.length).toBe(50000);
  expect(new Set(samples.map(s=>s.row.stage)).size).toBe(10);
});
