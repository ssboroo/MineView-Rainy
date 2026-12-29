import {BufferGeometry,CylinderGeometry,Group,Line,LineBasicMaterial,Mesh,MeshStandardMaterial,SphereGeometry,Vector3} from "three";
import {rampColor,lithologyColor} from "../colors";
import type {CsvTable} from "./csv";

interface Station {md:number; direction:Vector3}
interface Sample {from:number;to:number;cu?:number;au?:number;fe?:number;lithology:string}
interface Hole {collar?:Vector3; end?:number; initial?:Vector3; stations:Station[]; samples:Sample[]}

export function direction(az:number,dip:number) {
  if(!Number.isFinite(az)||az<0||az>360||!Number.isFinite(dip)||Math.abs(dip)>90) throw Error("Invalid azimuth/dip");
  const a=az*Math.PI/180, d=dip*Math.PI/180;
  return new Vector3(Math.sin(a)*Math.cos(d),Math.cos(a)*Math.cos(d),Math.sin(d));
}

// Integrate a great-circle interpolation of the two unit tangents over measured depth.
export function advance(a:Vector3,b:Vector3,length:number,fraction=1) {
  const angle=a.angleTo(b);
  if(angle>Math.PI-1e-7) throw Error("Ambiguous 180 degree survey turn");
  if(angle<1e-7) return a.clone().multiplyScalar(length*fraction);
  const tangent=b.clone().addScaledVector(a,-Math.cos(angle)).normalize();
  const theta=fraction*angle;
  return a.clone().multiplyScalar(Math.sin(theta)).addScaledVector(tangent,2*Math.sin(theta/2)**2).multiplyScalar(length/angle);
}

export function drillGroup(tables:CsvTable[]) {
  const holes=new Map<string,Hole>();
  for(const table of tables){
    const names=table.headers.map(h=>h.toLowerCase().replace(/[^a-z0-9]/g,""));
    for(const [i,row] of table.rows.entries()){
      const val=(...keys:string[])=>row[names.findIndex(n=>keys.includes(n))]?.trim();
      const id=val("hole","holeid","bhid","dhid","id","drillholeid");
      if(!id) throw Error("Missing HoleID, row "+(i+2));
      const number=(...keys:string[])=>{
        const value=val(...keys);
        if(!value) return undefined;
        const x=Number(value.replace(",","."));
        if(!Number.isFinite(x)) throw Error(id+": "+keys[0]+" row "+(i+2));
        return x;
      };
      const h:Hole=holes.get(id)??{stations:[],samples:[]};
      holes.set(id,h);
      const x=number("x","east","easting","xc","xcentre","xmorig"),y=number("y","north","northing","yc","ycentre","ymorig"),z=number("z","elev","elevation","rl","zc","zcentre","zmorig");
      const from=number("from","fromm","depthfrom"),to=number("to","tom","depthto");
      const az=number("az","azm","azi","azimuth","bearing"),dip=number("dip","dipdeg");
      const depth=number("md","at","depth","measureddepth","depthm");
      if(x!==undefined||y!==undefined||z!==undefined){
        if(x===undefined||y===undefined||z===undefined)throw Error(id+": incomplete collar XYZ");
        const collar=new Vector3(x,y,z);
        if(h.collar && (!h.collar.equals(collar)||from===undefined))throw Error(id+": duplicate collar");
        h.collar=collar;
        h.end=number("eoh","totaldepth","length","maxdepth","enddepth")??depth??h.end;
        if(h.end!==undefined && h.end<=0)throw Error(id+": invalid EOH");
      }
      if(az!==undefined||dip!==undefined){
        if(az===undefined||dip===undefined)throw Error(id+": azimuth and dip required");
        const d=direction(az,dip);
        if(x!==undefined)h.initial=d;
        else {
          if(depth===undefined||depth<0)throw Error(id+": invalid survey MD");
          h.stations.push({md:depth,direction:d});
        }
      } else if(x===undefined && from===undefined) throw Error(id+": missing survey azimuth/dip");
      if(from!==undefined||to!==undefined){
        if(from===undefined||to===undefined||from<0||to<=from)throw Error(id+": invalid FROM/TO");
        h.samples.push({from,to,cu:number("cu","cupct"),au:number("au","augt"),fe:number("fe","fepct"),lithology:val("lith","lithology","rock","code")??""});
      }
    }
  }
  const group=new Group();
  const tube=new CylinderGeometry(0.45,0.45,1,8).rotateX(Math.PI/2);
  const sphere=new SphereGeometry(1,10,8);
  for(const [id,h] of holes){
    if(!h.collar)throw Error(id+": missing collar XYZ");
    const marker=new Mesh(sphere,new MeshStandardMaterial({color:0xffffff}));
    marker.position.copy(h.collar);marker.userData={kind:"collar",holeId:id}; group.add(marker);
    const s=h.stations.sort((a,b)=>a.md-b.md);
    h.samples.sort((a,b)=>a.from-b.from);
    const last=Math.max(s.at(-1)?.md??0,h.samples.at(-1)?.to??0);
    const end=h.end??last;
    if(last>end)throw Error(id+": MD exceeds EOH");
    if(!end) continue;
    if(!s.length&&!h.initial)throw Error(id+": missing survey or collar azimuth/dip");
    if(s[0]?.md!==0)s.unshift({md:0,direction:h.initial??s[0].direction});
    if(s.at(-1)!.md<end)s.push({md:end,direction:s.at(-1)!.direction});
    const coords=[h.collar];
    for(let j=1;j<s.length;j++){
      const prev=s[j-1],next=s[j],length=next.md-prev.md;
      if(!length)throw Error(id+": duplicate survey MD "+next.md);
      coords.push(coords[j-1].clone().add(advance(prev.direction,next.direction,length)));
    }
    const at=(md:number)=>{
      let lo=0,hi=s.length-1;
      while(hi-lo>1){const k=(lo+hi)>>1;if(s[k].md<=md)lo=k;else hi=k;}
      const length=s[hi].md-s[lo].md;
      return coords[lo].clone().add(advance(s[lo].direction,s[hi].direction,length,(md-s[lo].md)/length));
    };
    const depths=[0];
    for(let j=1;j<s.length;j++){
      const start=s[j-1],stop=s[j];
      const n=Math.max(1,Math.ceil(start.direction.angleTo(stop.direction)*36/Math.PI));
      for(let k=1;k<=n;k++)depths.push(start.md+(stop.md-start.md)*k/n);
    }
    const trace=new Line(new BufferGeometry().setFromPoints(depths.map(md=>at(md).sub(h.collar!))),new LineBasicMaterial({color:0x7dd3fc}));
    trace.position.copy(h.collar);
    trace.userData={kind:"trace",holeId:id,toe:coords.at(-1)!.toArray()};group.add(trace);
    let cursor=0,previous=0;
    for(const sample of h.samples){
      if(sample.from<previous)throw Error(id+": overlapping assay intervals");
      previous=sample.to;
      while(cursor<depths.length && depths[cursor]<=sample.from)cursor++;
      const cuts=[sample.from];
      while(cursor<depths.length && depths[cursor]<sample.to)cuts.push(depths[cursor++]);
      cuts.push(sample.to);
      const grade=sample.cu??sample.au??sample.fe;
      const mat=new MeshStandardMaterial({color:grade===undefined?lithologyColor(sample.lithology):rampColor(grade/(sample.fe!==undefined&&sample.cu===undefined&&sample.au===undefined?60:2))});
      for(let k=1;k<cuts.length;k++){
        const a=at(cuts[k-1]),b=at(cuts[k]);
        const seg=new Mesh(tube,mat);
        seg.position.lerpVectors(a,b,0.5);seg.scale.z=a.distanceTo(b);seg.lookAt(b);
        seg.userData={...sample,holeId:id,kind:"interval"};group.add(seg);
      }
    }
  }
  return group;
}
