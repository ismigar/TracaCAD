import { V } from './math.js'

// Interpolate mapped values on each original knot span, so a kink in the
// section remains a knot of the new tensor-product surface. Refine the span in
// whichever parametric direction fails its geometric error check.
export function morphSporphSurface(r,source,map,tol,keep) {
  const s=keep(source.toNurbsSurface()),lists=[keep(s.knotsU()),keep(s.knotsV())]
  const cuts=lists.map((k,i)=>{const [a,b]=s.domain(i);return [...new Set([a,...k.toList().filter(x=>x>a&&x<b),b])]})
  return fitGoldSurface(r,cuts,(u,v)=>map(s.pointAt(u,v)),tol,keep)
}

export function fitGoldSurface(r,cuts,sample,tol,keep) {
  // Inverse cubic Bernstein collocation at 0, 1/3, 2/3, and 1.
  const controls=([a,b,c,d])=>[a,a.map((v,i)=>(-5*v+18*b[i]-9*c[i]+2*d[i])/6),d.map((v,i)=>(2*a[i]-9*b[i]+18*c[i]-5*v)/6),d]
  const bern=t=>[(1-t)**3,3*t*(1-t)**2,3*t*t*(1-t),t**3]
  for(let round=0;round<9;round++) {
    const [U,W]=cuts, nu=U.length-1,nv=W.length-1
    if(nu*nv>18000||nu>400||nv>400)throw Error('La deformació requereix més trams amb la tolerància indicada.')
    const mesh=Array.from({length:nu},()=>Array(nv)), newU=new Set(),newV=new Set()
    for(let i=0;i<nu;i++)for(let j=0;j<nv;j++) {
      const ui=t=>U[i]+(U[i+1]-U[i])*t, vj=t=>W[j]+(W[j+1]-W[j])*t
      const rows=Array.from({length:4},(_,x)=>controls(Array.from({length:4},(_,y)=>sample(ui(x/3),vj(y/3)))))
      const net=Array.from({length:4},(_,y)=>controls(rows.map(row=>row[y])));mesh[i][j]=net
      const error=(u,v)=>{
        const a=bern(u),b=bern(v),out=[0,0,0]
        for(let x=0;x<4;x++)for(let y=0;y<4;y++)for(let k=0;k<3;k++)out[k]+=a[x]*b[y]*net[y][x][k]
        return V.dist(out,sample(ui(u),vj(v)))
      }
      let splitU=false,splitV=false
      for(const t of [.16,.51,.84])for(const f of [0,1/3,2/3,1]) {
        splitU ||= error(t,f)>tol*.45
        splitV ||= error(f,t)>tol*.45
      }
      if(!splitU&&!splitV&&error(.55,.45)>tol*.7)splitU=splitV=true
      if(splitU)newU.add(ui(.5));if(splitV)newV.add(vj(.5))
    }
    if(!newU.size&&!newV.size){
      const result=keep(r.NurbsSurface.create(3,false,4,4,nu*3+1,nv*3+1)),points=keep(result.points())
      ;[keep(result.knotsU()),keep(result.knotsV())].forEach((k,d)=>cuts[d].forEach((v,i)=>{for(let a=0;a<3;a++)k.set(i*3+a,v)}))
      for(let i=0;i<nu;i++)for(let j=0;j<nv;j++)for(let a=0;a<4;a++)for(let b=0;b<4;b++)points.set(i*3+a,j*3+b,[...mesh[i][j][b][a],1])
      if(!result.isValid)throw Error('La deformació per trams ha produït una superfície invàlida.')
      return result
    }
    cuts[0]=[...U,...newU].sort((a,b)=>a-b);cuts[1]=[...W,...newV].sort((a,b)=>a-b)
  }
  throw Error('La superfície deformada no compleix la tolerància en els seus trams.')
}
