import { openCascadeBridge, withCascadeHandles } from './gold-occ-input.js'
import { exportBody, fromOCCurve } from './gold-occ-output.js'
import { getGoldSolidKernel } from './gold-solid-kernel.js'
import { withEntity } from './graph-gold-geometry.js'
import { withCurve } from './graph-curves.js'
import { V } from './math.js'
import { sphericalCapPatch } from './gold-spherical-patch.js'

const native = (g,type) => ({kind:'shape',op:'Native',args:[g.encode()],typeName:'Rhino.Geometry.'+type})

export function withGoldSolidContext(params,fn) {
  const o=getGoldSolidKernel()
  if(!o) throw Error('Cal carregar el nucli de manufac­tura de sòlids.')
  return withCascadeHandles(keep=>{
    const r=params.kernel||params.model.r, k=params.model.subdKernel, api=openCascadeBridge(o,keep)
    // Fit intersection curves more tightly than the document tolerance.
    const tolerance=Math.min(.001,params.model.settings.modelAbsoluteTolerance||.001)
    const body=(value,closed=false)=>withEntity(value,params,raw=>{
      const source=keep(k.CommonObject.decode(raw.encode()))
      const b=source instanceof k.Brep?source:keep(k.Brep.tryConvertBrep(source))
      if(!b?.isValid || (closed&&!b.isSolid))throw Error('Cal un B-rep 3DM vàlid'+(closed?' i tancat.':'.'))
      try {
        return api.importBody(r,k,b,tolerance).shape
      } catch (error) {
        // When p-curves of a valid closed 3DM body meet a freshly computed
        // intersection, a tighter 3-D curve fit can restore a consistent seam.
        if (!b.isSolid || error.message !== 'La transferència del sòlid no conserva la validesa topològica.') throw error
        return api.importBody(r,k,b,tolerance*.5).shape
      }
    })
    const edge=value=>withCurve(value,params,curve=>{
      const mk=keep(new o.BRepBuilderAPI_MakeEdge(api.geomCurve(curve,false)))
      if(!mk.IsDone())throw Error('No s’ha pogut transferir la corba.')
      return keep(mk.Edge())
    })
    const output=s=>{
      if(!keep(new o.BRepCheck_Analyzer(s,true)).IsValid())throw Error('El resultat té una topologia invàlida.')
      return native(exportBody(o,api,s,r,k,tolerance,keep),'Brep')
    }
    const outputCurve=raw=>{
      const e=api.cast(raw,'Edge'),source=o.BRep_Tool.Curve(e,0,0),s=keep(source.returnValue)
      const trimmed=keep(new o.Geom_TrimmedCurve(s,source.First,source.Last)),n=keep(o.GeomConvert.CurveToBSplineCurve(trimmed))
      return native(fromOCCurve(n,r,false,keep),'NurbsCurve')
    }
    return fn({o,r,k,api,keep,tolerance,body,edge,output,outputCurve})
  })
}
export function cutGoldSolids(object,tool,params) {
  if(!getGoldSolidKernel())return undefined
  return withGoldSolidContext(params,({o,body,api,output,keep})=>{
    const part=body(object,true), cutter=body(tool,true)
    const cut=keep(new o.BRepAlgoAPI_Cut(part,cutter))
    cut.Build()
    if(!cut.IsDone())throw Error('La intersecció de les superfícies dels dos sòlids ha fallat.')
    if(!cut.HasGenerated()&&!cut.HasModified()&&!cut.HasDeleted())return [object]
    const result=keep(cut.Shape()), T=o.TopAbs_ShapeEnum, shapes=api.explore(result,T.TopAbs_SOLID)
    if(!shapes.length && api.explore(result,T.TopAbs_FACE).length)throw Error('La diferència ha deixat una closca oberta.')
    return shapes.map(s=>s.IsSame(part)?object:output(s))
  })
}

export function fillGoldPatch([curves,points,spans,flexibility,trim],p) {
  curves=(curves||[]).filter(x=>x!=null)
  points=(points||[]).filter(x=>x!=null)
  const nc=curves.length
  if(!nc || !trim)throw Error('El pedaç necessita un contorn tancat i l’opció de retall.')
  if(flexibility!==1)throw Error('El grau de flexibilitat seleccionat no té una correspondència calibrada.')
  if(!Number.isInteger(spans)||spans<1||spans>100)throw Error('El nombre de trams del pedaç ha d’estar entre 1 i 100.')
  if(nc===1 && points.length>=6){
    const cap=withCurve(curves[0],p,(curve,r)=>withCascadeHandles(keep=>sphericalCapPatch(r,curve,points,p.model.settings.modelAbsoluteTolerance||.001,keep)))
    if(cap)return [cap]
  }
  if(nc===1 && !points.length){
    const planar=withCurve(curves[0],p,(curve,r)=>{
      if(!curve.isClosed || !curve.isPlanar(1e-8))return null
      const k=p.model.subdKernel
      return withCascadeHandles(keep=>{
        const n=keep(k.CommonObject.decode(curve.encode())),[ok,plane]=n.tryGetPlane(1e-8)
        if(!ok)return null
        const body=keep(k.Brep.createTrimmedPlane(plane,n))
        if(!body?.isValid)throw Error('El contorn del pedaç pla no és vàlid.')
        return native(body,'Brep')
      })
    })
    if(planar)return [planar]
  }
  return withGoldSolidContext(p,({o,edge,keep,output,tolerance})=>{
    const solve=keep(new o.BRepOffsetAPI_MakeFilling(3,24,3,false,1e-6,tolerance*.1,.01,.1,8,spans))
    for(const c of curves)solve.Add(edge(c),'GeomAbs_C0',true)
    for(const pt of points||[]) {
      const v=pt?.p||pt
      if(!Array.isArray(v)||v.length!==3||!v.every(Number.isFinite))throw Error('El pedaç conté un punt no vàlid.')
      solve.Add(keep(new o.gp_Pnt(...v)))
    }
    solve.Build()
    if(!solve.IsDone())throw Error('No es pot construir el pedaç amb aquests contorns i punts.')
    if(!Number.isFinite(solve.G0Error())||solve.G0Error()>(p.model.settings.modelAbsoluteTolerance||.001))
      throw Error('El pedaç supera la tolerància de les restriccions ('+solve.G0Error().toFixed(4)+').')
    return [output(keep(solve.Shape()))]
  })
}

export function splitGoldBrep([object,cutters],p) {
  if(!cutters?.length)return [[object]]
  return withGoldSolidContext(p,({o,body,keep,api,output})=>{
    const shape=body(object),tools=cutters.map(c=>body(c)), split=keep(new o.BRepAlgoAPI_Splitter())
    const list=ss=>{const ls=keep(new o.NCollection_List_TopoDS_Shape());for(const s of ss)ls.Append(s);return ls}
    split.SetArguments(list([shape]));split.SetTools(list(tools));split.Build()
    if(!split.IsDone())throw Error('Els talladors no han pogut dividir el B-rep.')
    const result=keep(split.Shape()),T=o.TopAbs_ShapeEnum
    for(const type of [T.TopAbs_SOLID,T.TopAbs_SHELL,T.TopAbs_FACE]){
      const parts=api.explore(result,type)
      if(parts.length)return [parts.map(s=>s.IsSame(shape)?object:output(s))]
    }
    throw Error('La divisió de B-rep no ha retornat cap cara.')
  })
}

export function intersectGoldBrepCurve([b,c],p) {
  return withGoldSolidContext(p,({o,body,edge,api,keep,outputCurve,tolerance})=>{
    const op=keep(new o.BRepAlgoAPI_Section(body(b),edge(c),true))
    if(!op.IsDone())throw Error('La intersecció de la corba amb el B-rep ha fallat.')
    const T=o.TopAbs_ShapeEnum,s=keep(op.Shape()),es=api.explore(s,T.TopAbs_EDGE),vs=api.explore(s,T.TopAbs_VERTEX),pts=[]
    for(const v of vs){const pt=keep(o.BRep_Tool.Pnt(api.cast(v,'Vertex'))),q=[pt.X(),pt.Y(),pt.Z()]
      if(!pts.some(x=>V.dist(x.p,q)<=tolerance))pts.push({kind:'point',p:q})}
    return [es.map(outputCurve),pts]
  })
}
export function trimGoldBrep([c,b],p) {
  return withGoldSolidContext(p,({o,body,edge,api,keep,outputCurve})=>{
    const s=body(b,true),e=edge(c), T=o.TopAbs_ShapeEnum
    return [o.BRepAlgoAPI_Common,o.BRepAlgoAPI_Cut].map(Op=>{
      const op=keep(new Op(e,s));op.Build()
      if(!op.IsDone())throw Error('El retall de la corba amb el B-rep ha fallat.')
      return api.explore(keep(op.Shape()),T.TopAbs_EDGE).map(outputCurve)
    })
  })
}
