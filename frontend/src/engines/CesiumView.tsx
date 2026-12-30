import {useEffect,useRef,useState} from "react";
import type * as Cesium from "cesium";
import "cesium/Build/Cesium/Widgets/widgets.css";
import type {BlockResult,BlockSource,ImportedBlock} from "../viewer/importedBlocks";
import type {MineViewer} from "../viewer/MineViewer";
import type {Lang,LayerState} from "../types";
import {t,layerName} from "../i18n";
import {link} from "../Brand";
import {blocks,geometry} from "./geoScene";

type Engine=typeof Cesium;
declare global {interface Window {CESIUM_BASE_URL?:string;Cesium?:Engine}}
let pending:Promise<Engine>|undefined;
function load(){
  window.CESIUM_BASE_URL="/cesium/";
  if(window.Cesium)return Promise.resolve(window.Cesium);
  return pending??=new Promise<Engine>((resolve,reject)=>{
    const script=document.createElement("script");
    script.src="/cesium/Cesium.js";
    script.onload=()=>window.Cesium?resolve(window.Cesium):reject(Error("CesiumJS"));
    script.onerror=reject;
    document.head.append(script);
  }).catch(e=>{pending=undefined;throw e});
}

type MapState={C:Engine;v:Cesium.Viewer;sat:Cesium.ImageryLayer};
interface Props{
  epsg:number;epsgLon:number;epsgLat:number;lang:Lang;layers:LayerState[];viewer:MineViewer|null;
  source?:BlockSource;sources:BlockSource[];result?:BlockResult;select:(id:string)=>void;
  cutoff?:(n:number)=>void;openSection:()=>void;upload?:()=>void;
}
export default function CesiumView({epsg,epsgLon,epsgLat,lang,layers,viewer,source,sources,result,select,cutoff,openSection,upload}:Props){
  const ref=useRef<HTMLDivElement>(null);
  const [map,setMap]=useState<MapState>();
  const [retry,restart]=useState(0);
  const [failed,fail]=useState(false);
  const [satellite,setSatellite]=useState(true);
  const [offline,setOffline]=useState(false);
  const [terrain,setTerrain]=useState("WGS84");
  const [xray,setXray]=useState(true);
  const [counts,setCounts]=useState<Record<string,string>>({});
  const [pick,setPick]=useState<{row:ImportedBlock;lon:number;lat:number}>();
  const targetRef=useRef<Cesium.Cartesian3|undefined>(undefined);
  const bounds=useRef(new Map<string,Cesium.BoundingSphere>());
  const frame=useRef("");
  const focus=useRef<(top?:boolean,id?:string)=>void>(()=>{});
  useEffect(()=>{
    let dead=false,v:Cesium.Viewer|undefined;
    fail(false);setOffline(false);setTerrain("WGS84");frame.current="";
    void load().then(C=>{
      if(dead||!ref.current)return;
      const instance=new C.Viewer(ref.current,{
        baseLayer:false,baseLayerPicker:false,animation:false,timeline:false,geocoder:false,
        homeButton:false,sceneModePicker:false,navigationHelpButton:false,fullscreenButton:false,
        selectionIndicator:false,infoBox:false,requestRenderMode:true,maximumRenderTimeChange:Infinity,
        terrainProvider:new C.EllipsoidTerrainProvider(),showRenderLoopErrors:false
      });
      v=instance;
      const scene=v.scene;
      scene.renderError.addEventListener((_scene:unknown,error:unknown)=>{if(!dead){console.error(error);fail(true)}});
      scene.globe.baseColor=C.Color.fromCssColorString("#173a40");
      scene.screenSpaceCameraController.minimumZoomDistance=.5;
      scene.screenSpaceCameraController.enableCollisionDetection=true;
      instance.screenSpaceEventHandler.setInputAction((event:{position:Cesium.Cartesian2})=>{
        const id=scene.pick(event.position)?.id;
        setPick(id?.row?id:undefined);
      },C.ScreenSpaceEventType.LEFT_CLICK);
      const provider=new C.UrlTemplateImageryProvider({
        url:"https://server.arcgisonline.com/ArcGIS/rest/services/World_Imagery/MapServer/tile/{z}/{y}/{x}",
        maximumLevel:18,credit:"Esri World Imagery"
      });
      const sat=instance.imageryLayers.addImageryProvider(provider);
      provider.errorEvent.addEventListener(()=>{if(!dead&&sat.show){setOffline(true);setSatellite(false);sat.show=false;scene.requestRender()}});
      void C.TileMapServiceImageryProvider.fromUrl(C.buildModuleUrl("Assets/Textures/NaturalEarthII/"))
        .then(p=>{if(!dead){instance.imageryLayers.addImageryProvider(p,0);scene.requestRender()}})
        .catch(()=>{if(!dead)setOffline(true)});
      const url=import.meta.env.VITE_TERRAIN_URL;
      if(url)void C.CesiumTerrainProvider.fromUrl(url).then(p=>{
        if(!dead){instance.terrainProvider=p;setTerrain("Terrain");scene.requestRender()}
      }).catch(()=>{if(!dead)setTerrain("WGS84 · Terrain ⚠")});
      setMap({v:instance,C,sat});
    }).catch(error=>{if(!dead){console.error(error);fail(true)}});
    return ()=>{dead=true;v?.destroy();focus.current=()=>{}};
  },[retry]);

  useEffect(()=>{
    if(!map||map.v.isDestroyed())return;
    map.sat.show=satellite;
    map.v.scene.globe.depthTestAgainstTerrain=!xray;
    map.v.scene.requestRender();
  },[map,satellite,xray]);

  useEffect(()=>{
    if(!map||map.v.isDestroyed())return;
    const {C,v}=map;
    const root=new C.PrimitiveCollection();
    v.scene.primitives.add(root);
    const labels:Record<string,string>={};
    const spheres=bounds.current;
    spheres.clear();setPick(undefined);
    for(const layer of layers){
      if(!layer.visible||layer.kind==="blocks"&&layer.id!==source?.id)continue;
      const group=new C.PrimitiveCollection();
      root.add(group);
      try{
        if(layer.kind==="blocks"&&source&&result){
          const b=blocks(C,group,source,result,epsg);
          labels[layer.id]=(b.solid?"▣ ":"• ")+b.count+" / "+result.summary.blockCount;
          if(b.count)spheres.set(layer.id,b.sphere);
        }else if(layer.kind!=="blocks"){
          const g=geometry(C,group,viewer?.mapObjects(layer.id)??[],epsg);
          labels[layer.id]=(g.limited?"≈ ":"")+g.count;
          if(g.count)spheres.set(layer.id,g.sphere);
        }
      }catch(error){
        root.remove(group);
        labels[layer.id]="⚠ EPSG:"+epsg+" · X / Y / Z";
        console.warn(layer.nameEn,error);
      }
    }
    setCounts(labels);
    focus.current=(top=false,id=source?.id)=>{
      const sphere=(id&&spheres.get(id))||(spheres.size?C.BoundingSphere.fromBoundingSpheres([...spheres.values()]):
        new C.BoundingSphere(C.Cartesian3.fromDegrees(epsgLon,epsgLat),1200));
      targetRef.current=sphere.center;
      const aspect=Math.max(1,v.canvas.clientWidth)/Math.max(1,v.canvas.clientHeight);
      const altitude=C.Cartographic.fromCartesian(sphere.center)?.height??0;
      const range=Math.max(8,(2-altitude)/Math.sin(.85),sphere.radius*2.35*Math.max(aspect,1/aspect));
      v.camera.cancelFlight();
      v.camera.viewBoundingSphere(sphere,new C.HeadingPitchRange(top?0:.35,top?-Math.PI/2:-.85,range));
      v.camera.lookAtTransform(C.Matrix4.IDENTITY);
      v.scene.requestRender();
    };
    const key=JSON.stringify([epsg,source?.id,...spheres.keys()]);
    if(frame.current!==key){focus.current();frame.current=key}
    v.scene.requestRender();
    return ()=>{if(!v.isDestroyed())v.scene.primitives.remove(root)};
  },[map,epsg,epsgLon,epsgLat,source,result,layers,viewer]);

  function zoom(direction:number){
    if(!map||map.v.isDestroyed())return;
    const {v,C}=map;
    const target=v.camera.pickEllipsoid(new C.Cartesian2(v.canvas.clientWidth/2,v.canvas.clientHeight/2));
    const distance=targetRef.current??target;
    const step=distance?C.Cartesian3.distance(v.camera.positionWC,distance):v.camera.positionCartographic.height;
    v.camera.zoomIn(direction*Math.max(.25,step*.25));
    v.scene.requestRender();
  }
  const metal=result?.summary.filter.metal;
  return <><div className="engine-view" ref={ref} key={retry}/>
    <section className="mapPanel">
      <div className="geo-row"><strong>CesiumJS · EPSG:{epsg} · {terrain}</strong>
        <a href={link("docs",lang)+"#cesium"} target="_blank" rel="noopener">{t(lang,"help")} ↗</a></div>
      {failed?<button role="alert" onClick={()=>{setMap(undefined);restart(n=>n+1)}}>{t(lang,"recoverView")}</button>:!map?<small>{t(lang,"loading")}</small>:<>
        <div className="geo-row">
          <button title={t(lang,"reset")} onClick={()=>focus.current()}>◎</button>
          <button onClick={()=>focus.current(true)}>{t(lang,"plan")}</button>
          <button onClick={()=>zoom(1)}>＋</button><button onClick={()=>zoom(-1)}>−</button>
          <button data-testid="geo-section" onClick={openSection}>{t(lang,"live")} →</button>
        </div>
        <div className="geo-row">
          <label><input type="checkbox" checked={satellite} onChange={e=>{setOffline(false);setSatellite(e.target.checked)}}/>{t(lang,"satellite")}</label>
          <label><input type="checkbox" checked={xray} onChange={e=>setXray(e.target.checked)}/>{t(lang,"xray")}</label>
        </div>
        {offline&&<small role="status">{t(lang,"networkFailed")} · Natural Earth</small>}
        {!layers.length&&upload&&<button onClick={upload}>{t(lang,"upload")}</button>}
        {sources.length>1&&<select value={source?.id} onChange={e=>select(e.target.value)}>{sources.map(s=><option key={s.id} value={s.id}>{s.name}</option>)}</select>}
        {layers.filter(l=>l.kind!=="blocks"||l.id===source?.id).map(l=>
          <div key={l.id} className="geo-row">
            <label><input type="checkbox" checked={l.visible} onChange={e=>viewer?.setLayerVisible(l.id,e.target.checked)}/>{layerName(lang,l.nameMn,l.nameEn)}</label>
            <button data-testid="geo-count" title={t(lang,"zoomLayer")} disabled={!bounds.current.has(l.id)} onClick={()=>focus.current(false,l.id)}>{counts[l.id]??"—"}</button>
          </div>)}
        {metal&&source&&result&&<label>{metal.toUpperCase()} · {t(lang,"cutoff")} ({result.summary.gradeUnit})
          <input type="number" min="0" step="any" disabled={!cutoff} key={source.id+metal} defaultValue={result.summary.filter.cutoff} onChange={e=>{if(e.target.validity.valid&&e.target.value!=="")cutoff?.(+e.target.value)}}/>
        </label>}
        {pick&&<output>{pick.lon.toFixed(6)}°, {pick.lat.toFixed(6)}°<br/>X {pick.row.x} · Y {pick.row.y} · Z {pick.row.z} m<br/>{pick.row.lithology} {metal&&metal.toUpperCase()+" "+pick.row[metal]+" "+result?.summary.gradeUnit}</output>}
      </>}
    </section></>;
}
