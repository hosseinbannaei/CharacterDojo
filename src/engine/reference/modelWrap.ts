/** Offline, dependency-free surface registration for reviewed model correspondences. */
export type Vec3 = [number, number, number];
export interface TriangleMeshData { positions: number[]; indices: number[]; }
export interface ReviewedLandmarkPair { id: string; canonicalVertex: number; referencePoint: Vec3; confidence: number; }
export interface ModelWrapOptions {
  maxDistance?: number;
  maxDisplacement?: number;
  smoothingIterations?: number;
  smoothingStrength?: number;
  rejectBackfaces?: boolean;
}
export interface ModelWrapDiagnostics {
  coverage: number;
  coveredVertices: number;
  totalVertices: number;
  rmsDisplacement: number;
  maxDisplacement: number;
  invertedFaces: number;
  anchorResiduals: Record<string, number>;
  fitScale: number;
  fitTranslation: Vec3;
  meanCorrection: Vec3;
  warnings: string[];
}
export interface ModelWrapResult { mesh: TriangleMeshData; diagnostics: ModelWrapDiagnostics; }

type V = [number, number, number];
const add = (a: V, b: V): V => [a[0]+b[0], a[1]+b[1], a[2]+b[2]];
const sub = (a: V, b: V): V => [a[0]-b[0], a[1]-b[1], a[2]-b[2]];
const mul = (a: V, s: number): V => [a[0]*s, a[1]*s, a[2]*s];
const dot = (a: V, b: V) => a[0]*b[0]+a[1]*b[1]+a[2]*b[2];
const cross = (a: V, b: V): V => [a[1]*b[2]-a[2]*b[1], a[2]*b[0]-a[0]*b[2], a[0]*b[1]-a[1]*b[0]];
const length = (a: V) => Math.sqrt(dot(a,a));
const norm = (a: V): V => { const n=length(a)||1; return mul(a,1/n); };
const at = (positions: number[], i: number): V => [positions[i*3], positions[i*3+1], positions[i*3+2]];
const finiteV = (v: Vec3) => v.length===3 && v.every(Number.isFinite);

function validateMesh(mesh: TriangleMeshData, label: string): void {
  if (!mesh.positions.length || mesh.positions.length%3) throw new Error(`${label}: positions must be non-empty XYZ triples.`);
  if (!mesh.indices.length || mesh.indices.length%3) throw new Error(`${label}: indices must contain triangles.`);
  if (!mesh.positions.every(Number.isFinite)) throw new Error(`${label}: positions must be finite.`);
  const count=mesh.positions.length/3;
  if (!mesh.indices.every(i=>Number.isInteger(i)&&i>=0&&i<count)) throw new Error(`${label}: triangle index is out of range.`);
  for(let i=0;i<mesh.indices.length;i+=3) if(new Set(mesh.indices.slice(i,i+3)).size<3) throw new Error(`${label}: degenerate index triplet.`);
}

/**
 * Register a canonical mesh to a source surface using reviewed point pairs, then project each
 * vertex to a bounded closest triangle. The transform is orientation-preserving uniform scale
 * plus translation; no source-model data is included in the returned correction.
 */
export function wrapCanonicalMesh(
  reference: TriangleMeshData,
  canonical: TriangleMeshData,
  correspondences: ReviewedLandmarkPair[],
  options: ModelWrapOptions = {},
): ModelWrapResult {
  validateMesh(reference,'reference'); validateMesh(canonical,'canonical');
  const count=canonical.positions.length/3;
  if(correspondences.length<3) throw new Error('At least three reviewed landmark pairs are required for scale and translation registration.');
  const ids=new Set<string>();
  for(const pair of correspondences) {
    if(!pair.id || ids.has(pair.id)) throw new Error(`Landmark ids must be non-empty and unique: ${pair.id}`);
    ids.add(pair.id);
    if(!Number.isInteger(pair.canonicalVertex)||pair.canonicalVertex<0||pair.canonicalVertex>=count) throw new Error(`Landmark ${pair.id} has an invalid canonical vertex.`);
    if(!finiteV(pair.referencePoint)||!Number.isFinite(pair.confidence)||pair.confidence<=0) throw new Error(`Landmark ${pair.id} has invalid point/confidence.`);
  }
  const weights=correspondences.map(c=>Math.min(1,c.confidence));
  const total=weights.reduce((a,b)=>a+b,0);
  const sourceCenter: V=[0,0,0], targetCenter: V=[0,0,0];
  correspondences.forEach((p,i)=>{
    const s=at(canonical.positions,p.canonicalVertex), w=weights[i]/total;
    sourceCenter[0]+=s[0]*w; sourceCenter[1]+=s[1]*w; sourceCenter[2]+=s[2]*w;
    targetCenter[0]+=p.referencePoint[0]*w; targetCenter[1]+=p.referencePoint[1]*w; targetCenter[2]+=p.referencePoint[2]*w;
  });
  let numerator=0, denominator=0;
  correspondences.forEach((p,i)=>{
    const a=sub(at(canonical.positions,p.canonicalVertex),sourceCenter), b=sub(p.referencePoint,targetCenter), w=weights[i];
    numerator+=w*dot(a,b); denominator+=w*dot(a,a);
  });
  const scale=numerator/Math.max(denominator,1e-12);
  if(!Number.isFinite(scale)||scale<=1e-5) throw new Error('Reviewed correspondences do not support a positive orientation-preserving scale.');
  const translation=sub(targetCenter,mul(sourceCenter,scale));
  const toRef=(p:V):V=>add(mul(p,scale),translation);
  const fromRef=(p:V):V=>mul(sub(p,translation),1/scale);
  const anchorByVertex=new Map<number,ReviewedLandmarkPair>();
  for(const p of correspondences) anchorByVertex.set(p.canonicalVertex,p);

  const maxDistance=options.maxDistance??0.18, maxDisplacement=options.maxDisplacement??0.12;
  const refPositions=reference.positions, refIndices=reference.indices;
  const candidates: Array<{point:V;distance:number}|null>=new Array(count).fill(null);
  const transformed=Array.from({length:count},(_,i)=>toRef(at(canonical.positions,i)));
  let covered=0, sqSum=0, maxObserved=0;
  const projected: V[]=transformed.map((p,i)=>{
    const anchor=anchorByVertex.get(i);
    if(anchor) {
      const point:V=[...anchor.referencePoint];
      const d=length(sub(point,p)); candidates[i]={point,distance:d};
      if(d<=maxDistance) covered++;
      sqSum+=d*d; maxObserved=Math.max(maxObserved,d);
      return point;
    }
    let best: {point:V;distance:number}|null=null;
    for(let f=0;f<refIndices.length;f+=3) {
      const ia=refIndices[f],ib=refIndices[f+1],ic=refIndices[f+2];
      const a=at(refPositions,ia),b=at(refPositions,ib),c=at(refPositions,ic);
      const q=closestPointTriangle(p,a,b,c);
      const delta=sub(p,q), d=length(delta);
      if(d>maxDistance || (best&&d>=best.distance)) continue;
      if(options.rejectBackfaces && dot(norm(cross(sub(b,a),sub(c,a))),delta)<-1e-7) continue;
      best={point:q,distance:d};
    }
    candidates[i]=best;
    if(!best) return p;
    covered++; sqSum+=best.distance*best.distance; maxObserved=Math.max(maxObserved,best.distance);
    const displacement=sub(best.point,p), d=length(displacement);
    return d>maxDisplacement?add(p,mul(displacement,maxDisplacement/d)):best.point;
  });

  // Smooth only the projected displacement field. Semantic anchors remain fixed; corrections are bounded.
  const adjacency=Array.from({length:count},()=>new Set<number>());
  for(let f=0;f<canonical.indices.length;f+=3) {
    const a=canonical.indices[f],b=canonical.indices[f+1],c=canonical.indices[f+2];
    adjacency[a].add(b);adjacency[a].add(c);adjacency[b].add(a);adjacency[b].add(c);adjacency[c].add(a);adjacency[c].add(b);
  }
  const iterations=Math.max(0,Math.min(20,Math.floor(options.smoothingIterations??3)));
  const strength=Math.max(0,Math.min(.5,options.smoothingStrength??.22));
  let deltas=projected.map((p,i)=>sub(p,transformed[i]));
  for(let pass=0;pass<iterations;pass++) {
    const next=deltas.map(d=>[...d] as V);
    for(let i=0;i<count;i++) {
      if(anchorByVertex.has(i)||!adjacency[i].size) continue;
      const avg:V=[0,0,0];
      for(const j of adjacency[i]){avg[0]+=deltas[j][0];avg[1]+=deltas[j][1];avg[2]+=deltas[j][2];}
      const inv=1/adjacency[i].size; avg[0]*=inv;avg[1]*=inv;avg[2]*=inv;
      next[i]=add(deltas[i],mul(sub(avg,deltas[i]),strength));
      const magnitude=length(next[i]); if(magnitude>maxDisplacement) next[i]=mul(next[i],maxDisplacement/magnitude);
    }
    deltas=next;
  }
  const outputPositions:number[]=[];
  let correction:V=[0,0,0], displacementSq=0, displacementMax=0;
  for(let i=0;i<count;i++) {
    // Convert the registered-space correction back into canonical coordinates and keep the runtime mesh source-free.
    const wrapped=anchorByVertex.has(i)?projected[i]:add(transformed[i],deltas[i]);
    const local=fromRef(wrapped), original=at(canonical.positions,i), delta=sub(local,original), d=length(delta);
    for(let axis=0;axis<3;axis++) if(Math.abs(local[axis])<1e-12) local[axis]=0;
    outputPositions.push(...local); correction=add(correction,delta); displacementSq+=d*d; displacementMax=Math.max(displacementMax,d);
  }
  correction=mul(correction,1/count);
  let invertedFaces=0;
  for(let f=0;f<canonical.indices.length;f+=3) {
    const ids=[canonical.indices[f],canonical.indices[f+1],canonical.indices[f+2]];
    const oa=at(canonical.positions,ids[0]),ob=at(canonical.positions,ids[1]),oc=at(canonical.positions,ids[2]);
    const na=cross(sub(ob,oa),sub(oc,oa));
    const wa=at(outputPositions,ids[0]),wb=at(outputPositions,ids[1]),wc=at(outputPositions,ids[2]);
    const nw=cross(sub(wb,wa),sub(wc,wa));
    if(length(na)<1e-10||length(nw)<1e-10||dot(na,nw)<=0) invertedFaces++;
  }
  const anchorResiduals:Record<string,number>={};
  for(const pair of correspondences) anchorResiduals[pair.id]=length(sub(toRef(at(outputPositions,pair.canonicalVertex)),pair.referencePoint));
  const warnings:string[]=[];
  const coverage=covered/count;
  if(coverage<0.8) warnings.push('Low projection coverage; review topology and correspondence before accepting.');
  if(invertedFaces) warnings.push(`${invertedFaces} faces collapsed or inverted after wrapping.`);
  if(displacementMax>maxDisplacement/scale+1e-6) warnings.push('At least one correction reached its displacement bound.');
  return {
    mesh:{positions:outputPositions,indices:[...canonical.indices]},
    diagnostics:{coverage,coveredVertices:covered,totalVertices:count,rmsDisplacement:Math.sqrt(displacementSq/count),maxDisplacement:displacementMax,invertedFaces,anchorResiduals,fitScale:scale,fitTranslation:translation,meanCorrection:correction,warnings},
  };
}

/** Closest point on triangle from Ericson, Real-Time Collision Detection. */
function closestPointTriangle(p:V,a:V,b:V,c:V):V {
  const ab=sub(b,a),ac=sub(c,a),ap=sub(p,a),d1=dot(ab,ap),d2=dot(ac,ap);
  if(d1<=0&&d2<=0)return a;
  const bp=sub(p,b),d3=dot(ab,bp),d4=dot(ac,bp);
  if(d3>=0&&d4<=d3)return b;
  const vc=d1*d4-d3*d2;
  if(vc<=0&&d1>=0&&d3<=0)return add(a,mul(ab,d1/(d1-d3)));
  const cp=sub(p,c),d5=dot(ab,cp),d6=dot(ac,cp);
  if(d6>=0&&d5<=d6)return c;
  const vb=d5*d2-d1*d6;
  if(vb<=0&&d2>=0&&d6<=0)return add(a,mul(ac,d2/(d2-d6)));
  const va=d3*d6-d5*d4;
  if(va<=0&&(d4-d3)>=0&&(d5-d6)>=0)return add(b,mul(sub(c,b),(d4-d3)/((d4-d3)+(d5-d6))));
  const denom=1/(va+vb+vc),v=vb*denom,w=vc*denom;
  return add(a,add(mul(ab,v),mul(ac,w)));
}
