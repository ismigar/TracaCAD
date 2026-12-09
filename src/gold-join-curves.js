import {V} from './math.js'
import {owned} from './model.js'
import {withCurve} from './graph-curves.js'

// Rhino joins straight line objects as polylines. A closed chain retains the seam
// reached while joining adjacent ends. Rotating it to the first input segment
// changes correspondence in downstream ruled surfaces.
function joinLines(curves, ends, pairs, preserve, r, keep, tolerance) {
  const chains=new Set(), owners=new Map(), occupied=new Set()
  const rev=chain=>{chain.reverse();for(const link of chain)link.reverse=!link.reverse}
  const reverseCount=chain=>chain.reduce((n,item)=>n+Number(item.reverse),0)
  const key=(id,end)=>2*id+end
  const sameEnd=(x,y)=>[key(x.i,x.a),key(x.j,x.b)].some(k=>k===key(y.i,y.a)||k===key(y.j,y.b))
  pairs=pairs.map(({i,j,a,b,d})=>({i:j,j:i,a:b,b:a,d}))
  pairs.sort((x,y)=>(sameEnd(x,y) ? x.d-y.d : 0) || x.i-y.i || x.a-y.a || x.j-y.j)
  for(const {i,j,a,b} of pairs) {
    if(occupied.has(key(i,a)) || occupied.has(key(j,b)))continue
    occupied.add(key(i,a));occupied.add(key(j,b))
    let first=owners.get(i),second=owners.get(j)
    if(first && second && first===second)continue
    if(!first && !second) {
      first=a ? [{id:i,reverse:false},{id:j,reverse:!!b}] : [{id:j,reverse:!b},{id:i,reverse:false}]
      chains.add(first);owners.set(i,first);owners.set(j,first)
    } else if(!first || !second) {
      const chain=first||second, existing=first?i:j, incoming=first?j:i, side=first?b:a
      if(chain[0].id===existing)chain.unshift({id:incoming,reverse:!side})
      else chain.push({id:incoming,reverse:!!side})
      owners.set(incoming,chain)
    } else {
      const firstStart=first[0].id===i,secondStart=second[0].id===j
      if(firstStart && !secondStart) [first,second]=[second,first]
      else if(firstStart)rev(first)
      else if(!secondStart)rev(second)
      for(const part of second) {first.push(part);owners.set(part.id,first)}
      chains.delete(second)
    }
  }
  const results=[]
  const encode=c=>({kind:'shape',op:'Native',args:[c.encode()],typeName:'Rhino.Geometry.'+c.constructor.name})
  for(const chain of chains) {
    if(!preserve && reverseCount(chain)*2>chain.length)rev(chain)
    const start=chain[0],pts=[ends[start.id][Number(start.reverse)]]
    for(let i=0;i<chain.length;i++){
      const part=chain[i],end=ends[part.id][Number(!part.reverse)],next=chain[i+1]
      pts.push(next?V.mul(V.add(end,ends[next.id][Number(next.reverse)]),.5):end)
    }
    if(V.dist(pts[0],pts.at(-1))<=tolerance)pts[pts.length-1]=pts[0]
    const poly=keep(new r.PolylineCurve(pts))
    if(!poly.isValid)throw Error('La cadena de línies no forma una polilínia vàlida.')
    results.push(encode(poly))
  }
  for(const [i,c] of curves.entries())if(!owners.has(i))results.push(encode(c))
  return results
}

// In a closed chain, Rhino removes a sub-tolerance line between two NURBS
// pieces and moves their shared CV. Its seam stays at the initial chain point.
function removeShortLines(parts, curve, tolerance, r, keep) {
  if (!curve.isClosed || parts.length < 3) return curve
  const small = parts.map(c => c instanceof r.LineCurve && V.dist(c.pointAtStart, c.pointAtEnd) <= tolerance)
  if (!small.some(Boolean) || small.every(Boolean)) return curve
  const count = parts.length
  for (let i = 0; i < count; i++) if (small[i]) {
    const before = (i + count - 1) % count, after = (i + 1) % count
    if (!(parts[before] instanceof r.NurbsCurve) || !(parts[after] instanceof r.NurbsCurve)) return curve
  }
  const pieces = parts.map(c => keep(c.duplicate()))
  for (let i = 0; i < count; i++) if (small[i]) {
    const before = (i + count - 1) % count, after = (i + 1) % count
    const end = i === 0 || i === count - 1 ? curve.pointAtStart :
      V.mul(V.add(pieces[i].pointAtStart, pieces[i].pointAtEnd), .5)
    if (!pieces[before].setEndPoint(end) || !pieces[after].setStartPoint(end)) return curve
  }
  const result = keep(new r.PolyCurve())
  for (let i = 0; i < count; i++) if (!small[i] && !result.appendSegment(pieces[i])) return curve
  if (!result.isClosed || !result.isValid) return curve
  return result
}

// GH Join Curves first pairs the closest free ends. The seam of a closed
// chain follows the earliest selected segment and the majority fixes direction.
export function joinGoldCurves(geometries,preserve,p) {
  return owned(keep=>{
    const r=p.kernel || p.model.r, tol=p.model?.settings.modelAbsoluteTolerance || .001
    const curves=geometries.map(g=>withCurve(g,p,c=>keep(c.duplicate())))
    const ends=curves.map(c=>[c.pointAtStart,c.pointAtEnd]), mates=curves.map(()=>[null,null]), candidates=[]
    for(let i=0;i<curves.length;i++)for(let j=i+1;j<curves.length;j++){
      if(curves[i].isClosed || curves[j].isClosed) continue
      for(let a=0;a<2;a++)for(let b=0;b<2;b++){
        if(preserve && a===b)continue
        const d=V.dist(ends[i][a],ends[j][b])
        if(d<=tol)candidates.push({i,j,a,b,d})
      }
    }
    if(curves.every(c=>c instanceof r.LineCurve))return [joinLines(curves,ends,candidates,preserve,r,keep,tol)]
    candidates.sort((a,b)=>a.d-b.d)
    for(const {i,j,a,b} of candidates)if(!mates[i][a] && !mates[j][b]){mates[i][a]=[j,b];mates[j][b]=[i,a]}
    const native=c=>({kind:'shape',op:'Native',args:[c.encode()],typeName:'Rhino.Geometry.'+c.constructor.name})
    const closed=[],joined=[],singles=[],seen=new Set()
    for(let i=0;i<curves.length;i++){
      if(seen.has(i))continue
      if(curves[i].isClosed){closed.push(native(curves[i]));continue}
      if(!mates[i].some(Boolean)){singles.push(native(curves[i]));continue}
      const start=i
      let first=i,entry=0
      const backward=new Set()
      while(mates[first][entry]&&!backward.has(first)){
        backward.add(first)
        const [next,side]=mates[first][entry]
        first=next;entry=1-side
      }
      if(backward.has(first)){first=start;entry=0}
      const chain=[]
      while(!seen.has(first)){
        seen.add(first);chain.push({id:first,rev:entry===1})
        if(!mates[first][1-entry])break
        ;[first,entry]=mates[first][1-entry]
      }
      if(chain.filter(a=>a.rev).length*2>chain.length){
        chain.reverse();chain.forEach(o=>{o.rev=!o.rev})
      }
      const head=chain[0],tail=chain.at(-1)
      const circular=mates[tail.id][tail.rev?0:1]?.[0]===head.id
      if(circular){
        const initial=chain.findIndex(o=>o.id===start)
        chain.push(...chain.splice(0,initial))
      }
      const poly=keep(new r.PolyCurve())
      const parts=[]
      for(const o of chain) {
        const c=curves[o.id]
        if(o.rev)c.reverse()
        parts.push(c)
        if(!poly.appendCurve(c))throw Error('No s’han pogut ajustar els extrems de les corbes seleccionades.')
      }
      if(!poly.isValid)throw Error('La unió de corbes no té una topologia vàlida.')
      poly.removeNesting()
      joined.push(native(removeShortLines(parts,poly,tol,r,keep)))
    }
    return [[...closed,...joined,...singles]]
  })
}
