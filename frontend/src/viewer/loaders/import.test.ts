import {test,expect,vi} from 'vitest'
import {readFileSync} from 'node:fs'
import {loadBatch} from './files'
import {Box3} from 'three'
const read=(name:string)=>new File([new Uint8Array(readFileSync('public/samples/'+name))],name)
for(const name of ['blocks.csv','points.csv','blocks.dat','strings.str','pit.dtm','strings.dxf','survey.las','pit_shell.obj','gis.geojson']){
 test(name,async()=>{
 const [{loaded}]=await loadBatch([read(name)])
 const box=new Box3().setFromObject(loaded.group)
 expect(box.isEmpty()).toBe(false)
 if(name==='gis.geojson')expect(box.min.x).toBeGreaterThan(500000)
 })
}
const model={asset:{version:"2.0"},scenes:[{nodes:[0]}],nodes:[{mesh:0}],meshes:[{primitives:[{attributes:{POSITION:0}}]}],accessors:[{bufferView:0,componentType:5126,count:3,type:"VEC3",min:[0,0,0],max:[1,1,0]}],bufferViews:[{buffer:0,byteLength:36}]}
const bin=Buffer.from(new Float32Array([0,0,0,1,0,0,0,1,0]).buffer)
const gltf=JSON.stringify({...model,buffers:[{byteLength:36,uri:'data:application/octet-stream;base64,'+bin.toString('base64')}]})
function glb(){
 const s=JSON.stringify({...model,buffers:[{byteLength:36}]})
 const json=Buffer.from(s.padEnd(Math.ceil(s.length/4)*4))
 const hdr=(...n:number[])=>Buffer.from(new Uint32Array(n).buffer)
 return new Uint8Array(Buffer.concat([hdr(0x46546c67,2,28+json.length+36,json.length,0x4e4f534a),json,hdr(36,0x004e4942),bin]))
}
for(const [name,value] of Object.entries({
 "test.tsv":"x\ty\tz\n2\t3\t4",
 "test.json":'{"positions":[0,0,0,1,0,0,0,1,0],"indices":[0,1,2]}',
 "test.ply":"ply\nformat ascii 1.0\nelement vertex 3\nproperty float x\nproperty float y\nproperty float z\nelement face 1\nproperty list uchar int vertex_indices\nend_header\n0 0 0\n1 0 0\n0 1 0\n3 0 1 2\n",
 "test.stl":"solid test\nfacet normal 0 0 1\nouter loop\nvertex 0 0 0\nvertex 1 0 0\nvertex 0 1 0\nendloop\nendfacet\nendsolid test\n",
 "test.glb":glb(),"test.gltf":gltf})){
 test(name,async()=>{
 vi.stubGlobal('ProgressEvent',class {})
 try{expect(await loadBatch([new File([value],name)])).toHaveLength(1)}finally{vi.unstubAllGlobals()}
 })
}
test('collar and survey',async()=>{
 const items=await loadBatch([new File(['HoleID,X,Y,Z,EOH\nA,500000,5000000,800,100'],'collar.csv'),new File(['HoleID,MD,Azimuth,Dip\nA,0,90,-90\nA,100,90,-80'],'survey.csv')])
 expect(items[0].loaded.group.userData.drill).toBe(true)
})
for(const [name,s] of [['bad.csv','x,y,z\n1,2,3\n1,,3'],['bad.obj','# empty'],['bad.tsv','x\tx\tz\n1\t2\t3'],['bad.json','{"positions":[0,0,0,1,0,0,0,1,0],"indices":[0,1,7]}'],['bad.geojson','{"type":"Point","coordinates":[250,56]}'],['bad.dat','']]){
 test('reject '+name,async()=>{await expect(loadBatch([read('blocks.dat'),new File([s],name)])).rejects.toThrow(name)})
}
