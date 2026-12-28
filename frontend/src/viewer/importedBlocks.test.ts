import { describe,expect,it } from "vitest";
import { InstancedMesh, Matrix4 } from "three";
import { csvToObject,parseCsv } from "./loaders/csv";
import { blockSource,filterBlocks,reportBlob } from "./importedBlocks";

const header="ID,XC,YC,ZC,DX,DY,DZ,Density,Cu,Au,Fe,Rock";
const data=header+'\n1,1,2,3,1,1,1,2,0.1,4,10,WST\n2,5,6,7,2,1,1,3,0.5,1,40,ORE\n3,8,9,10,3,2,1,4,1.5,2,45,ORE';
const source=(text=data)=>blockSource("one","mine.csv",csvToObject(parseCsv(text)).children[0] as InstancedMesh);
describe("Imported block report",()=>{
  it("uses the rendered instances for CSV and mass-weighted JSON",async()=>{
    const model=source();
    const result=filterBlocks(model,{metal:"cu",rock:"ORE",cutoff:0.5});
    expect(result.summary).toMatchObject({blockCount:2,total:3,volumeM3:8,tonnage:30,averageGrade:1.3});
    expect(model.mesh.count).toBe(2);
    expect(model.mesh.userData.rows.map((r:{rid:number})=>r.rid)).toEqual([2,3]);
    const m=new Matrix4();
    model.mesh.getMatrixAt(1,m);
    expect([m.elements[0],m.elements[5],m.elements[10]]).toEqual([3,2,1]);
    expect(JSON.parse(await reportBlob(result,"json").text())).toEqual(result.summary);
    expect((await reportBlob(result,"csv").text()).trim().split("\r\n").map(line=>line.split(",")[0])).toEqual(["rid","2","3"]);
  });
  it("supports empty and reversible selections across fields",()=>{
    const model=source();
    expect(filterBlocks(model,{metal:"au",rock:null,cutoff:5}).summary.averageGrade).toBeNull();
    expect(model.mesh.count).toBe(0);
    expect(filterBlocks(model,{metal:"fe",rock:null,cutoff:40}).summary.tonnage).toBe(30);
    expect(filterBlocks(model,{metal:"au",rock:null,cutoff:0}).summary.tonnage).toBe(32);
    expect(model.mesh.count).toBe(3);
  });
  it("does not invent grades or density",()=>{
    const model=source(data.replace("2,0.1,4","2,,4").replace("1,3,0.5","1,,0.5"));
    expect(model.metals).toEqual(["au","fe"]);
    expect(filterBlocks(model,{metal:"au",rock:null,cutoff:0}).summary).toMatchObject({missingDensity:1,tonnage:null,averageGrade:null});
    expect(filterBlocks(model,{metal:"fe",rock:null,cutoff:45}).summary.tonnage).toBe(24);
  });
  it("accepts DAT and protects quoted lithology",async()=>{
    const model=source('x\ty\tz\tdx\tdy\tdz\tsg\tcu\tlith\n1\t2\t3\t4\t2\t1\t2.5\t0.8\t"A, ""B"""');
    const result=filterBlocks(model,{metal:"cu",rock:'A, "B"',cutoff:0});
    expect(result.summary.tonnage).toBe(20);
    expect(await reportBlob(result,"csv").text()).toContain('"A, ""B"""');
  });
  it("refuses missing coordinates or nonpositive sizes rather than silently dropping rows",()=>{
    expect(()=>source(data.replace("1,1,2,3","1,,2,3"))).toThrow(/row 2/);
    expect(()=>source(data.replace("2,1,1,3","2,0,1,3"))).toThrow(/row 3/);
  });
});

it("keeps row IDs and totals for a 100k synthetic block grid",()=>{
  const rows=Array.from({length:100000},(_,i)=>
    [i,i%100,Math.floor(i/100)%100,Math.floor(i/10000),2,2,2,2.5,i%2,0,0,"ORE"].join(","));
  const model=source(header+"\n"+rows.join("\n"));
  const {summary,selected}=filterBlocks(model,{metal:"cu",cutoff:1,rock:"ORE"});
  expect(summary).toMatchObject({total:100000,blockCount:50000,tonnage:1000000,averageGrade:1});
  expect(selected.at(-1)?.rid).toBe(100000);
  expect(model.mesh.count).toBe(selected.length);
},20000);

it("separates decimal commas from delimiters and rejects shifted columns",()=>{
  const model=source("x;y;z;dx;dy;dz;cu;density\n0;0;0;1;2;3;0,55;2,5");
  expect(filterBlocks(model,{metal:"cu",cutoff:0.55,rock:null}).summary.tonnage).toBe(15);
  expect(()=>source(data+",unexpected")).toThrow(/columns/);
});
