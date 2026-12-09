import {owned} from './model.js'
import {V} from './math.js'
import {closestEdge,topologyOf,cageMesh} from './cad-native17.js'
import {meshTopology} from './cad-mesh-edit.js'
import {group,H,N,O,P,put,replace,lerp,surfaceOf} from './cad-geometry19.js'
import {toNewKernel,toEditorKernel} from './cad-kernel-bridge.js'

const family=group('Reparació i topologia de malles')
const boundary=H('Aresta nua del contorn')
export const mesh19={
  Fill:family('Tanca un contorn de malla amb una cara o un ventall pla',[boundary]),
  PatchSingleFace:family('Tapa un forat triangular o quadrangular amb una sola cara',[boundary]),
  Bridge:family('Connecta dos contorns oberts amb files de quadrilàters',[boundary,boundary,N('Nombre de trams')]),
  Stitch:family('Cus dos vèrtexs al mateix punt en una malla',[H('Primer vèrtex'),H('Segon vèrtex'),P('Posició de la sutura')]),
  MatchMeshEdge:family('Ajusta i uneix dues arestes nues dins la tolerància indicada',[boundary,boundary,N('Tolerància màxima')]),
  InsertPoint:family('Insereix un vèrtex sobre una aresta i divideix les cares incidents',[H('Posició del punt a l’aresta')]),
  MeshRepair:family('Repara cares duplicades, degenerades i incoherències d’orientació de malla',[],1),
  RemoveAllNakedMicroEdges:family('Elimina les arestes nues menors que la tolerància del model',[],1),
  QuadRemesh:family('Construeix una malla de quadrilàters amb un nombre objectiu de cares',[O('Superfície sense retallar o malla rectangular plana'),N('Nombre aproximat de quadrilàters')]),
}
const edgeKey=(a,b)=>a<b?a+'/'+b:b+'/'+a
function nakedRing(d,p){
  const open=[...d.edges.values()].filter(e=>e.faces.length===1)
  if(!open.length)throw Error('La malla no té vores nues.')
  const e=closestEdge({P:d.P,edges:open},p),next=new Map(),degree=new Map()
  for(const edge of open){
    const face=d.F[edge.faces[0]],i=face.indexOf(edge.a),forward=face[(i+1)%face.length]===edge.b
    const a=forward?edge.a:edge.b,b=forward?edge.b:edge.a
    if(!next.has(a))next.set(a,[]);next.get(a).push(b)
    degree.set(a,(degree.get(a)||0)+1);degree.set(b,(degree.get(b)||0)+1)
  }
  const ring=[e.a],seen=new Set(ring)
  while(true){
    const prev=ring.at(-1),to=next.get(prev)
    if(degree.get(prev)!==2||to?.length!==1)throw Error('El contorn té una ramificació o cares amb orientació inconsistent.')
    if(to[0]===ring[0])break
    if(seen.has(to[0]))throw Error('El contorn es creua.')
    ring.push(to[0]);seen.add(to[0])
  }
  if(ring.length<3)throw Error('El contorn té menys de tres vèrtexs.')
  return ring
}
function meshEditData(m,id,t){
  const d=topologyOf(m,id,t)
  if(d.isSubD)throw Error('Aquesta variant topològica està disponible sobre malles. Converteix una còpia del control net a malla per editar-la.')
  return d
}
function appendVertex(mesh,p,weights,t){
  const verts=t(mesh.vertices()),cols=t(mesh.vertexColors()),uv=t(mesh.textureCoordinates()),norm=t(mesh.normals()),n=verts.count
  if([cols.count,uv.count,norm.count].some(c=>c!==0&&c!==n))throw Error('Canals de vèrtex incomplets.')
  const i=verts.add(...p)
  if(i!==n)throw Error('No es pot afegir el vèrtex de malla.')
  verts.setPoint3dAt(i,p)
  if(cols.count){
    const color={}
    for(const channel of ['r','g','b','a'])color[channel]=Math.round(weights.reduce((a,[j,w])=>a+w*(cols.get(j)[channel]??255),0))
    cols.add(color.r,color.g,color.b);cols.set(i,color)
  }
  if(uv.count){const coord=[0,0];for(const [j,w] of weights){const val=uv.get(j);for(let q=0;q<2;q++)coord[q]+=val[q]*w}uv.add(...coord)}
  if(norm.count){const a=weights.reduce((n,[j,w])=>V.add(n,V.mul(norm.get(j),w)),[0,0,0]);norm.add(...(Math.hypot(...a)>1e-9?V.unit(a):[0,0,1]))}
  return i
}
function rebuild(m,id,rows,edit,t){
  m.editable([id])
  return m.withObject(id,(g,attr)=>{
    if(g.hasCachedTextureCoordinates)throw Error('La malla conté canals de textura en memòria que no es poden remostrejar.')
    if(m.subdKernel){const newer=toNewKernel(m,g,t);if(newer.getNgonAndFacesCount()!==rows.originalCount)throw Error('La malla conté grups n-gon que cal desagrupar abans de canviar les cares.')}
    const mesh=t(g.duplicate());edit?.(mesh)
    const fs=t(mesh.faces());fs.clear()
    for(const row of rows.faces){
      if(new Set(row).size!==row.length)throw Error('L’edició produiria una cara degenerada.')
      if(row.length===3)fs.addTriFace(...row);else if(row.length===4)fs.addQuadFace(...row);else throw Error('Només es poden desar triangles o quadrilàters.')
    }
    mesh.destroyTopology();mesh.destroyPartition();mesh.destroyTree();t(mesh.normals()).computeNormals()
    if(!mesh.isValid)throw Error('L’edició no produeix una malla vàlida.')
    return replace(m,id,mesh,attr)
  })
}
function fill(d,ring,single,tol){
  const reversed=[...ring].reverse()
  if(ring.length<=4)return [reversed]
  if(single)throw Error('Una sola cara de malla requereix tres o quatre vèrtexs.')
  const pts=reversed.map(i=>d.P[i]),n=V.unit(pts.reduce((v,p,i)=>V.add(v,V.cross(p,pts[(i+1)%pts.length])),[0,0,0]))
  if(pts.some(p=>Math.abs(V.dot(n,V.sub(p,pts[0])))>tol)||pts.some((p,i)=>V.dot(n,V.cross(V.sub(pts[(i+1)%pts.length],p),V.sub(pts[(i+2)%pts.length],pts[(i+1)%pts.length])))<=0))throw Error('Per a contorns de més de quatre arestes cal un polígon pla estrictament convex.')
  return reversed.slice(1,-1).map((j,k)=>[reversed[0],j,reversed[k+2]])
}
function quadGrid(m,id,count,t){
  if(!Number.isInteger(count)||count<1||count>100000)throw Error('Nombre objectiu entre 1 i 100.000.')
  return m.withObject(id,g=>{
    let point
    if(g instanceof m.r.Mesh){
      const d=topologyOf(m,id,t),ring=nakedRing(d,d.P[0]),boundaryCount=[...d.edges.values()].filter(e=>e.faces.length===1).length
      if(ring.length!==boundaryCount)throw Error('La malla té altres vores o forats.')
      const corners=ring.filter((v,i)=>{const a=d.P[ring[(i+ring.length-1)%ring.length]],b=d.P[v],c=d.P[ring[(i+1)%ring.length]];return Math.hypot(...V.cross(V.unit(V.sub(b,a)),V.unit(V.sub(c,b))))>1e-7})
      if(corners.length!==4)throw Error('El contorn de la malla ha de ser quadrangular i pla.')
      const [a,b,c,e]=corners.map(i=>d.P[i]),n=V.unit(V.cross(V.sub(b,a),V.sub(e,a))),tol=m.settings.modelAbsoluteTolerance
      if(d.P.some(p=>Math.abs(V.dot(V.sub(p,a),n))>tol))throw Error('La malla no és plana.')
      const poly=[a,b,c,e];if(poly.some((p,i)=>V.dot(n,V.cross(V.sub(poly[(i+1)%4],p),V.sub(poly[(i+2)%4],poly[(i+1)%4])))<=0))throw Error('El contorn quadrangular ha de ser convex.')
      const area=ps=>Math.abs(V.dot(n,ps.reduce((acc,p,i)=>V.add(acc,V.cross(p,ps[(i+1)%ps.length])),[0,0,0])))/2
      if(Math.abs(area(poly)-d.F.reduce((sum,row)=>sum+area(row.map(i=>d.P[i])),0))>tol*Math.max(1,V.dist(a,c)))throw Error('El domini original conté solapaments o buits.')
      point=(u,v)=>lerp(lerp(a,b,u),lerp(e,c,u),v)
    }else{
      const s=surfaceOf(m,g,t),U=s.domain(0),W=s.domain(1)
      if(s.isClosed(0)||s.isClosed(1)||[0,1,2,3].some(i=>s.isSingular(i)))throw Error('Aquest quadrangulador requereix una carta superficial regular oberta.')
      point=(u,v)=>s.pointAt(U[0]+u*(U[1]-U[0]),W[0]+v*(W[1]-W[0]))
    }
    function lineLength(horizontal){let prev=point(horizontal?0:.5,horizontal?.5:0),length=0;for(let i=1;i<=24;i++){const p=point(horizontal?i/24:.5,horizontal?.5:i/24);length+=V.dist(prev,p);prev=p}return length}
    const ux=lineLength(true),vy=lineLength(false)
    if(Math.min(ux,vy)<=m.settings.modelAbsoluteTolerance)throw Error('Domini degenerat.')
    const nx=Math.max(1,Math.min(count,Math.round(Math.sqrt(count*ux/vy)))),ny=Math.max(1,Math.round(count/nx)),P=[],F=[]
    for(let i=0;i<=nx;i++)for(let j=0;j<=ny;j++)P.push(point(i/nx,j/ny))
    for(let i=0;i<nx;i++)for(let j=0;j<ny;j++){const a=i*(ny+1)+j;F.push([a,a+ny+1,a+ny+2,a+1])}
    return put(m,cageMesh(m.r,{P,F},t),t,'Remallat quadrangular')
  })
}
function closestVertex(d,p){let closest=0;for(let i=1;i<d.P.length;i++)if(V.dist(p,d.P[i])<V.dist(p,d.P[closest]))closest=i;return closest}
function checkedWinding(d,rows){
  const edges=new Map(),orient=new Map(),adj=rows.map(()=>[])
  for(const [fi,row] of rows.entries())row.forEach((a,i)=>{const b=row[(i+1)%row.length],key=edgeKey(a,b);if(!edges.has(key))edges.set(key,[]);edges.get(key).push([fi,a<b?1:-1])})
  for(const uses of edges.values()){if(uses.length>2)throw Error('La malla conté una aresta no múltiple difícil de reparar automàticament.');if(uses.length===2){const [a,b]=uses;adj[a[0]].push([b[0],a[1]===b[1]]);adj[b[0]].push([a[0],a[1]===b[1]])}}
  for(let i=0;i<rows.length;i++)if(!orient.has(i)){const q=[i];orient.set(i,false);while(q.length){const j=q.pop();for(const [k,change] of adj[j]){const flip=orient.get(j)!==change;if(orient.has(k)&&orient.get(k)!==flip)throw Error('La component de malla no és orientable.');if(!orient.has(k)){orient.set(k,flip);q.push(k)}}}}
  return rows.map((a,i)=>orient.get(i)?[...a].reverse():a)
}
export function executeMesh19(m,cmd,ids,args){
 return owned(t=>{
  if(cmd==='QuadRemesh')return [quadGrid(m,args[0],args[1],t)]
  if(cmd==='MeshRepair')return ids.map(id=>{
    const d=meshEditData(m,id,t),seen=new Set(),rows=[]
    for(const f of d.F){const key=f.slice().sort((a,b)=>a-b).join('/'),area=V.cross(V.sub(d.P[f[1]],d.P[f[0]]),V.sub(d.P[f[2]],d.P[f[0]]));if(seen.has(key)||new Set(f).size<3||Math.hypot(...area)<1e-16)continue;seen.add(key);rows.push(f)}
    if(!rows.length)throw Error('La malla reparada quedaria buida.')
    return rebuild(m,id,{faces:checkedWinding(d,rows),originalCount:d.F.length},null,t)
  })
  if(cmd==='RemoveAllNakedMicroEdges'){
    const tol=m.settings.modelAbsoluteTolerance
    return ids.map(id=>m.withObject(id,g=>{
      if(!(g instanceof m.r.Mesh))return id
      const d=meshEditData(m,id,t),micro=[...d.edges.values()].filter(e=>e.faces.length===1&&V.dist(d.P[e.a],d.P[e.b])<=tol)
      if(!micro.length)return id
      const parent=d.P.map((_,i)=>i)
      const find=i=>{while(parent[i]!==i){parent[i]=parent[parent[i]];i=parent[i]}return i}
      for(const e of micro){const ra=find(e.a),rb=find(e.b);if(ra!==rb)parent[rb]=ra}
      const groups=new Map()
      for(let i=0;i<d.P.length;i++){const r=find(i);if(!groups.has(r))groups.set(r,[]);groups.get(r).push(i)}
      const mids=new Map()
      for(const [r,list] of groups){if(list.length>1){const sum=list.reduce((s,i)=>V.add(s,d.P[i]),[0,0,0]);mids.set(r,V.mul(sum,1/list.length))}}
      const rows=[]
      for(const f of d.F){
        const mapped=f.map(find).filter((v,i,a)=>v!==a[(i+1)%a.length])
        const unique=[...new Set(mapped)]
        if(unique.length>=3)rows.push(unique.length===3?unique:mapped.slice(0,4))
      }
      if(!rows.length)throw Error('La malla quedaria buida en eliminar les microarestes.')
      return rebuild(m,id,{faces:rows,originalCount:d.F.length},mesh=>{
        const verts=t(mesh.vertices())
        for(const [r,p] of mids)for(const i of groups.get(r))verts.setPoint3dAt(i,p)
      },t)
    }))
  }
  const h=args[0],id=h.id,d=meshEditData(m,id,t),rows={originalCount:d.F.length,faces:d.F.map(r=>r.slice())}
  if(cmd==='Fill'||cmd==='PatchSingleFace'){
    rows.faces.push(...fill(d,nakedRing(d,h.p),cmd==='PatchSingleFace',m.settings.modelAbsoluteTolerance))
    return [rebuild(m,id,rows,null,t)]
  }
  if(cmd==='Bridge'){
    const k=args[2];if(!Number.isInteger(k)||k<1||k>64)throw Error('Tria entre 1 i 64 trams de pont.')
    const other=args[1],same=id===other.id,db=same?d:meshEditData(m,other.id,t)
    const a=nakedRing(d,h.p),b=nakedRing(db,other.p).reverse()
    if(a.length!==b.length||same&&a.some(v=>b.includes(v)))throw Error('Calen dos contorns diferents amb el mateix nombre d’arestes.')
    let best=0,score=Infinity
    for(let seam=0;seam<a.length;seam++){let cost=0;for(let i=0;i<a.length;i++)cost+=V.dist(d.P[a[i]],db.P[b[(seam+i)%b.length]])**2;if(cost<score){score=cost;best=seam}}
    const z=b.map((_,i)=>b[(i+best)%b.length]),F=[],P=[],extra=[],bands=[]
    for(let j=0;j<=k;j++){const row=[];for(let i=0;i<a.length;i++){
      const u=j/k,p=lerp(d.P[a[i]],db.P[z[i]],u)
      if(same&&j===0)row.push(a[i]);else if(same&&j===k)row.push(z[i]);else if(same){row.push(d.P.length+extra.length);extra.push([p,[[a[i],1-u],[z[i],u]]])}else row.push(P.push(p)-1)
    }bands.push(row)}
    for(let j=0;j<k;j++)for(let i=0;i<a.length;i++){const n=(i+1)%a.length;F.push([bands[j][n],bands[j][i],bands[j+1][i],bands[j+1][n]])}
    if(!same)return [put(m,cageMesh(m.r,{P,F},t),t,'Pont de malla')]
    rows.faces.push(...F);return [rebuild(m,id,rows,mesh=>extra.forEach(([p,weights])=>appendVertex(mesh,p,weights,t)),t)]
  }
  if(cmd==='InsertPoint'){
    const e=closestEdge(d,h.p),a=d.P[e.a],b=d.P[e.b],ab=V.sub(b,a),u=V.dot(V.sub(h.p,a),ab)/V.dot(ab,ab)
    if(u<=1e-8||u>=1-1e-8)throw Error('Tria un punt interior de l’aresta.')
    const index=d.P.length,rowList=[]
    d.F.forEach((f,k)=>{
      if(!e.faces.includes(k)){rowList.push(f);return}
      let j=f.findIndex((a,i)=>edgeKey(a,f[(i+1)%f.length])===edgeKey(e.a,e.b))
      const v=f.map((_,i)=>f[(j+i)%f.length]);rowList.push([v[0],index,v.at(-1)],[index,...v.slice(1)])
    })
    rows.faces=rowList;return [rebuild(m,id,rows,mesh=>appendVertex(mesh,lerp(a,b,u),[[e.a,1-u],[e.b,u]],t),t)]
  }
  if(!['Stitch','MatchMeshEdge'].includes(cmd))throw Error('Ordre de topologia desconeguda.')
  if(args[1].id!==id)throw Error('Tria dos components de la mateixa malla. Pots unir primer les malles.')
  const pairs=[]
  if(cmd==='Stitch'){
    const a=closestVertex(d,h.p),b=closestVertex(d,args[1].p)
    if(a===b)throw Error('Tria dos vèrtexs diferents.')
    pairs.push([a,b,args[2]])
  } else {
    const tol=args[2],only={P:d.P,edges:[...d.edges.values()].filter(e=>e.faces.length===1)}
    if(!(tol>0)||!only.edges.length)throw Error('Cal una tolerància positiva i dues arestes nues.')
    const a=closestEdge(only,h.p),b=closestEdge(only,args[1].p)
    if(a===b)throw Error('Tria dues arestes diferents.')
    let z=[b.a,b.b];if(V.dist(d.P[a.a],d.P[z[0]])+V.dist(d.P[a.b],d.P[z[1]])>V.dist(d.P[a.a],d.P[z[1]])+V.dist(d.P[a.b],d.P[z[0]]))z.reverse()
    for(const [x,y] of [[a.a,z[0]],[a.b,z[1]]]){if(x===y)continue;const p=lerp(d.P[x],d.P[y],.5);if(V.dist(d.P[x],p)>tol)throw Error('Les arestes superen la tolerància de desplaçament.');pairs.push([x,y,p])}
  }
  for(const [keep,remove] of pairs)rows.faces=rows.faces.map(f=>f.map(i=>i===remove?keep:i))
  rows.faces=checkedWinding(d,rows.faces)
  return [rebuild(m,id,rows,mesh=>{const verts=t(mesh.vertices()),uv=t(mesh.textureCoordinates()),colors=t(mesh.vertexColors());for(const [keep,remove,p] of pairs){
   if(uv.count&&V.dist([...uv.get(keep),0],[...uv.get(remove),0])>1e-9||colors.count&&JSON.stringify(colors.get(keep))!==JSON.stringify(colors.get(remove)))throw Error('La sutura destruiria una costura de color o de textura.')
   verts.setPoint3dAt(keep,p);verts.setPoint3dAt(remove,p)
  }},t)]
 })
}
