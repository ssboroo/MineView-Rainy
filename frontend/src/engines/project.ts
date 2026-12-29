import proj4 from "proj4";
import type {ImportedBlock} from "../viewer/importedBlocks";

const definitions: Record<number,string>={
  32648:"+proj=utm +zone=48 +datum=WGS84 +units=m",
  32719:"+proj=utm +zone=19 +south +datum=WGS84 +units=m",
  28350:"+proj=utm +zone=50 +south +ellps=GRS80 +units=m",
  26912:"+proj=utm +zone=12 +datum=NAD83 +units=m",
  4326:"EPSG:4326",
};

export function projectBlocks(rows:ImportedBlock[],epsg:number){
  if(!definitions[epsg])throw Error("EPSG");
  const converter=proj4(definitions[epsg],"EPSG:4326");
  const count=Math.min(rows.length,50000);
  return Array.from({length:count},(_,i)=>{
    const row=rows[Math.floor(i*rows.length/count)];
    if(epsg!==4326 && (row.x<100000||row.x>900000||row.y<0||row.y>10000000))throw Error("UTM");
    const [lon,lat]=converter.forward([row.x,row.y]);
    if(!Number.isFinite(lon+lat+row.z)||Math.abs(lon)>180||Math.abs(lat)>90)throw Error("WGS84");
    return {lon,lat,row};
  });
}
