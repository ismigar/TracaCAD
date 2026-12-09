const xyz=p=>[p.X(),p.Y(),p.Z()]
const dist=(a,b)=>Math.hypot(...a.map((x,i)=>x-b[i]))
function knots(total, knot, mult) {
  const entries=[]
  for(let i=1;i<=total;i++)for(let j=0;j<mult(i);j++)entries.push(knot(i))
  return entries.slice(1,-1)
}
function fromOCSurface(s,r,keep) {
 if(s.IsUPeriodic())s.SetUNotPeriodic()
 if(s.IsVPeriodic())s.SetVNotPeriodic()
 const nu=s.NbUPoles(),nv=s.NbVPoles(),out=keep(r.NurbsSurface.create(3,s.IsURational()||s.IsVRational(),s.UDegree()+1,s.VDegree()+1,nu,nv))
 const pts=keep(out.points()),ku=keep(out.knotsU()),kv=keep(out.knotsV())
 knots(s.NbUKnots(),i=>s.UKnot(i),i=>s.UMultiplicity(i)).forEach((x,i)=>ku.set(i,x))
 knots(s.NbVKnots(),i=>s.VKnot(i),i=>s.VMultiplicity(i)).forEach((x,i)=>kv.set(i,x))
 for(let i=0;i<nu;i++)for(let j=0;j<nv;j++){
  const p=keep(s.Pole(i+1,j+1)),w=s.Weight(i+1,j+1)
  pts.set(i,j,[p.X()*w,p.Y()*w,p.Z()*w,w])
 }
 if(!out.isValid)throw Error('La superfície NURBS transferida no és vàlida.')
 return out
}
export function fromOCCurve(s,r,is2d,keep) {
 if(s.IsPeriodic())s.SetNotPeriodic()
 const n=s.NbPoles(),out=keep(new r.NurbsCurve(is2d?2:3,s.IsRational(),s.Degree()+1,n)),kv=keep(out.knots()),pts=keep(out.points())
 knots(s.NbKnots(),i=>s.Knot(i),i=>s.Multiplicity(i)).forEach((x,i)=>kv.set(i,x))
 for(let i=0;i<n;i++){const p=keep(s.Pole(i+1)),w=s.Weight(i+1);pts.set(i,[p.X()*w,p.Y()*w,is2d?0:p.Z()*w,w])}
 if(!out.isValid)throw Error('La corba NURBS '+(is2d?'UV':'3D')+' transferida no és vàlida: '+out.isValidWithLog[1]+' (grau '+s.Degree()+', '+n+' punts).')
 return out
}
// A complete periodic UV interval can acquire a nonfinite pole or lose its
// closing endpoint in Geom2dConvert. Split that same exact curve on its native
// parameter interval, retaining its rational geometry and original orientation.
function trimCurve2d(o, adaptor, r, keep) {
  const first = adaptor.FirstParameter(), last = adaptor.LastParameter(), base = keep(adaptor.Curve())
  function point(t) {
    const p = keep(adaptor.Value(t))
    return [p.X(), p.Y(), 0]
  }
  const a = point(first), b = point(last)
  const tolerance = 1e-8 + 1e-13 * Math.max(...a.map(Math.abs), ...b.map(Math.abs))
  function interval(lo, hi, start, end) {
    const trim = keep(new o.Geom2d_TrimmedCurve(base, lo, hi))
    const n = keep(o.Geom2dConvert.CurveToBSplineCurve(trim))
    const curve = fromOCCurve(n, r, true, keep)
    if (dist(curve.pointAtStart, start) > tolerance || dist(curve.pointAtEnd, end) > tolerance)
      throw Error('La conversió de la corba UV ha perdut un extrem.')
    return curve
  }
  try {
    return interval(first, last, a, b)
  } catch (error) {
    if (dist(a, b) > tolerance || !(last > first)) throw error
    const curve = keep(new r.PolyCurve())
    let lo = first, start = a
    for (let i = 1; i <= 4; i++) {
      const hi = first + (last - first) * i / 4, end = i === 4 ? b : point(hi)
      if (!curve.appendSegment(interval(lo, hi, start, end))) throw error
      lo = hi
      start = end
    }
    if (!curve.changeDimension(2) || !curve.isValid || !curve.isClosed) throw error
    return curve
  }
}

// A plane is exactly affine in its native parameters. Preserve those UV
// coordinates so the original p-curves need no reprojection or fitting.
function fromOCPlane(o,face,r,keep) {
 const sa=keep(new o.BRepAdaptor_Surface(face,true)),
   uv=[sa.FirstUParameter(),sa.LastUParameter(),sa.FirstVParameter(),sa.LastVParameter()]
 if(!uv.every(Number.isFinite)||!(uv[0]<uv[1]&&uv[2]<uv[3]))throw Error('La cara plana té un domini il·limitat.')
 const surface=keep(r.NurbsSurface.create(3,false,2,2,2,2)),
   ku=keep(surface.knotsU()),kv=keep(surface.knotsV()),p=keep(surface.points())
 for(let i=0;i<2;i++) {
  ku.set(i,uv[i]);kv.set(i,uv[i+2])
  for(let j=0;j<2;j++) {
   const point=xyz(keep(sa.Value(uv[i],uv[j+2])))
   if(!point.every(Number.isFinite))throw Error('La cara plana conté coordenades no vàlides.')
   p.set(i,j,[...point,1])
  }
 }
 if(!surface.isValid)throw Error('La cara plana no es pot representar exactament.')
 return surface
}

export function exportBody(o,api,solid,r,k,tol,keep,trimGap=tol*.1,strict=false) {
 const take=keep,newK=g=>take(k.CommonObject.decode(g.encode())),T=o.TopAbs_ShapeEnum,F=o.TopAbs_Orientation.TopAbs_FORWARD,R=o.TopAbs_Orientation.TopAbs_REVERSED
 const out=take(new k.Brep()), vs=take(out.vertices),es=take(out.edges),fs=take(out.faces),ls=take(out.loops),ts=take(out.trims),vertices=[],edges=[]
 function vertex(raw) {
  let i=vertices.findIndex(v=>v.IsSame(raw));if(i>=0)return i
  const p=take(o.BRep_Tool.Pnt(raw));i=take(vs.add(new k.Point3d(...xyz(p)),tol)).vertexIndex
  vertices.push(raw);return i
 }
 function edgeRecord(raw){
  const e=api.cast(take(raw.Oriented(F)),'Edge'),old=edges.find(x=>x.e.IsSame(e))
  if(old)return old
  const ends=api.explore(e,T.TopAbs_VERTEX).map(v=>api.cast(v,'Vertex'))
  if(!ends.length)throw Error('L’aresta té extrems infinits.')
  const a=vertex(ends.find(v=>v.Orientation()===F)??ends[0]), b=vertex(ends.find(v=>v.Orientation()===R)??ends.at(-1))
  if(o.BRep_Tool.Degenerated(e)){const data={e,a,b,singular:true};edges.push(data);return data}
  const source=o.BRep_Tool.Curve(e,0,0),c=take(source.returnValue),trimmed=take(new o.Geom_TrimmedCurve(c,source.First,source.Last)),n=take(o.GeomConvert.CurveToBSplineCurve(trimmed))
  const curve=newK(fromOCCurve(n,r,false,take)),ci=out.addEdgeCurve(curve),edge=take(es.add(a,b,ci,tol))
  if(!edge)throw Error('El nucli 3DM ha rebutjat una aresta.')
  const data={e,a,b,id:edge.edgeIndex};edges.push(data);return data
 }
 for(const raw of api.explore(solid,T.TopAbs_FACE)){
  const f=api.cast(take(raw.Oriented(F)),'Face'),sa=take(new o.BRepAdaptor_Surface(f,false))
  const type=sa.GetType()
  const exact=type==='GeomAbs_BSplineSurface' ? fromOCSurface(take(sa.BSpline()),r,take) :
   strict && type==='GeomAbs_Plane' ? fromOCPlane(o,f,r,take) : null
  if(!exact)throw Error('Superfície de resultat no transferible sense aproximar: '+type)
  const surf=newK(exact),fi=take(fs.add(out.addSurface(surf)));fi.orientationIsReversed=raw.Orientation()===R
  const outer=take(o.BRepTools.OuterWire(f))
  for(const wr of api.explore(f,T.TopAbs_WIRE)){
   const wire=api.cast(wr,'Wire'),outermost=wire.IsSame(outer),loop=take(ls.add(outermost?k.BrepLoopType.Outer:k.BrepLoopType.Inner,fi)), order=[]
   for(const er of api.explore(wire,T.TopAbs_EDGE)){
    const e=api.cast(er,'Edge'),edge=edgeRecord(e),rev=e.Orientation()===R
    const cad=take(new o.BRepAdaptor_Curve2d(e,f)),uv=trimCurve2d(o,cad,r,take)
    if(rev)uv.reverse()
    order.push({uv,edge,rev,start:uv.pointAtStart,end:uv.pointAtEnd})
   }
   if(!order.length)throw Error('La cara conté un bucle buit.')
   const sequence=[order.shift()]
   while(order.length) {
    const end=sequence.at(-1).end, cost=order.map(x=>dist(x.start,end)), nearest=cost.indexOf(Math.min(...cost))
    if(cost[nearest]>trimGap)throw Error('El contorn UV retornat té un salt de '+cost[nearest])
    sequence.push(...order.splice(nearest,1))
   }
   // OCCT accepts adjacent p-curves with a small gap inside the edge tolerance.
   // An openNURBS loop must meet in parameter space, including at its last trim.
   for (let i=0;i<sequence.length;i++) {
    const current=sequence[i], next=sequence[(i+1)%sequence.length]
    const gap=dist(current.end,next.start)
    if(!gap)continue
    if(strict)continue // Never move a trim endpoint during STEP import. Validate below.
    const p=surf.pointAt(current.end[0],current.end[1]), q=surf.pointAt(next.start[0],next.start[1])
    const distance=Math.hypot(p.X-q.X,p.Y-q.Y,p.Z-q.Z)
    if(gap>trimGap || distance>tol || !next.uv.setStartPoint(current.end))
     throw Error('No es poden connectar els extrems dels trims a la tolerància del model ('+gap+', '+distance+').')
   }
   for(const {uv,edge,rev} of sequence){const ci=out.addTrimCurve(newK(uv));let trim
    if(edge.singular){const st=uv.pointAtStart;const en=uv.pointAtEnd;const u=surf.domain(0),v=surf.domain(1)
     const side=Math.abs(st[0]-en[0])<Math.abs(st[1]-en[1])?(Math.abs(st[0]-u.T0)<Math.abs(st[0]-u.T1)?k.IsoStatus.West:k.IsoStatus.East):(Math.abs(st[1]-v.T0)<Math.abs(st[1]-v.T1)?k.IsoStatus.South:k.IsoStatus.North)
     trim=take(ts.addSingularTrim(take(vs.get(edge.a)),loop,side,ci))
    }else trim=take(ts.add(take(es.get(edge.id)),rev,loop,ci))
    trim.setTolerances(tol,tol)
   }
  }
 }
 out.setTolerancesBoxesAndFlags(false,false,false,false,true,true,true,true)
 if(!out.isValid)throw Error('Topologia transferida invàlida. '+out.isValidWithLog()[1])
 if(solid.ShapeType()===T.TopAbs_SOLID && !out.isSolid)throw Error('La transferència ha obert el sòlid.')
 return out
}
