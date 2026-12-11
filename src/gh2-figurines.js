// Original low-poly scale figures for the Traça public edition.
// These are geometric stand-ins, not the articulated originals from GH2.
// Existing graphs retain the Figurine inputs and outputs.
import { V } from './math.js'
import { at, world } from './graph-gh2-geometry.js'
import { meshShape } from './gh2-mesh-data.js'
import { metresPerUnit } from './gh2-cities.js'

const poses = ['Walker','Talker','Stander','Traveller','Worker','Friends','Pupil','Stroller',
  'Joggers','Shopper','Tourist','Lovers','Mother','Granddad','Watcher','Backpacker','Father',
  'Dame','Wheelchair','Grandmom']
const jackets = [[34,94,120],[130,57,79],[64,104,75],[158,108,49]]
const c = ([r,g,b])=>({kind:'colour',r,g,b,a:255})

export function figurine([location,name,season=1,style], params={}) {
  const plane = location?.kind==='plane' ? location : location?.p ? {...world,origin:location.p} : world
  const label=String(name??'').trim().toLowerCase()
  const iteration = Math.max(0, Math.trunc(Number(params.gh2Iteration)||0))
  const pose = !label ? iteration%poses.length :
    /^\d+$/.test(label) ? Number(label) : poses.findIndex(n=>n.toLowerCase()===label)
  if (pose<0 || pose>=poses.length) throw Error('Aquesta silueta no està disponible a Traca CAD.')
  const unit=1/metresPerUnit(params)
  const vertices=[],faces=[],normals=[],colours=[]
  const jacket = style?.colour===2 ? [124,124,124] : jackets[(pose+(Number(season)||1))%jackets.length]
  const skin=[177,126,87], trousers=[63,62,69], shoe=[35,36,37]
  // Each capsule-like part is a closed faceted prism, with flat end caps.
  function limb(a,b,r,colour,sides=8) {
    const d=V.unit(V.sub(b,a)), u=V.unit(V.cross(d,Math.abs(d[2])>.9?[0,1,0]:[0,0,1]))
    const v=V.cross(d,u), i=vertices.length
    const put=(p,n)=>{
      vertices.push(at(plane,...p.map(x=>x*unit)))
      normals.push(V.unit(plane.x.map((x,k)=>x*n[0]+plane.y[k]*n[1]+plane.n[k]*n[2])))
      colours.push(c(colour))
    }
    for(const p of [a,b]) for(let k=0;k<sides;k++) {
      const t=2*Math.PI*k/sides, n=V.add(V.mul(u,Math.cos(t)),V.mul(v,Math.sin(t)))
      put(V.add(p,V.mul(n,r)),n)
    }
    put(a,V.mul(d,-1));put(b,d)
    for(let k=0;k<sides;k++) {
      const u1=(k+1)%sides
      faces.push([i+k,i+u1,i+sides+u1,i+sides+k],
        [i+2*sides,i+u1,i+k],[i+2*sides+1,i+sides+k,i+sides+u1])
    }
  }
  const sitting=poses[pose]==='Wheelchair', tall=pose===6 ? .76 : 1
  const gait=pose%5===0 ? .19 : pose%5===1 ? .09 : 0
  const z = x=>(sitting ? x*.74 : x)*tall
  limb([0,0,z(.84)],[0,0,z(1.38)],.175*tall,jacket,10)
  limb([0,0,z(1.37)],[0,0,z(1.48)],.058*tall,skin)
  limb([0,0,z(1.46)],[0,0,z(1.68)],.106*tall,skin,10)
  for(const s of [-1,1]) {
    const shoulder=[s*.18*tall,0,z(1.30)]
    const elbow=[s*.22*tall,s*gait*.2,z(1.06)]
    const hand=[s*.20*tall,s*gait*.8,z(s===1 && pose%5===1 ? 1.24 : .93)]
    limb(shoulder,elbow,.058*tall,jacket);limb(elbow,hand,.043*tall,skin)
    const hip=[s*.085*tall,0,z(.85)], knee=[s*.09*tall,sitting ? .28 : s*gait*.4,z(.49)]
    const foot=[s*.093*tall,sitting ? .28 : s*gait,sitting ? .19 : .072]
    limb(hip,knee,.077*tall,trousers);limb(knee,foot,.06*tall,trousers)
    limb(foot,[foot[0],foot[1]+.12*tall,foot[2]],.052*tall,shoe)
    if(sitting) limb([s*.245,-.065,.33],[s*.31,-.065,.33],.30,shoe,16)
  }
  return [meshShape({vertices,faces,normals,colours}),{kind:'shape',op:'Circle',
    args:[plane.origin,(sitting ? .58 : .39)*unit],plane}]
}
