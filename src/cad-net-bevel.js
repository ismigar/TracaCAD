import {V} from './math.js'
import {toNewKernel} from './cad-kernel-bridge.js'

const key=(a,b)=>a<b?a+'/'+b:b+'/'+a
const beforeAfter=(face,i)=>[face[(i+face.length-1)%face.length],face[(i+1)%face.length]]
function reject(){throw Error('Tria una aresta interior regular o una cadena contínua de quadrilàters que arribi fins a la vora o es tanqui.')}
export function meshTopologyForBevel(model,id,raw){
  return model.withObject(id,(mesh,_a,k)=>{
    const vertices=k(mesh.vertices()),colors=k(mesh.vertexColors()),uv=k(mesh.textureCoordinates()),P=[],group=new Map(),map=[],sourceVertices=[]
    const equalColor=(i,j)=>['r','g','b','a'].every(c=>colors.get(i)[c]===colors.get(j)[c])
    if((colors.count&&colors.count!==vertices.count)||(uv.count&&uv.count!==vertices.count)||mesh.hasCachedTextureCoordinates||mesh.hasPrincipalCurvatures)
      throw Error('Aquesta malla conté dades de vèrtex que el bisell no pot transferir.')
    const native=toNewKernel(model,mesh,k)
    if(native.getNgonAndFacesCount()!==raw.F.length)throw Error('La malla conté grups de cares. Desagrupa les cares abans del bisell.')
    for(let i=0;i<vertices.count;i++){
      if(vertices.isHidden(i))throw Error('Mostra tots els vèrtexs de malla abans de fer el bisell.')
      const p=vertices.point3dAt(i),label=p.join(','),prior=group.get(label)
      if(prior===undefined){group.set(label,P.length);map.push(P.length);P.push(p);sourceVertices.push(i)}
      else{
        const rep=sourceVertices[prior]
        if((colors.count&&!equalColor(i,rep))||(uv.count&&uv.get(i).some((u,j)=>u!==uv.get(rep)[j])))
          throw Error('La costura té colors o coordenades UV diferents a cada costat.')
        map.push(prior)
      }
    }
    const F=raw.F.map(f=>f.map(i=>map[i])),edges=new Map()
    for(let i=0;i<F.length;i++){
      const f=F[i]
      if(new Set(f).size!==f.length)reject()
      for(let j=0;j<f.length;j++){
        const a=f[j],b=f[(j+1)%f.length],e=key(a,b)
        if(!edges.has(e))edges.set(e,{a,b,faces:[]})
        edges.get(e).faces.push(i)
      }
    }
    return {...raw,P,F,edges,sourceVertices}
  })
}

export function bevelNet(net,edges,amount,absolute=false){
  if(!(Number.isFinite(amount)&&amount>0) || (!absolute&&amount>=1))throw Error('L’amplada ha de ser positiva, i inferior a 1 en mode proporcional.')
  if(net.F.some(f=>f.length!==4))throw Error('El bisell verificat treballa amb una xarxa inicial de quadrilàters.')
  const positions=net.P.map(p=>[...p]),weights=net.P.map((_,i)=>[[i,1]]),faces=net.F.map(f=>[...f])
  const made=new Map(),original=net.F,panels=[]
  function cut(label,at,neighbors){
    if(made.has(label))return made.get(label)
    const factors=neighbors.map(j=>absolute?amount/V.dist(net.P[j],net.P[at]):amount)
    if(factors.some(v=>!Number.isFinite(v)||v>=1))throw Error('El bisell ultrapassa una aresta transversal.')
    let p=[...net.P[at]]
    for(const [i,j] of neighbors.entries())p=V.add(p,V.mul(V.sub(net.P[j],net.P[at]),factors[i]))
    const idx=positions.length;positions.push(p)
    weights.push([[at,1-factors.reduce((a,b)=>a+b,0)],...neighbors.map((j,i)=>[j,factors[i]])]);made.set(label,idx);return idx
  }
  for(const [a,b] of edges)if(net.edges.get(key(a,b))?.faces.length!==2)reject()
  if(edges.length===1){
    const [a,b]=edges[0],sides=[]
    for(const i of net.edges.get(key(a,b)).faces){
      const f=original[i],ia=f.indexOf(a),ib=f.indexOf(b),direction=f[(ia+1)%4]===b?0:1
      const near=[beforeAfter(f,ia).find(v=>v!==b),beforeAfter(f,ib).find(v=>v!==a)]
      const offset=[cut(a+'/'+near[0],a,[near[0]]),cut(b+'/'+near[1],b,[near[1]])]
      sides[direction]={i,near,offset};faces[i][ia]=offset[0];faces[i][ib]=offset[1]
    }
    if(!sides[0]||!sides[1])reject()
    const [l,r]=sides
    panels.push([l.offset[1],l.offset[0],r.offset[0],r.offset[1]])
    for(const [end,v] of [a,b].entries()){
      const neighbors=new Map(sides.map(s=>[s.near[end],s.offset[end]])),remainder=[]
      for(let i=0;i<original.length;i++){
        const f=original[i],index=f.indexOf(v)
        if(index<0||sides.some(s=>s.i===i))continue
        const [prev,next]=beforeAfter(f,index),left=neighbors.get(prev),right=neighbors.get(next)
        if(left!==undefined&&right!==undefined){
          faces[i][index]=left;panels.push([left,right,next]);continue
        }
        if(left===undefined&&right===undefined)reject()
        faces[i][index]=left??right;remainder.push(left!==undefined?next:prev)
      }
      if(remainder.length){
        if(remainder.length!==2||remainder[0]!==remainder[1])reject()
        panels.push(end===0?[r.offset[end],l.offset[end],remainder[0]]:[l.offset[end],r.offset[end],remainder[0]])
      }
    }
  }else{
    const selected=new Set(edges.map(([a,b])=>key(a,b))),vertices=new Set(edges.flat()),sides=new Map()
    for(let i=0;i<original.length;i++){
      const f=original[i],out=faces[i]
      for(let j=0;j<f.length;j++){
        const v=f[j];if(!vertices.has(v))continue
        const [prev,next]=beforeAfter(f,j),a=selected.has(key(v,prev)),b=selected.has(key(v,next))
        if(!a&&!b)reject()
        if(a&&b){
          const x=V.sub(net.P[prev],net.P[v]),y=V.sub(net.P[next],net.P[v])
          if(Math.abs(V.dot(x,y))>1e-8*Math.hypot(...x)*Math.hypot(...y))reject()
          out[j]=cut('f'+i+'/'+v,v,[prev,next])
        }else{
          const n=a?next:prev;out[j]=cut(v+'/'+n,v,[n])
        }
      }
      for(let j=0;j<f.length;j++){
        const k=(j+1)%f.length,edge=key(f[j],f[k])
        if(!selected.has(edge))continue
        if(!sides.has(edge))sides.set(edge,[])
        sides.get(edge).push([out[j],out[k]])
      }
    }
    for(const pair of sides.values()){
      if(pair.length!==2)reject()
      const [[a,b],[c,d]]=pair;panels.push([b,a,d,c])
    }
  }
  const result=[...faces,...panels]
  // Reject flipped and collapsed source panels, including intersections of opposite offsets.
  for(let i=0;i<faces.length;i++){
    const f=faces[i],old=original[i]
    for(let j=0;j<f.length;j++){
      const corner=(p,cycle)=>{const [a,b]=beforeAfter(cycle,j);return V.cross(V.sub(p[b],p[cycle[j]]),V.sub(p[a],p[cycle[j]]))}
      const n=corner(net.P,old),m=corner(positions,f)
      if(!(V.dot(n,m)>1e-12*Math.hypot(...n)*Math.hypot(...m)))throw Error('La mida escollida col·lapsa o inverteix una cara.')
    }
  }
  return {positions,weights,faces:result,sourceVertices:net.sourceVertices}
}

export function encodeBevelNet(net,{positions,faces}){
  const used=new Set(faces.flat()),indices=[...used].sort((a,b)=>a-b),mapping=new Map(),vertices=[]
  let vid=net.vertexIds.reduce((a,b)=>Math.max(a,b),0),eid=[...net.edges.values()].reduce((m,e)=>Math.max(m,e.id),0),fid=net.faceIds.reduce((a,b)=>Math.max(a,b),0)
  for(const i of indices){mapping.set(i,vertices.length);vertices.push([net.vertexIds[i]??++vid,...positions[i]])}
  const edgeList=[],lookup=new Map()
  const panels=faces.map((f,fi)=>{
    const row=[net.faceIds[fi]??++fid]
    for(let j=0;j<f.length;j++){
      const a=f[j],b=f[(j+1)%f.length],k=key(a,b)
      if(!lookup.has(k)){
        const e=net.edges.get(k),index=edgeList.length
        const endpoints=e?.endpoints||[a,b]
        edgeList.push([e?.id??++eid,mapping.get(endpoints[0]),mapping.get(endpoints[1]),0])
        lookup.set(k,index)
      }
      const index=lookup.get(k),record=edgeList[index];record[3]++
      row.push(record[1]===mapping.get(a)?index+1:-index-1)
    }
    return row
  })
  // openNURBS allocates unused component IDs in monotonically increasing order.
  const sorted=[...edgeList].sort((a,b)=>a[0]-b[0]),byId=new Map(sorted.map((e,i)=>[e[0],i+1]))
  const remapped=panels.map(([id,...edges])=>[id,...edges.map(e=>Math.sign(e)*byId.get(edgeList[Math.abs(e)-1][0]))])
  return {vertices,edgeList:sorted,panels:remapped}
}

export function buildBevelMesh(model,id,{positions,weights,faces,sourceVertices},weldAngle=30){
  return model.withObject(id,(source,_a,k)=>{
    const colors=k(source.vertexColors()),uv=k(source.textureCoordinates())
    const out=k(new model.r.Mesh()),vs=k(out.vertices()),polys=k(out.faces()),cs=k(out.vertexColors()),tex=k(out.textureCoordinates())
    vs.useDoublePrecisionVertices=true
    const normals=faces.map(f=>{
      let n=[0,0,0]
      for(let i=1;i<f.length-1;i++)n=V.add(n,V.cross(V.sub(positions[f[i]],positions[f[0]]),V.sub(positions[f[i+1]],positions[f[0]])))
      if(!(Math.hypot(...n)>1e-12))reject()
      return V.unit(n)
    })
    // Construct separate shading vertices across sharp boundaries, while keeping every face,
    // colour and UV attached to its corner. The original editing vertex indices are not a rendering API.
    const corner=faces.map(f=>f.map(()=>0)),perEdge=new Map(),parent=[]
    for(let i=0;i<faces.length;i++)for(let j=0;j<faces[i].length;j++){
      const f=faces[i],a=f[j],b=f[(j+1)%f.length],keyAB=key(a,b)
      corner[i][j]=parent.length;parent.push(parent.length)
      if(!perEdge.has(keyAB))perEdge.set(keyAB,[])
      perEdge.get(keyAB).push([i,j])
    }
    const root=i=>{while(parent[i]!==i){parent[i]=parent[parent[i]];i=parent[i]}return i}
    const cos=Math.cos(weldAngle*Math.PI/180)
    for(const entries of perEdge.values()){
      if(entries.length>2)reject()
      if(entries.length!==2)continue
      const [[f,j],[g,k]]=entries
      if(V.dot(normals[f],normals[g])+1e-12<cos)continue
      for(const h of [j,(j+1)%faces[f].length]){
        const other=faces[g].indexOf(faces[f][h]);if(other<0)reject()
        parent[root(corner[g][other])]=root(corner[f][h])
      }
    }
    const copies=new Map()
    function make(i){
      const index=vs.count;vs.add(...positions[i]);vs.setPoint3dAt(index,positions[i])
      if(colors.count){
        const component=ch=>Math.max(0,Math.min(255,Math.round(weights[i].reduce((s,[v,t])=>s+colors.get(sourceVertices[v])[ch]*t,0))))
        const color=Object.fromEntries(['r','g','b','a'].map(ch=>[ch,component(ch)]))
        cs.add(color.r,color.g,color.b);cs.set(index,color)
      }
      if(uv.count)tex.add(...[0,1].map(ch=>weights[i].reduce((s,[v,t])=>s+uv.get(sourceVertices[v])[ch]*t,0)))
      return index
    }
    for(let i=0;i<faces.length;i++){
      const f=faces[i].map((v,j)=>{
        const idx=root(corner[i][j]);if(!copies.has(idx))copies.set(idx,make(v));return copies.get(idx)
      })
      if(f.length===3)polys.addTriFace(...f);else polys.addQuadFace(...f)
    }
    for(const [key,value] of source.getUserStrings())out.setUserString(key,value)
    k(out.normals()).computeNormals()
    if(!out.isValid)throw Error('El resultat del bisell no és una malla vàlida.')
    return out.encode()
  })
}
