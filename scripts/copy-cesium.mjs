import { cp, mkdir } from "node:fs/promises";
import path from "node:path";

const src = path.resolve("frontend/node_modules/cesium/Build/Cesium");
const dest = path.resolve("frontend/public/cesium");
await mkdir(dest, { recursive: true });
await cp(src, dest, { recursive: true });
console.log("Copied Cesium assets to", dest);
