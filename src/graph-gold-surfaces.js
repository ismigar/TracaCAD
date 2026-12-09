import {prismaticCap} from './gold-cap-prism.js'
import { filletGoldEdges } from './gold-edge-fillet.js'
import { V } from './math.js'
import { owned } from './model.js'
import { withCurve, withNative, closestCurveLocation, curveLengthMap } from './graph-curves.js'
import { gridSurface } from './cad-network-surfaces.js'
import { capGoldBrep, sewGoldBreps } from './gold-brep-topology.js'
import { railFirstSurface, sweepClosedSection, sweepCrossingLines, sweepGuidedLines, sweepGuidedProfiles } from './gold-rail-sweeps.js'
import { sweepToTip } from './gold-sweep-tip.js'
import { intersectGoldBreps } from './gold-brep-intersection.js'
import {splitGoldMesh} from './gold-mesh-split19.js'
import {fillGoldPatch, splitGoldBrep, intersectGoldBrepCurve, trimGoldBrep} from './gold-solid-ops19.js'
import { sporph } from './gold-sporph.js'
import { voronoi3D, splitWithCells } from './gold-voronoi.js'
import { ringNetworkSurface } from './gold-network-surface.js'
import { dimensions, principalSurface, splitPlanarSurface } from './gold-surface-analysis18.js'

export const goldSurfaceGuids = {
  '4b87eb13-f87c-4ff1-ae0e-6c9f1f2aecbd': 'goldFilletEdge',
  '1addcc85-b04e-46e6-bd4a-6f6c93bf7efd': 'goldJoinBreps',
  '75164624-395a-4d24-b60b-6bf91cab0194': 'goldSweepTwo',
  'b648d933-ddea-4e75-834c-8f6f3793e311': 'goldCapHoles',
  '6e5de495-ba76-42d0-9985-a5c265e9aeca': 'goldRuledSurface',
  '962034e9-cc27-4394-afc4-5c16e3447cf9': 'goldExtrude',
}
const tol = p => p.model?.settings.modelAbsoluteTolerance || .001
function encoded(g, typeName) {
  if (!g?.isValid) throw Error('La superfície no és vàlida.')
  return {kind:'shape',op:'Native',args:[g.encode()],typeName:'Rhino.Geometry.'+typeName}
}
function brep(k,g,keep) {
  const b=g instanceof k.Brep ? g : keep(k.Brep.tryConvertBrep(g))
  if(!b?.isValid)throw Error('Cal una superfície o un B-rep vàlid.')
  return b
}
function withBreps(inputs,p,fn) {
  const k=p.model?.subdKernel
  if(!k)throw Error('Cal carregar el nucli de topologia 3DM.')
  return owned(keep=>fn(k,inputs.map(g=>withNative(g,p,s=>brep(k,keep(k.CommonObject.decode(s.encode())),keep))),keep))
}
const pointAt=(curve,t)=>curve.pointAt(curve.domain[0]+t*(curve.domain[1]-curve.domain[0]))
const mix=(a,b,t)=>V.add(a,V.mul(V.sub(b,a),t))
function ruled(r,c,d,t) {
  const s=t(r.NurbsSurface.createRuledSurface(c,d))
  if(!s?.isValid)throw Error('No s’ha pogut construir la superfície reglada.')
  return s
}
function circularProfile(curve,tol) {
  if(!curve.isClosed) return null
  const a=curve.pointAtStart,b=pointAt(curve,1/3),c=pointAt(curve,2/3)
  const ab=V.sub(b,a),ac=V.sub(c,a),n=V.cross(ab,ac),den=2*V.dot(n,n)
  if(den<1e-22)return null
  const center=V.add(a,V.mul(V.add(V.mul(V.cross(ac,n),V.dot(ab,ab)),V.mul(V.cross(n,ab),V.dot(ac,ac))),1/den))
  const norm=V.unit(n),radius=V.dist(a,center)
  const count=Math.max(64,Math.min(2048,curve.spanCount*12))
  for(let i=0;i<=count;i++){
    const d=V.sub(pointAt(curve,i/count),center)
    if(Math.abs(V.dot(d,norm))>tol*.12 || Math.abs(Math.hypot(...d)-radius)>tol*.12)return null
  }
  return {center,n:norm,radius}
}
// Concentric circular rails carry one meridian section through a full revolution without scaling.
function sweepCircularRails(r,rails,profiles,tol,keep){
  if(profiles.length!==1)return null
  const circles=rails.map(c=>circularProfile(c,tol))
  if(circles.some(c=>!c))return null
  const [a,b]=circles,d=V.sub(b.center,a.center),axis=a.n
  if(Math.abs(V.dot(axis,b.n))<.999999 || Math.hypot(...V.cross(d,axis))>tol*.12)return null
  if(Math.hypot(a.radius-b.radius,V.dot(d,axis))<tol)return null
  const profile=profiles[0],relative=q=>V.sub(q,a.center)
  const radial=q=>{const x=relative(q);return V.sub(x,V.mul(axis,V.dot(x,axis)))}
  const first=radial(profile.pointAtStart)
  if(Math.hypot(...first)<tol)return null
  const dir=V.unit(first),normal=V.cross(axis,dir)
  const count=Math.min(4096,Math.max(96,profile.spanCount*16))
  for(let i=0;i<=count;i++){
    const x=relative(pointAt(profile,i/count))
    if(Math.abs(V.dot(x,normal))>tol*.12 || V.dot(x,dir)<-tol*.12)return null
  }
  // Each radial meridian follows the same rigid rotation, even when a rail crosses its interior.
  const line=keep(new r.Line(a.center,V.add(a.center,axis)))
  const surface=keep(r.RevSurface.create(profile,line,0,2*Math.PI))
  const body=surface && keep(r.Brep.createFromRevSurface(surface,false,false))
  return body?.isValid && (!profile.isClosed || body.isSolid)?encoded(body,'Brep'):null
}
// Split the original NURBS into exact Bezier spans before changing the
// knot intervals. This preserves the meridian while U follows rail length.
function lengthParameterMeridian(rail,tolerance,keep) {
  const curve=keep(rail.toNurbsCurve()), measure=curveLengthMap(curve)
  const breaks=new Map(), knots=keep(curve.knots())
  function split(a,b,start,end,depth) {
    const linear=f=>start+f*(end-start)
    const length=f=>measure.lengthAt(a+f*(b-a))
    if (depth<10 && [.25,.5,.75].some(f=>Math.abs(length(f)-linear(f))>tolerance*.05)) {
      const mid=(a+b)/2, half=length(.5)
      split(a,mid,start,half,depth+1)
      split(mid,b,half,end,depth+1)
    } else breaks.set(b,end)
  }
  breaks.set(measure.breaks[0],0)
  for(let i=1;i<measure.breaks.length;i++) {
    const a=measure.breaks[i-1], b=measure.breaks[i]
    split(a,b,breaks.get(a),measure.lengthAt(b),0)
  }
  if(!curve.makePiecewiseBezier(false))throw Error('No es poden parametrar els trams de la guia.')
  const known=new Set(knots.toList())
  for(const u of breaks.keys())
    if(!known.has(u) && !knots.insertKnot(u,curve.degree))throw Error('No es pot subdividir la guia.')
  const updated=knots.toList().map(u=>breaks.get(u))
  if(updated.some(u=>!Number.isFinite(u)))throw Error('Interval de guia invàlid.')
  updated.forEach((value,i)=>knots.set(i,value))
  if(!curve.isValid)throw Error('La guia parametritzada per longitud no és vàlida.')
  return curve
}
function rotationalSweep(r,rails,profiles,tol,keep,constantHeight) {
  const sections=profiles.map(c=>circularProfile(c,tol))
  if(sections.some(x=>!x))return null
  const {center,n}=sections[0]
  const radial=q=>{const d=V.sub(q,center);return V.sub(d,V.mul(n,V.dot(n,d)))}
  if(sections.some(s=>Math.abs(V.dot(s.n,n))<.999999 || Math.hypot(...radial(s.center))>tol*.12))return null
  const halfTurn=q=>V.sub(q,V.mul(radial(q),2))
  for(let i=0;i<=64;i++){
    const p=pointAt(rails[0],i/64)
    if(V.dist(halfTurn(p),pointAt(rails[1],i/64))>tol*.25)return null
    if(constantHeight && Math.abs(Math.hypot(...radial(p))-sections[0].radius)>tol*.12)return null
  }
  let firstSectionRadial
  for(const s of sections){
    const test = q=>Math.hypot(V.dot(V.sub(q,s.center),n), Math.hypot(...radial(q))-s.radius)
    const samples=Array.from({length:65},(_,i)=>test(pointAt(rails[0],i/64)))
    let best=samples.indexOf(Math.min(...samples)),lo=Math.max(0,(best-1)/64),hi=Math.min(1,(best+1)/64)
    for(let i=0;i<40;i++){const a=(2*lo+hi)/3,b=(lo+2*hi)/3;if(test(pointAt(rails[0],a))<test(pointAt(rails[0],b)))hi=b;else lo=a}
    const refined=pointAt(rails[0],(lo+hi)/2)
    const contact=samples[best]<=test(refined) ? pointAt(rails[0],best/64) : refined
    if(test(contact)>tol*.25)return null
    firstSectionRadial ??= radial(contact)
  }
  const axis=keep(new r.Line(center,V.add(center,n)))
  const sectionStart=radial(profiles[0].pointAtStart)
  const angle=Math.atan2(V.dot(n,V.cross(firstSectionRadial,sectionStart)),V.dot(firstSectionRadial,sectionStart))
  const meridian=lengthParameterMeridian(rails[0],tol,keep)
  meridian.rotate(angle,n,center)
  const rotation=keep(r.RevSurface.create(meridian,axis,0,2*Math.PI))
  if(!rotation)return null
  const surface=railFirstSurface(r,rotation,keep)
  surface.setDomain(1,[0,curveLengthMap(profiles[0]).total])
  const brep=keep(r.Brep.createFromSurface(surface))
  return brep?.isValid?encoded(brep,'Brep'):null
}
function sweep2(a,b,sections,height,p) {
  if(!sections?.length)throw Error('Cal almenys un perfil transversal.')
  return owned(keep=>{
    const r=p.kernel||p.model.r, tolerance=tol(p), take=s=>withCurve(s,p,c=>keep(c.duplicate()))
    const rails=[take(a),take(b)], profiles=sections.map(take)
    const circular=sweepCircularRails(r,rails,profiles,tolerance,keep)
    if(circular)return circular
    const ends=c=>[c.pointAtStart,c.pointAtEnd]
    const nparam=(c,pt)=>{const [,u,d]=closestCurveLocation(c,pt);return [(u-c.domain[0])/(c.domain[1]-c.domain[0]),d]}
    if(profiles.every(c=>c.isClosed)) {
      const revolved=rotationalSweep(r,rails,profiles,tolerance,keep,height)
      if(revolved)return revolved
      rails[1].reverse()
      const opposite=rotationalSweep(r,rails,profiles,tolerance,keep,height)
      if(opposite)return opposite
      rails[1].reverse()
      if(!height && profiles.length===1){
        const tip=sweepToTip(r,rails,profiles[0],tolerance,keep)
        if(tip)return encoded(tip,'Brep')
      }
    }
    if(V.dot(rails[0].tangentAtStart,rails[1].tangentAtStart)<0)rails[1].reverse()
    const transported=profiles.length===1&&profiles[0].isClosed
      ? sweepClosedSection(r,rails,profiles[0],height,tolerance,keep)
      : sweepCrossingLines(r,rails,profiles,tolerance,keep) || sweepGuidedLines(r,rails,profiles,height,tolerance,keep) || sweepGuidedProfiles(r,rails,profiles,height,tolerance,keep)
    if(transported)return encoded(transported,'Brep')
    const info=profiles.map(curve=>{
      const [start,end]=ends(curve)
      const direct=[nparam(rails[0],start),nparam(rails[1],end)], rev=[nparam(rails[0],end),nparam(rails[1],start)]
      const reverse=rev[0][1]+rev[1][1]<direct[0][1]+direct[1][1]
      const [[u,du],[v,dv]]=reverse?rev:direct
      if(Math.max(du,dv)>tolerance)throw Error('Els extrems del perfil han de tocar les dues guies.')
      if(reverse)curve.reverse()
      return {curve,u,v}
    }).sort((x,y)=>x.u-y.u)
    const asBrep=s=>encoded(keep(r.Brep.createFromSurface(s)),'Brep')
    if(info.every(o=>o.curve.isLinear(tolerance)&&Math.abs(o.u-o.v)<1e-8))
      return asBrep(ruled(r,...rails,keep))
    const motion=rails.map(c=>V.sub(c.pointAtEnd,c.pointAtStart))
    if(rails.every(c=>c.isLinear(tolerance)) && V.dist(...motion)<=tolerance && info.length===1){
      const c=info[0].curve, ca=keep(c.duplicate()),cb=keep(c.duplicate())
      ca.translate(V.sub(rails[0].pointAtStart,c.pointAtStart))
      cb.translate(V.sub(rails[0].pointAtEnd,c.pointAtStart))
      return asBrep(ruled(r,ca,cb,keep))
    }
    for(let i=1;i<info.length;i++)if(info[i].u-info[i-1].u<1e-9||info[i].v-info[i-1].v<1e-9)
      throw Error('Els perfils no tenen el mateix ordre sobre les dues guies.')
    function axes(u,v){
      const o=pointAt(rails[0],u),end=pointAt(rails[1],v), span=V.sub(end,o),len=Math.hypot(...span),x=V.unit(span)
      const tangent=(c,t)=>c.tangentAt(c.domain[0]+t*(c.domain[1]-c.domain[0]))
      const n=V.unit(V.cross(x,V.add(tangent(rails[0],u),tangent(rails[1],v))))
      if(len<=1e-10||Math.hypot(...n)<.5)throw Error('Les guies conflueixen o tenen una secció degenerada.')
      return {o,len,x,y:V.cross(n,x),n}
    }
    for(const profile of info)profile.frame=axes(profile.u,profile.v)
    const stations=[...info]
    if(stations[0].u>1e-9)stations.unshift({...stations[0],u:0,v:0})
    if(stations.at(-1).u<1-1e-9)stations.push({...stations.at(-1),u:1,v:1})
    const evalSurface=(u,v)=>{
      const j=stations.findIndex((s,i)=>i&&s.u>=u-1e-12),left=stations[j-1],right=stations[j]
      if(!left||!right)throw Error('No es pot parametrizar el tram del perfil.')
      const f=(u-left.u)/(right.u-left.u),basis=axes(u,left.v+f*(right.v-left.v))
      const mapped=({curve,frame})=>{
        const rel=V.sub(pointAt(curve,v),frame.o), w=basis.len/frame.len, h=height?1:w
        return V.add(basis.o,V.add(V.mul(basis.x,w*V.dot(rel,frame.x)),V.add(V.mul(basis.y,h*V.dot(rel,frame.y)),V.mul(basis.n,h*V.dot(rel,frame.n)))))
      }
      return mix(mapped(left),mapped(right),f)
    }
    for(const count of [9,17,33,63]){
      const pts=[]
      for(let i=0;i<count;i++)for(let j=0;j<count;j++)pts.push(evalSurface(i/(count-1),j/(count-1)))
      const result=owned(t=>{
        const s=gridSurface(r,count,count,pts,{},true,t),ud=s.domain(0),vd=s.domain(1)
        const check=(u,v)=>V.dist(s.pointAt(ud[0]+u*(ud[1]-ud[0]),vd[0]+v*(vd[1]-vd[0])),evalSurface(u,v))<=tolerance
        for(let i=0;i<count-1;i++)for(let j=0;j<count-1;j++) {
          const u=(i+.5)/(count-1),v=(j+.5)/(count-1)
          if(!check(u,v)||(!j&&(!check(u,0)||!check(u,1))))return null
        }
        for(const section of info)for(let j=0;j<count;j++)if(!check(section.u,j/(count-1)))return null
        return encoded(t(r.Brep.createFromSurface(s)),'Brep')
      })
      if(result)return result
    }
    throw Error('El recorregut no ha assolit la tolerància del document.')
  })
}
function extrude(base,direction,p) {
  const v=direction?.v||direction
  if(!Array.isArray(v)||v.length!==3||!v.every(Number.isFinite)||Math.hypot(...v)<1e-12)throw Error('Cal un vector d’extrusió vàlid.')
  return withNative(base,p,(g,r)=>owned(t=>{
    if(g instanceof r.Curve){
      const end=t(g.duplicate())
      end.translate(v)
      const surface=railFirstSurface(r,ruled(r,g,end,t),t)
      surface.setDomain(0,[0,Math.hypot(...v)])
      return encoded(surface,'NurbsSurface')
    }
    const b=brep(r,g,t), faces=t(b.faces())
    if(faces.count!==1)throw Error('Cal una superfície o una única cara per extrudir.')
    return encoded(t(t(faces.get(0)).createExtrusion(t(new r.LineCurve([0,0,0],v)),true)),'Brep')
  }))
}
function ghRuledSurface([a,b],ctx) {
  if (ctx.componentGuid && (a === null || b === null)) return [null]
  return withCurve(a,ctx,(ca,r)=>withCurve(b,ctx,cb=>owned(t=>[encoded(ruled(r,ca,cb,t),'NurbsSurface')])))
}

function capPlanarHoles([shape], ctx) {
  const original = ctx.componentGuid?.toLowerCase() === 'b648d933-ddea-4e75-834c-8f6f3793e311'
  if (original && shape === null) return [null]
  const noCap = () => {
    const message = 'El tapament no ha retornat cap resultat.'
    if (!ctx.reportItemError) throw Error(message)
    ctx.reportItemError(message)
    return [null]
  }
  // Grasshopper emits a null and an item error for a planar open face:
  // making a second coincident face would create a zero-volume solid.
  if (original && withNative(shape, ctx, (g, r) => owned(keep => {
    const f = g instanceof r.Brep ? keep(g.faces()) : undefined
    const surface = g instanceof r.Surface ? g : f?.count === 1 ? keep(f.get(0)) : undefined
    return !!surface && surface.isPlanar(1e-9)
  }))) return noCap()
  const prism = prismaticCap(shape, ctx)
  if (prism) return [prism]
  return withBreps([shape], ctx, (k, [b], keep) => {
    const result = capGoldBrep(k, b, tol(ctx), keep)
    if (original && !b.isSolid && keep(result.faces).count === keep(b.faces).count) return noCap()
    return [encoded(result, 'Brep')]
  })
}

export function registerGoldSurfaces(def){
  const set=(type,label,ins,outs,fn,extra={})=>def(type,label,'Superfícies',ins,outs,[],fn,{gold:true,...extra})
  set('goldFilletEdge','Arrodoneix les arestes',['B-rep','Unió','Mètrica','Arestes','Radis'],['B-rep'],filletGoldEdges,{listInputs:[3,4],optional:[1,2,3,4]})
  set('goldPatch','Pedaç per corbes i punts',['Corbes','Punts','Trams','Flexibilitat','Retalla'],['Superfície'],fillGoldPatch,{listInputs:[0,1],optional:[0,1]})
  set('goldMeshSplit','Divideix la malla',['Malla','Talladors'],['Fragments'],splitGoldMesh,{listInputs:[1],listOutputs:[0]})
  set('goldSplitBrep','Divideix el B-rep',['B-rep','Talladors'],['Fragments'],splitGoldBrep,{listInputs:[1],listOutputs:[0],optional:[1]})
  set('goldBrepCurve','Intersecció de B-rep i corba',['B-rep','Corba'],['Corbes','Punts'],intersectGoldBrepCurve,{listOutputs:[0,1]})
  set('goldTrimBrep','Retalla la corba amb un sòlid',['Corba','B-rep'],['Dins','Fora'],trimGoldBrep,{listOutputs:[0,1]})
  set('goldIntersectBreps','Intersecció de B-reps',['B-rep A','B-rep B'],['Corbes','Punts'],intersectGoldBreps,{listOutputs:[0,1]})
  set('goldSporph','Deformació entre dues superfícies',['Geometria','Base','Paràmetres base','Destinació','Paràmetres destinació','Rígid'],['Geometria'],sporph,{optional:[2,4,5]})
  set('goldVoronoi3D','Voronoi 3D',['Punts','Caixa'],['Cel·les','Frontera'],voronoi3D,{listInputs:[0],listOutputs:[0,1]})
  set('goldSplitMultiple','Divideix un B-rep amb diversos talladors',['B-rep','Talladors'],['Fragments'],splitWithCells,{listInputs:[1],listOutputs:[0]})
  set('goldNetworkSurface','Superfície per xarxa',['Corbes U','Corbes V','Continuïtat'],['Superfície'],ringNetworkSurface,{listInputs:[0,1]})
  set('goldSurfaceDimensions','Dimensions de la superfície',['Superfície'],['Amplada','Alçada'],dimensions)
  set('goldPrincipalCurvature','Curvatures principals',['Superfície','UV'],['Pla','C1','C2','D1','D2'],principalSurface)
  set('goldSplitSurface','Divideix superfície',['Superfície','Corbes'],['Fragments'],splitPlanarSurface,{listInputs:[1],listOutputs:[0]})
  set('goldRuledSurface','Superfície reglada',['Corba A','Corba B'],['Superfície'],ghRuledSurface)
  set('goldExtrude','Extrusió',['Base','Direcció'],['Extrusió'],([g,v],p)=>[extrude(g,v,p)])
  set('goldSweepTwo','Escombratge amb dues guies',['Guia 1','Guia 2','Seccions','Alçada constant'],['B-rep'],([a,b,sections,height],p)=>[sweep2(a,b,sections,height,p)],{listInputs:[2]})
  set('goldCapHoles','Tapa els forats plans',['B-rep'],['B-rep'],capPlanarHoles)
  set('goldJoinBreps','Uneix B-reps',['B-reps'],['B-reps','Tancats'],([gs],p)=>withBreps(gs,p,(k,bs,t)=>{
    const out=sewGoldBreps(k,bs,tol(p),t)
    return [out.map(b=>encoded(b,'Brep')),out.map(b=>b.isSolid)]
  }),{listInputs:[0],listOutputs:[0,1]})
}
