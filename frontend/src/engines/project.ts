import proj4 from "proj4";
import type {ImportedBlock} from "../viewer/importedBlocks";

export const definitions: Record<number,string>={
  32648:"+proj=utm +zone=48 +datum=WGS84 +units=m",
  32719:"+proj=utm +zone=19 +south +datum=WGS84 +units=m",
  28350:"+proj=utm +zone=50 +south +ellps=GRS80 +units=m",
  26912:"+proj=utm +zone=12 +datum=NAD83 +units=m",
  4326:"EPSG:4326",
};

export function projection(epsg:number){
  if(!definitions[epsg])throw Error("EPSG");
  const converter=proj4(definitions[epsg],"EPSG:4326");
  return (x:number,y:number,z:number)=>{
    if(epsg!==4326 && (x<100000||x>900000||y<0||y>10000000))throw Error("UTM");
    const [lon,lat]=converter.forward([x,y]);
    if(!Number.isFinite(lon+lat+z)||Math.abs(lon)>180||Math.abs(lat)>90)throw Error("WGS84");
    return {lon,lat};
  };
}

export function projectBlocks(rows:ImportedBlock[],epsg:number){
  const project=projection(epsg);
  const count=Math.min(rows.length,50000);
  return Array.from({length:count},(_,i)=>{
    // Deterministic jitter inside disjoint strata prevents aliasing with recurring phases.
    let h=Math.imul(i+1,0x9e3779b1);
    h=Math.imul(h^(h>>>16),0x85ebca6b);
    const first=Math.floor(i*rows.length/count),end=Math.floor((i+1)*rows.length/count);
    const row=rows[first+((h>>>0)%(end-first))];
    const {lon,lat}=project(row.x,row.y,row.z);
    return {lon,lat,row};
  });
}
