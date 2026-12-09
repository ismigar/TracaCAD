import {beforeHole,storeFeature} from './cad-solids19.js'
import {owned,nativePlane} from './model.js'
import {V} from './math.js'
import {curveLengthMap,closestCurveLocation} from './graph-curves.js'
import {nearestSurface} from './cad-curve-edit.js'
import {segmentClosest,closestTriangle,modelTree} from './cad-spatial-query.js'
import {sharpPolygonOffset,openProfileOffset} from './gold-profile-offset.js'
import {documentStyle} from './cad-style-data.js'
import {toNewKernel,toEditorKernel} from './cad-kernel-bridge.js'
import {massProperties} from './cad-mass.js'
import {booleanMesh} from './boolean.js'
import {geometryFor} from './display.js'
const p=label=>({type:'point',label}),n=label=>({type:'number',measure:'factor',label}),o=label=>({type:'object',label}),hit=label=>({type:'hit',label}),txt=label=>({type:'text',label})
const spec=(label,args=[],min=0)=>[label,'Modelatge i anotació',args,min]
export const engine18={
  ArrayCrv:spec('Distribueix la selecció per longitud d’arc',[o('Corba de recorregut'),n('Nombre de posicions, inclòs l’original')],1),
  ArrayCrvOld:spec('Matriu per longitud d’arc amb orientació tangent',[o('Corba de recorregut'),n('Nombre de posicions')],1),
  ArraySrf:spec('Copia una selecció segons els marcs UV de la superfície',[o('Superfície sense retallar'),n('Nombre de posicions U'),n('Nombre de posicions V')],1),
  OrientOnSrf:spec('Orienta còpies al pla tangent de la superfície',[p('Punt base dels objectes'),hit('Superfície i punt de destinació')],1),
  OrientOnCrvPerp:spec('Orienta una còpia perpendicularment a la corba',[p('Punt base'),p('Punt de l’eix X d’origen'),hit('Corba i punt de destinació')],1),
  MoveNormal:spec('Desplaça els objectes en la direcció normal',[hit('Superfície de referència'),n('Distància amb signe')],1),
  MoveUntrimmedFace:spec('Desplaça la cara completa d’una superfície lliure',[p('Punt d’origen'),p('Punt de destinació')],1),
  OffsetCurves18:spec('Crea paral·leles de corba al pla actiu',[n('Distància amb signe')],1),
  OffsetMultiple:spec('Desplaça diverses corbes al seu pla',[n('Distància amb signe')],1),
  Ribbon:spec('Uneix una corba amb la seva paral·lela per una superfície reglada',[n('Distància amb signe')],1),
  RibbonOffset:spec('Crea una cinta de perfil tancat',[n('Distància amb signe')],1),
  RailRevolve:spec('Revoluciona un perfil segons una guia circular coaxial',[o('Perfil'),o('Guia circular'),p('Inici de l’eix'),p('Final de l’eix')]),
  MakeNonPeriodic:spec('Fixa els extrems d’una NURBS periòdica',[],1),
  SimplifyCrv:spec('Simplifica corbes lineals, circulars i poligonals',[],1),
  InsertKink:spec('Insereix un nus de multiplicitat completa',[hit('Tria la posició sobre la corba')]),
  RoundHole:spec('Perfora una cara plana amb un cilindre',[hit('Punt de la cara plana que s’ha de perforar'),n('Radi'),n('Profunditat cap a l’interior')]),
  MakeHole:spec('Perfora un cos tancat amb un perfil del pla actiu',[o('Cos tancat'),n('Profunditat amb signe des del perfil')],1),
  PlaceHole:spec('Col·loca el perfil i perfora un cos al pla actiu',[o('Cos tancat'),p('Punt base del perfil'),p('Punt d’inserció'),n('Gir en graus'),n('Profunditat amb signe')],1),
  LinePerpTwo:spec('Construeix la perpendicular comuna a dos segments',[o('Primera recta'),o('Segona recta')]),
  EvaluatePt:spec('Llegeix les coordenades del punt',[p('Punt a avaluar')]),
  AddGuide:spec('Afegeix una guia infinita',[p('Primer punt de la guia'),p('Segon punt de la guia')]),
  GuideAutoHide:spec('Alterna les guies durant la selecció de punts'),RemoveGuide:spec('Elimina la guia més pròxima al punt',[p('Punt sobre la guia')]),
  Leader:spec('Crea un indicador amb text',[txt('Text'),{type:'polyline',label:'Punts des de la punta de la fletxa, després Retorn',minimum:2}]),
  Centermark:spec('Marca el centre d’un cercle o arc',[],1),
  DimOrdinate:spec('Crea una cota de coordenada',[p('Punt que cal acotar'),p('Posició de la línia indicadora')]),
  DimUserText:spec('Canvia el text d’una cota, <> insereix la mesura',[txt('Text de la cota')],1),
  DimRecenterText:spec('Centra el text de la cota',[],1),
  ScaleTextHeight:spec('Multiplica l’alçada de l’anotació',[n('Factor d’alçada')],1),
  SetDimensionLayer:spec('Assigna la capa de les cotes',[txt('Nom de la capa, o Current')]),
  ConvertDots:spec('Converteix punts de text en anotacions',[n('Alçada del text en unitats del document')],1),
  Shear:spec('Deforma per cisallament en el pla de construcció',[p('Origen de l’eix'),'axis','angle'].map(a=>a==='axis'?p('Punt en la direcció de l’eix'):a==='angle'?n('Angle en graus'):a),1),
}
export const engineVariants={'line perpendicular 2curves':'LinePerpTwo','offset':'OffsetCurves18','orientoncrv pause pause pause perpendicular':'OrientOnCrvPerp','move pause normal':'MoveNormal','addguide autohide enterend':'GuideAutoHide'}
const unit=q=>{const length=Math.hypot(...q);if(!(length>1e-12))throw Error('Direcció indeterminada.');return V.mul(q,1/length)}
const vector=(k,q)=>new k.Vector3d(...q),point=(k,q)=>new k.Point3d(...q)
function axesFrom(x,n){n=unit(n);x=unit(V.sub(x,V.mul(n,V.dot(x,n))));return {x,y:unit(V.cross(n,x)),n}}
function perpendicular(n,hint){n=unit(n);const xx=Math.abs(V.dot(n,hint))>.99?(Math.abs(n[0])<.8?[1,0,0]:[0,1,0]):hint;return axesFrom(xx,n)}
function rigid(from,src,to,dst,r,t){
  const a=[src.x,src.y,src.n],b=[dst.x,dst.y,dst.n],xf=t(r.Transform.identity())
  for(let i=0;i<3;i++){let h=to[i];for(let j=0;j<3;j++){const v=b.reduce((sum,col,k)=>sum+col[i]*a[k][j],0);xf['m'+i+j]=v;h-=v*from[j]}xf['m'+i+'3']=h}return xf
}
function transformed(m,ids,xf,t,copy=true){return ids.map(id=>m.withObject(id,(g,a)=>{const geom=t(g.duplicate());if(!geom.transform(xf)||!geom.isValid)throw Error('La transformació no és vàlida en aquest objecte.');if(!copy)m.objects.delete(id);return m.checkId(m.objects.add(geom,a))}))}
function boundsFrame(r,s,u,v){const pt=s.pointAt(u,v),normal=s.normalAt(u,v),ds=s.domain(0),du=(ds[1]-ds[0])*1e-6
  const a=s.pointAt(Math.max(ds[0],u-du),v),b=s.pointAt(Math.min(ds[1],u+du),v);return [pt,axesFrom(V.sub(b,a),normal)]}
function surfaceOf(m,g,t){if(g instanceof m.r.Surface)return g;if(g instanceof m.r.Brep){const f=t(g.faces());if(f.count===1){const face=t(f.get(0));if(g.isSurface)return face}}throw Error('L’operació necessita una superfície única i sense retalls.')}
function add(m,g,a){if(!g?.isValid)throw Error('El resultat geomètric ha quedat invàlid.');return m.checkId(m.objects.add(g,a))}
export const guideRows=m=>JSON.parse(m.documentText('tracacad.guides.v1')||'[]')
function offset(m,g,d,axes,t){
  const r=m.r,tol=m.settings.modelAbsoluteTolerance
  if(!(g instanceof r.Curve)||!Number.isFinite(d)||Math.abs(d)<1e-10)throw Error('Selecciona una corba amb distància no nul·la.')
  if(g.isLinear(tol*.001)){const dir=unit(V.sub(g.pointAtEnd,g.pointAtStart));if(Math.abs(V.dot(dir,axes.n))>1e-7)throw Error('La recta ha de ser paral·lela al pla.');const q=V.mul(unit(V.cross(dir,axes.n)),d);return t(new r.LineCurve(V.add(g.pointAtStart,q),V.add(g.pointAtEnd,q)))}
  if(g.isArc(tol*.001)||g.isCircle(tol*.001)){const arc=t(g.tryGetArc(tol*.001));if(!arc||Math.abs(V.dot(arc.plane.zAxis,axes.n))<1-1e-7)throw Error('El cercle ha de ser paral·lel al pla actiu.');const radius=arc.radius+d*Math.sign(V.dot(arc.plane.zAxis,axes.n));if(radius<=tol)throw Error('Desplaçament superior al radi.');const q=t(g.duplicate());if(!q.transform(t(r.Transform.scale(arc.center,radius/arc.radius))))throw Error('No es pot desplaçar l’arc.');return q}
  if(g.isPolyline()&&g.isClosed)return t(new r.PolylineCurve(sharpPolygonOffset(g,axes,d,tol).args[0]))
  if(g instanceof r.PolyCurve)return t(r.CommonObject.decode(openProfileOffset(g,r,axes,d,tol).args[0]))
  throw Error('El desplaçament admet rectes, arcs, polígons convexos i policorbes amb unions tangents.')
}
function nativeAnnotation(m,cmd,ids,args,ax,t){
  const k=m.subdKernel,r=m.r;if(!k)throw Error('Cal carregar el nucli d’anotacions.')
  const style=documentStyle(m,t), plane=o=>new k.Plane(point(k,o),vector(k,ax.x),vector(k,ax.y)),up=k.UnitSystem.values[m.settings.modelUnitSystem.value]
  const put=(g,name,attr)=>{if(!g)throw Error('No s’ha pogut construir l’anotació.');g.dimensionStyleId=style.id;if(g instanceof k.Dimension&&!(g instanceof k.Centermark))g.updateDimensionText(style,up);const native=toEditorKernel(m,g,t,style),a=attr||t(m.attr(name));if(!attr&&g instanceof k.Dimension&&m.dimensionLayerName){const layer=m.layerList().find(l=>l.name===m.dimensionLayerName&&l.visible&&!l.locked);if(!layer)throw Error('Capa de cotes absent o blocada.');a.layerIndex=layer.index}return add(m,native,a)}
  if(cmd==='Leader'){const pts=args[1];return [put(t(k.Leader.create(args[0],plane(pts[0]),style,pts.map(p=>point(k,p)))),'Indicador')]}
  if(cmd==='DimOrdinate'){const [at,leader]=args,delta=V.sub(leader,at),direction=Math.abs(V.dot(delta,ax.y))>=Math.abs(V.dot(delta,ax.x))?'Xaxis':'Yaxis',orig=ax.origin||[0,0,0];return [put(t(k.OrdinateDimension.create(style,plane(orig),k.OrdinateDimensionMeasuredDirection[direction],point(k,orig),point(k,at),point(k,leader),0,0)),'Cota de coordenada')]}
  return ids.map(id=>m.withObject(id,(g,a)=>{
    if(cmd==='Centermark'){if(!(g instanceof r.Curve)||!g.isArc(m.settings.modelAbsoluteTolerance*.01)&&!g.isCircle(m.settings.modelAbsoluteTolerance*.01))throw Error('Selecciona cercles o arcs.');const arc=t(g.tryGetArc(m.settings.modelAbsoluteTolerance*.01)),pl=arc.plane,geom=t(new k.Centermark(new k.Plane(point(k,arc.center),vector(k,pl.xAxis),vector(k,pl.yAxis)),point(k,arc.center),arc.radius));return put(geom,'Marca de centre')}
    if(cmd==='ConvertDots'){if(!(g instanceof r.TextDot)||!(args[0]>0))throw Error('Selecciona punts de text i una alçada positiva.');const geo=t(k.TextEntity.create(g.text,plane(g.point),style,false,0,0));geo.textHeight=args[0];m.objects.delete(id);return put(geo,'Text',a)}
    if(!(g instanceof r.AnnotationBase))throw Error('Selecciona anotacions.')
    const geo=toNewKernel(m,g,t);if(cmd==='ScaleTextHeight'){if(!(args[0]>0))throw Error('Factor d’alçada no vàlid.');geo.textHeight=(geo.textHeight||style.textHeight)*args[0]}
    else{if(!(geo instanceof k.Dimension))throw Error('Selecciona cotes.');if(cmd==='DimRecenterText')geo.useDefaultTextPoint=true;else geo.textFormula=args[0]}
    m.objects.delete(id);return put(geo,a.name,a)
  }))
}
function pierce(m,solid,profile,depth,ax,t,manifold){
  if(!Number.isFinite(depth)||!depth)throw Error('Cal una profunditat diferent de zero.')
  if(!profile.isClosed)throw Error('El perfil de perforació ha de ser tancat.')
  const face=t(m.r.Brep.createTrimmedPlane(nativePlane(ax,profile.pointAtStart),profile));if(!face?.isValid)throw Error('El perfil ha de ser pla i simple.')
  const end=V.add(profile.pointAtStart,V.mul(ax.n,depth)),line=t(new m.r.LineCurve(profile.pointAtStart,end)),fc=t(t(face.faces()).get(0)),body=t(fc.createExtrusion(line,true))
  if(!body?.isValid||!body.isSolid)throw Error('No s’ha pogut tancar el tallador.')
  const history=beforeHole(m,solid,body),volume=massProperties(m,[solid],true).mass,cut=add(m,body,t(m.attr('Tallador'))),id=booleanMesh(m,manifold,[solid,cut],'difference')[0],remaining=massProperties(m,[id],true).mass
  if(!(volume-remaining>Math.max(m.settings.modelAbsoluteTolerance**3,volume*1e-9)))throw Error('El tallador no sostreu un volum mesurable al cos.');storeFeature(m,id,history);return id
}
export function executeEngine(m,cmd,ids,args,ax,opts,view,h,manifold){
  const r=m.r,k=m.subdKernel,tol=m.settings.modelAbsoluteTolerance
  return owned(t=>{
    if(cmd==='EvaluatePt'){const q=args[0],p=V.sub(q,ax.origin||[0,0,0]);return {message:'Món ('+q.join(', ')+') · Pla ('+[ax.x,ax.y,ax.n].map(n=>V.dot(n,p)).join(', ')+') · '+m.units}}
    if(cmd==='AddGuide'||cmd==='GuideAutoHide'||cmd==='RemoveGuide'){const rows=guideRows(m)
      if(cmd==='GuideAutoHide')m.documentText('tracacad.guides.auto',m.documentText('tracacad.guides.auto')==='1'?'0':'1')
      else if(cmd==='AddGuide')rows.push({a:args[0],d:unit(V.sub(args[1],args[0]))})
      else{if(!rows.length)throw Error('No hi ha cap guia.');let nearest=-1,dist=Infinity;rows.forEach(({a,d},i)=>{const n=Math.hypot(...V.cross(V.sub(args[0],a),d));if(n<dist){dist=n;nearest=i}});rows.splice(nearest,1)}
      m.documentText('tracacad.guides.v1',JSON.stringify(rows));return ids}
    if(cmd==='SetDimensionLayer'){if(args[0].toLowerCase()==='current'){m.dimensionLayerName=null;return ids}const l=m.layerList().find(l=>l.name===args[0]);if(!l)throw Error('Capa de cotes desconeguda.');m.dimensionLayerName=l.name;return ids}
    if(['Centermark','Leader','DimUserText','DimOrdinate','DimRecenterText','ScaleTextHeight','ConvertDots'].includes(cmd))return nativeAnnotation(m,cmd,ids,args,ax,t)
    if(cmd==='LinePerpTwo'){const lines=args.map(id=>m.withObject(id,g=>{if(!(g instanceof r.Curve)||!g.isLinear(tol*.01))throw Error('La perpendicular comuna requereix dos segments rectes.');return [g.pointAtStart,g.pointAtEnd]}));const result=segmentClosest(...lines.flat());const [a,b]=lines[0],[c,d]=lines[1],v=V.sub(result.q,result.p)
      if(Math.hypot(...v)<=tol||Math.abs(V.dot(unit(v),unit(V.sub(a,b))))>1e-7||Math.abs(V.dot(unit(v),unit(V.sub(c,d))))>1e-7)throw Error('La perpendicular comuna no talla els dos segments en punts diferents.');return [m.make('Line',[result.p,result.q],ax)]}
    if(cmd==='RoundHole'){const [hit,radius,depth]=args;if(!(radius>tol&&depth>tol))throw Error('Radi i profunditat han de superar la tolerància.');const near=closestTriangle(modelTree(m,hit.id),hit.p);if(near)m.withObject(hit.id,(g,a,t)=>{if(g instanceof r.Brep&&!t(t(g.faces()).get(near.triangle.face)).isPlanar(tol))throw Error('El forat local necessita una cara plana.');if(g instanceof r.Extrusion&&!t(t(t(g.toBrep(true)).faces()).get(near.triangle.face)).isPlanar(tol))throw Error('La cara de l’extrusió ha de ser plana.')})
      if(!near||near.d>tol*4)throw Error('Tria un punt de la cara del sòlid.')
      const axes=perpendicular(near.triangle.n,ax.x);const center=near.p??near.point
      const circle=t(new r.Circle(center,radius));circle.plane=nativePlane(axes,center)
      const profile=t(r.NurbsCurve.createFromCircle(circle));return [pierce(m,hit.id,profile,-depth,axes,t,manifold)]}
    if(cmd==='MakeHole'||cmd==='PlaceHole'){m.editable([...ids,args[0]]);if(ids.includes(args[0]))throw Error('El perfil i el cos han de ser objectes diferents.');let target=args[0]
      for(const id of ids)m.withObject(id,g=>{if(!(g instanceof r.Curve))throw Error('Selecciona perfils de corba tancats.');const c=t(g.duplicate());if(cmd==='PlaceHole'){c.rotate(args[3]*Math.PI/180,ax.n,args[1]);c.translate(V.sub(args[2],args[1]))}target=pierce(m,target,c,args.at(-1),ax,t,manifold)});return [target]}
    if(cmd==='InsertKink'){return m.withObject(args[0].id,(g,a)=>{if(!(g instanceof r.Curve))throw Error('Tria una corba.');const nurbs=t(g.toNurbsCurve()),u=closestCurveLocation(nurbs,args[0].p)[1],kn=t(nurbs.knots());if(u<=nurbs.domain[0]||u>=nurbs.domain[1]||!kn.insertKnot(u,nurbs.degree))throw Error('No es pot inserir la discontinuïtat en aquest punt.');m.objects.delete(args[0].id);return [add(m,nurbs,a)]})}
    if(cmd==='RailRevolve')return m.withObject(args[0],profile=>m.withObject(args[1],guide=>{
      if(!(profile instanceof r.Curve)||!(guide instanceof r.Curve)||!guide.isCircle(tol*.01))throw Error('Aquesta revolució admet una guia circular coaxial.')
      const circle=t(guide.tryGetCircle(tol*.01)),a=args[2],d=unit(V.sub(args[3],a))
      if(Math.abs(V.dot(d,circle.normal))<1-1e-8||Math.hypot(...V.cross(V.sub(circle.center,a),d))>tol)throw Error('La guia i l’eix no són coaxials.')
      const ends=[profile.pointAtStart,profile.pointAtEnd]
      if(!ends.some(pt=>V.dist(pt,circle.closestPoint(pt))<=tol))throw Error('Un extrem del perfil ha de tocar la guia circular.')
      const rev=t(r.RevSurface.create(profile,t(new r.Line(a,args[3])),0,Math.PI*2));return [add(m,rev,t(m.attr('Revolució per guia circular')))]
    }))
    m.editable(ids)
    if(cmd==='MoveUntrimmedFace'){for(const id of ids)m.withObject(id,(g,a,t)=>{surfaceOf(m,g,t)});return transformed(m,ids,t(r.Transform.translationVector(V.sub(args[1],args[0]))),t,false)}
    if(cmd==='MoveNormal'||cmd==='OrientOnSrf')return m.withObject(cmd==='MoveNormal'?args[0].id:args[1].id,g=>{
      const surface=surfaceOf(m,g,t),sample=nearestSurface(surface,cmd==='MoveNormal'?args[0].p:args[1].p),[dest,frame]=boundsFrame(r,surface,sample.u,sample.v)
      return transformed(m,ids,cmd==='MoveNormal'?t(r.Transform.translationVector(V.mul(frame.n,args[1]))):rigid(args[0],ax,dest,frame,r,t),t,cmd!=='MoveNormal')
    })
    if(cmd==='ArrayCrv'||cmd==='ArrayCrvOld'||cmd==='OrientOnCrvPerp')return m.withObject(cmd.startsWith('Array')?args[0]:args[2].id,c=>{
      if(!(c instanceof r.Curve))throw Error('Cal un recorregut de corba.')
      if(cmd==='OrientOnCrvPerp'){const s=closestCurveLocation(c,args[2].p),dst=perpendicular(c.tangentAt(s[1]),ax.x);return transformed(m,ids,rigid(args[0],axesFrom(V.sub(args[1],args[0]),ax.n),s[0].p,dst,r,t),t)}
      const count=args[1];if(!Number.isInteger(count)||count<2||count*ids.length>2000)throw Error('Calen entre 2 i 2.000 posicions en total.')
      const arc=curveLengthMap(c),start=c.pointAtStart,origin=perpendicular(c.tangentAt(c.domain[0]),ax.n),out=[]
      let previous=origin
      for(let i=1;i<count;i++){const u=arc.parameter(arc.total*i/(c.isClosed?count:count-1)),dest=c.pointAt(u),frame=perpendicular(c.tangentAt(u),previous.x);out.push(...transformed(m,ids,rigid(start,origin,dest,frame,r,t),t));previous=frame}return out
    })
    if(cmd==='ArraySrf')return m.withObject(args[0],g=>{const s=surfaceOf(m,g,t),nu=args[1],nv=args[2];if(![nu,nv].every(x=>Number.isInteger(x)&&x>0)||nu*nv*ids.length>2000||nu*nv<2)throw Error('Tria com a mínim dues posicions i un màxim de 2.000 objectes.');const [a,b]=s.domain(0),[c,d]=s.domain(1),[origin,f]=boundsFrame(r,s,a,c),out=[];for(let i=0;i<nu;i++)for(let j=0;j<nv;j++)if(i||j){const [p,g]=boundsFrame(r,s,a+(b-a)*i/Math.max(1,nu-1),c+(d-c)*j/Math.max(1,nv-1));out.push(...transformed(m,ids,rigid(origin,f,p,g,r,t),t))}return out})
    if(cmd==='Shear'){const n=unit(V.sub(args[1],args[0])),up=unit(V.cross(ax.n,n)),factor=Math.tan(args[2]*Math.PI/180),xf=t(r.Transform.identity());if(!Number.isFinite(factor)||Math.abs(factor)>1e6)throw Error('L’angle de cisallament és singular.');for(let i=0;i<3;i++){for(let j=0;j<3;j++)xf['m'+i+j]=(i===j?1:0)+factor*n[i]*up[j];xf['m'+i+'3']=-factor*n[i]*V.dot(up,args[0])}return transformed(m,ids,xf,t,false)}
    if(['OffsetCurves18','OffsetMultiple','Ribbon','RibbonOffset'].includes(cmd))return ids.map(id=>m.withObject(id,(g,a)=>{if(cmd==='RibbonOffset'&&!g.isClosed)throw Error('RibbonOffset requereix un perfil tancat.');const q=offset(m,g,args[0],ax,t);return add(m,cmd.startsWith('Ribbon')?t(r.NurbsSurface.createRuledSurface(g,q)):q,t(m.attr(cmd)))}))
    if(cmd==='MakeNonPeriodic')return ids.map(id=>m.withObject(id,(g,a)=>{if(!(g instanceof r.Curve)||!g.isPeriodic)throw Error('Selecciona una corba periòdica.');const c=t(toNewKernel(m,g,t).toNurbsCurve()),kn=t(c.knots);kn.clampEnd(k.CurveEnd.Both);if(c.isPeriodic||!c.isValid)throw Error('No es pot fixar aquesta corba periòdica.');const out=toEditorKernel(m,c,t);m.objects.delete(id);return add(m,out,a)}))
    if(cmd==='SimplifyCrv')return ids.map(id=>m.withObject(id,(g,a)=>{if(!(g instanceof r.Curve))throw Error('Selecciona corbes.');let q;if(g.isLinear(tol*.001))q=t(new r.LineCurve(g.pointAtStart,g.pointAtEnd));else if(g.isArc(tol*.001))q=t(r.ArcCurve.createFromArc(t(g.tryGetArc(tol*.001))));else if(g.isPolyline()){const poly=t(g.tryGetPolyline()),pts=[];for(let i=0;i<poly.count;i++){const pt=poly.get(i);while(pts.length>1){const a=pts.at(-2),b=pts.at(-1),d=V.sub(pt,a);if(V.dot(V.sub(b,a),V.sub(b,pt))>0||Math.hypot(...V.cross(V.sub(b,a),d))>tol*Math.hypot(...d))break;pts.pop()}pts.push(pt)}q=t(new r.PolylineCurve(pts))}else throw Error('La simplificació admet corbes lineals, arcs i polilínies.');m.objects.delete(id);return add(m,q,a)}))
    throw Error('Comandament geomètric desconegut.')
  })
}
