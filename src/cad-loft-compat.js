import { decompose } from './cad-network-surfaces.js'

// Only the profile counts verified against native Rhino fixtures are enabled.
export const nativeNormalLoftLimit=4
const distanceSquared=(a,b)=>(a[0]-b[0])**2+(a[1]-b[1])**2+(a[2]-b[2])**2
function profileChords(points) {
  const net=[],individual=[]
  for(let i=1;i<points.length;i++){
    let sum=0,max=0
    for(let j=0;j<points[i].length;j++){
      const d=distanceSquared(points[i][j],points[i-1][j])
      sum+=d;max=Math.max(max,d)
    }
    net.push(Math.sqrt(sum))
    individual.push(Math.sqrt(max))
  }
  const span=individual.reduce((s,v)=>s+v,0)
  return Number.isFinite(span)&&net.every((a,i)=>Number.isFinite(a)&&individual[i]>1e-9&&individual[i]>span*1e-8)
    ? { net, individual, span } : null
}
export function readMatchingLoftProfiles(curves, own) {
  if(curves.length<3||curves.length>nativeNormalLoftLimit||
    curves.some(c=>!c||c.isClosed||c.isRational)) return null
  const bases=curves.map(c=>{
    const [a,b]=c.domain
    return own(c.knots()).toList().map(x=>(x-a)/(b-a))
  })
  if(!curves.every((c,i)=>c.degree===curves[0].degree&&bases[i].length===bases[0].length&&
    bases[i].every((x,j)=>Math.abs(x-bases[0][j])<1e-10))) return null
  const handles=curves.map(c=>own(c.points()))
  if(handles.some(p=>p.count!==handles[0].count)||handles[0].count*(curves.length+2)>100000) return null
  const points=handles.map(p=>Array.from({length:p.count},(_,i)=>p.get(i)))
  const chords=profileChords(points)
  return chords ? {points,chords} : null
}
const tangentControl=(first,middle,last,a,b)=>{
  const ratio=a/(a+b)
  const A=(1+ratio)/3, C=-(a/b)*ratio/3
  return first.slice(0,3).map((value,i)=>value+A*(middle[i]-value)+C*(last[i]-middle[i]))
}
function basisAt(full,t) {
  let n=full.slice(1).map((value,i)=>Number(full[i]<=t&&t<value))
  for(let d=1;d<=3;d++){
    n=n.slice(1).map((_,i)=>{
      const a=full[i+d]-full[i],b=full[i+d+1]-full[i+1]
      return (a?(t-full[i])/a*n[i]:0)+(b?(full[i+d+1]-t)/b*n[i+1]:0)
    })
  }
  return n
}

// Rhino uses net-length chords for the two endpoint tangents, and the
// largest individual control-point chord for each interior knot. Once the
// endpoints are fixed, solve the cubic basis through the interior profiles.
export function normalSectionNet({ points, chords }) {
  const n=points.length, m=n+2, {net,individual,span}=chords
  let sum=0
  const interior=individual.slice(0,-1).map(v=>(sum+=v)/span)
  const knots=[0,0,0,...interior,1,1,1]
  const basis=interior.map(t=>basisAt([0,...knots,1],t))
  const solve=decompose(basis.map(row=>row.slice(2,m-2)))
  const rows=points[0].map((first,i)=>{
    const end=points[n-1][i]
    const left=tangentControl(first,points[1][i],points[2][i],net[0],net[1])
    const right=tangentControl(end,points[n-2][i],points[n-3][i],net[n-2],net[n-3])
    const values=basis.map((row,j)=>left.map((v,k)=>
      points[j+1][i][k]-row[0]*first[k]-row[1]*v-row[m-2]*right[k]-row[m-1]*end[k]))
    const inner=solve(values).map(v=>[...v,1])
    return [first,[...left,1],...inner,[...right,1],end]
  })
  return {knots,rows}
}
