import { V } from './math.js'

const coords = p => [p.X,p.Y,p.Z]

// Cap Planar Holes preserves the seam and both cap edges of the uncut Brep,
// then appends the new ring segments and vertical edges created at each kink.
export function orderPrism(k, source, lower, upper, transverse, tolerance, keep) {
  const n=lower.length, vertices=keep(source.vertices), edges=keep(source.edges), faces=keep(source.faces)
  if(n<3 || vertices.count!==2*n || edges.count!==3*n || faces.count!==n+2)return null
  const locate=p=>{
    const xyz=coords(p), hits=[]
    for(let i=0;i<n;i++){
      if(V.dist(xyz,lower[i])<=tolerance)hits.push(['A',i])
      if(V.dist(xyz,upper[i])<=tolerance)hits.push(['B',i])
    }
    return hits.length===1?hits[0]:null
  }
  const vertexLabels=Array.from({length:vertices.count},(_,i)=>locate(keep(vertices.get(i)).location))
  if(vertexLabels.some(x=>!x))return null
  const edgeIndex=new Map(), edgeLabels=[]
  for(let i=0;i<edges.count;i++){
    const e=keep(edges.get(i)),[a,ai]=vertexLabels[keep(e.startVertex).vertexIndex],[b,bi]=vertexLabels[keep(e.endVertex).vertexIndex]
    const label=a!==b && ai===bi ? 'V'+ai : a===b && (ai+1)%n===bi ? a+ai : a===b && (bi+1)%n===ai ? a+bi : null
    if(!label||edgeIndex.has(label))return null
    edgeLabels.push(label);edgeIndex.set(label,i)
  }
  const faceIndex=new Map()
  for(let i=0;i<faces.count;i++){
    const f=keep(faces.get(i)),ls=keep(f.loops)
    if(ls.count!==1)return null
    const trims=keep(keep(ls.get(0)).trims), names=[]
    for(let j=0;j<trims.count;j++)names.push(edgeLabels[keep(keep(trims.get(j)).edge).edgeIndex])
    const outer=names.find(s=>s[0]==='A'), label=names.every(s=>s[0]==='A')?'capA':names.every(s=>s[0]==='B')?'capB':outer && 'S'+outer.slice(1)
    if(!label || faceIndex.has(label))return null
    faceIndex.set(label,i)
  }
  const numbers=Array.from({length:n},(_,i)=>i), tags=(prefix,values)=>values.map(i=>prefix+i)
  const low=transverse===0?'A':'B', high=transverse===0?'B':'A'
  const edgeOrder=[...(transverse===0?[low+'0','V0']:['V0',low+'0']),high+(n-1),...tags(low,numbers.slice(1).reverse()),...tags(high,numbers.slice(0,-1)),...tags('V',numbers.slice(1))]
  const faceOrder=transverse===0?['S0','capA','capB',...tags('S',numbers.slice(1))]:['S'+(n-1),'capB','capA',...tags('S',numbers.slice(0,-1))]
  const result=keep(new k.Brep()), vs=keep(result.vertices), es=keep(result.edges), fs=keep(result.faces), ls=keep(result.loops), ts=keep(result.trims)
  for(let i=0;i<vertices.count;i++)keep(vs.add(keep(vertices.get(i)).location,tolerance))
  const newEdge=[]
  for(const label of edgeOrder){
    const pos=edgeIndex.get(label), e=keep(edges.get(pos)), curve=keep(e.toNurbsCurve())
    const next=keep(es.add(keep(e.startVertex).vertexIndex,keep(e.endVertex).vertexIndex,result.addEdgeCurve(curve),tolerance))
    newEdge[pos]=next.edgeIndex
  }
  for(const label of faceOrder){
    const old=keep(faces.get(faceIndex.get(label))), face=keep(fs.add(result.addSurface(keep(old.duplicateSurface()))))
    face.orientationIsReversed=old.orientationIsReversed
    const oldLoop=keep(keep(old.loops).get(0)), loop=keep(ls.add(oldLoop.loopType,face)), oldTrims=keep(oldLoop.trims)
    for(let j=0;j<oldTrims.count;j++){
      const tr=keep(oldTrims.get(j)), edge=newEdge[keep(tr.edge).edgeIndex]
      const nt=keep(ts.add(keep(es.get(edge)),tr.isReversed(),loop,result.addTrimCurve(keep(tr.toNurbsCurve()))))
      nt.isoStatus=tr.isoStatus;nt.setTolerances(tolerance,tolerance)
    }
  }
  result.setTolerancesBoxesAndFlags(false,false,false,false,true,true,true,true)
  return result.isValid && result.isSolid ? result : null
}
