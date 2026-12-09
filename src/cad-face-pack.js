const edgeKey=(a,b)=>a<b?a+'/'+b:b+'/'+a
const fail=()=>{throw Error('L’empaquetament verificat requereix una graella rectangular de quadrilàters orientats, amb una illa o dues franges regulars separades per una cresta.')}
function faceGrid(net){
  if(!net.isSubD||!net.F.length||net.F.some(f=>f.length!==4))fail()
  const {F,edges}=net,coordinates=new Map(),placed=new Set([0]),pending=[0]
  function place(v,x,y){
    const prior=coordinates.get(v)
    if(prior&&(prior[0]!==x||prior[1]!==y))fail()
    coordinates.set(v,[x,y])
  }
  F[0].forEach((v,i)=>place(v,...[[0,0],[1,0],[1,1],[0,1]][i]))
  for(let i=0;i<pending.length;i++){
    const f=F[pending[i]]
    for(let j=0;j<4;j++){
      const a=f[j],b=f[(j+1)%4],adj=edges.get(edgeKey(a,b)).faces
      if(adj.length>2)fail()
      const next=adj.find(idx=>idx!==pending[i])
      if(next===undefined||placed.has(next))continue
      const g=F[next],k=g.indexOf(b)
      if(g[(k+1)%4]!==a)fail()
      const [ax,ay]=coordinates.get(a),[bx,by]=coordinates.get(b),dx=bx-ax,dy=by-ay
      place(g[(k+2)%4],ax+dy,ay-dx);place(g[(k+3)%4],bx+dy,by-dx)
      placed.add(next);pending.push(next)
    }
  }
  if(placed.size!==F.length)fail()
  const cells=F.map(f=>{
    const [[x,y],b,c,d]=f.map(v=>coordinates.get(v))
    if(b[0]!==x+1||b[1]!==y||c[0]!==x+1||c[1]!==y+1||d[0]!==x||d[1]!==y+1)fail()
    return [x,y]
  })
  if(new Set(cells.map(p=>p.join(','))).size!==cells.length)fail()
  return cells
}

export function facePacking(net){
  const cells=faceGrid(net),hard=new Set(net.hard.map(e=>edgeKey(...e))),visited=new Set(),packs=[]
  for(let i=0;i<cells.length;i++)if(!visited.has(i)){
    const faces=[i];visited.add(i)
    let xmin=Infinity,ymin=Infinity,xmax=-Infinity,ymax=-Infinity
    for(let j=0;j<faces.length;j++){
      const index=faces[j],f=net.F[index],[x,y]=cells[index]
      xmin=Math.min(xmin,x);xmax=Math.max(xmax,x);ymin=Math.min(ymin,y);ymax=Math.max(ymax,y)
      for(let k=0;k<4;k++){
        const key=edgeKey(f[k],f[(k+1)%4])
        if(hard.has(key))continue
        for(const n of net.edges.get(key).faces)if(!visited.has(n)){visited.add(n);faces.push(n)}
      }
    }
    const width=xmax-xmin+1,height=ymax-ymin+1
    if(width*height!==faces.length)fail()
    packs.push({faces,width,height,xmin,ymin,first:faces.reduce((min,f)=>Math.min(min,net.faceIds[f]),Infinity)})
  }
  // A crease forming an incomplete barrier cannot be ignored inside a UV island.
  const at=new Map(packs.flatMap((p,i)=>p.faces.map(f=>[f,i])))
  if([...hard].some(k=>{const [a,b]=net.edges.get(k).faces;return at.get(a)===at.get(b)}))fail()
  const rows=[]
  function assign(pack,id,u,v,totalU,totalV){
    const du=totalU/pack.width,dv=totalV/pack.height
    for(const i of pack.faces){
      const [x,y]=cells[i]
      rows.push([net.faceIds[i],id,u+(x-pack.xmin)*du,v+(y-pack.ymin)*dv,du,dv,0])
    }
  }
  if(packs.length===1)assign(packs[0],1,0,0,1,1)
  else if(packs.length===2){
    packs.sort((a,b)=>b.faces.length-a.faces.length||a.first-b.first)
    const [a,b]=packs
    const sideBySide=a.ymin===b.ymin&&a.height===b.height&&(a.xmin+a.width===b.xmin||b.xmin+b.width===a.xmin)
    const stacked=a.xmin===b.xmin&&a.width===b.width&&a.height===b.height&&(a.ymin+a.height===b.ymin||b.ymin+b.height===a.ymin)
    if((!sideBySide&&!stacked)||Math.min(a.width,b.width)<2||a.height<Math.max(a.width,b.width))fail()
    const total=Math.max(a.height,a.width+b.width),gutter=1.5/1024
    if(Math.min(a.width,b.width,a.height)/total<=gutter)fail()
    assign(b,2,0,0,b.width/total-gutter,b.height/total-gutter)
    assign(a,1,b.width/total,0,a.width/total-gutter,a.height/total-gutter)
  }else fail()
  return rows.sort((a,b)=>a[0]-b[0])
}
