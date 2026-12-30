import { cp, mkdir } from "node:fs/promises";
import { fileURLToPath } from "node:url";
import path from "node:path";

const root=fileURLToPath(new URL("../frontend/",import.meta.url));
const dest=path.join(root,"public/cesium");
await mkdir(dest,{recursive:true});
await Promise.all(["Assets","Workers","ThirdParty","Widgets","Cesium.js"].map(file=>
  cp(path.join(root,"node_modules/cesium/Build/Cesium",file),path.join(dest,file),{recursive:true})
));
