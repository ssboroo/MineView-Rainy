import {test,expect,vi,afterEach} from 'vitest'
import {storeFile,restoreFile,objectPath} from './ProjectLibrary'
import {loadBatch} from '../viewer/loaders/files'
import {blockSource,filterBlocks,reportBlob} from '../viewer/importedBlocks'
import type {InstancedMesh} from 'three'
const project={id:'mine',epsg:32648,quotaBytes:1024,usedBytes:0,name:'test'}
const input=new File(['xc,yc,zc,dx,dy,dz,cu,density,lithology\n10,10,20,2,2,1,0.3,2,WST\n15,10,20,2,2,1,1,2.6,ORE'],'Цөм.csv')
const record={id:'01',size:input.size,name:input.name,objectKey:'datasets/mine/01-a b.csv',createdAt:''}
afterEach(()=>vi.unstubAllGlobals())
test('project save → download → render → cutoff → export',async()=>{
 const network=vi.fn().mockResolvedValueOnce(Response.json(record)).mockResolvedValueOnce(new Response(input))
 vi.stubGlobal('fetch',network)
 const item=await storeFile(project,input)
 expect(network.mock.calls[0][0]).toBe('/api/v1/projects/mine/datasets')
 expect(network.mock.calls[0][1].body.get('file').name).toBe(input.name)
 const file=await restoreFile(item)
 expect(network.mock.calls[1][0]).toBe('/api/v1/storage/objects/datasets/mine/01-a%20b.csv')
 const [data]=await loadBatch([file])
 const model=blockSource('1',file.name,data.loaded.group.children[0] as InstancedMesh)
 const result=filterBlocks(model,{metal:'cu',cutoff:0.5,rock:null})
 expect(result.summary).toMatchObject({total:2,blockCount:1,volumeM3:4,tonnage:10.4,averageGrade:1})
 const blob=reportBlob(result,'csv')
 expect(await blob.text()).toContain('ORE')
 expect(await blob.text()).not.toContain('WST')
 expect(JSON.parse(await reportBlob(result,'json').text()).source).toBe(input.name)
})
test('incomplete and rejected downloads do not become layers',async()=>{
 vi.stubGlobal('fetch',vi.fn().mockResolvedValueOnce(new Response('x')).mockResolvedValueOnce(new Response(null,{status:403})))
 await expect(restoreFile(record)).rejects.toThrow(input.name)
 await expect(restoreFile(record)).rejects.toThrow('403')
 expect(()=>objectPath('datasets/../key')).toThrow()
})
test('insufficient space prevents transfer',async()=>{
 const network=vi.fn()
 vi.stubGlobal('fetch',network)
 await expect(storeFile({...project,usedBytes:1024},input)).rejects.toThrow('413')
 expect(network).not.toHaveBeenCalled()
})
