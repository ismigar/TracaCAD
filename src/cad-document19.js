import {V} from './math.js'
import {owned} from './model.js'
import {arithmetic} from './graph-math.js'
import {zipSync} from 'three/addons/libs/fflate.module.js'
import {form18} from './cad-interface18.js'
import {group,H,N,O,P,S,put,unit} from './cad-geometry19.js'
import {executeViewport} from './cad-viewport.js'
import {backgrounds18} from './cad-images18.js'
import {readEarth,setEarth,assignLinetype,linetypes,extractLinetype,nativeImportTables,nativePlaneNames,readModifier,setModifier,inspect3dm,embeddedAssets,textureZip,packTextureAssets} from './cad-archive19.js'


const family=group('Document, anotació i eines de treball'),panel=label=>family(label),selected=label=>family(label,[],1)
export const document19={
 EarthAnchorPoint:family('Situa el model geogràficament',[P('Punt del model'),P('Punt cap al nord'),N('Latitud'),N('Longitud'),N('Elevació en metres')]),
 Calc:panel('Calculadora algebraica'),CalcRPN:panel('Calculadora de notació polonesa inversa'),
 Arrowhead:family('Activa o desactiva una punta de fletxa a l’extrem triat',[H('Extrem de corba')]),
 ExtractLineTypeSegments:selected('Extreu els trams visibles del patró de la corba'),
 SetLineType:selected('Assigna un tipus de línia 3DM als objectes'),
 LinetypeDisplay:panel('Visualització dels patrons de línia'),DocumentLinetypes:panel('Defineix un patró de línia al document'),
 LinetypeDisplayOn:panel('Activa els patrons de línia al visor'),
 ImportAnnotationStyles:panel('Importa estils de cota d’un document 3DM'),ImportNamedCPlanes:panel('Importa plans de construcció del 3DM'),
 ImportGuides:panel('Importa guies de construcció d’un document 3DM'),
 NamedCPlanePanel:panel('Tria un pla de construcció del document'),NamedPlaneSelect:panel('Recupera un pla de construcció amb nom'),
 Audit3dmFile:panel('Audita la llegibilitat i la validesa de cada geometria d’un 3DM local'),
 Macros:panel('Executa una seqüència de macros de document'),MacroEditor:panel('Edita, desa i executa una macro de document'),
 ReadCommandFile:panel('Llegeix i executa instruccions CAD d’un fitxer de text'),
 Repeat:panel('Repeteix les instruccions de modelatge un nombre de vegades'),
 ExportRUIFile:panel('Exporta les barres i les macros RUI del paquet seleccionat'),
 PackTextures:panel('Incrusta imatges de material a l’arxiu 3DM'),UnpackTextures:panel('Extreu les textures incrustades a un ZIP'),
 TexturePanel:panel('Consulta les textures de material incrustades i obre la imatge'),ExportBitmaps:panel('Extreu els mapes de bits de fons de les vistes'),
 CurvePipingProperties:selected('Defineix el modificador de canonada de corba del 3DM'),ThicknessProperties:selected('Defineix el modificador de gruix del 3DM'),
 DisplacementProperties:selected('Defineix el modificador de desplaçament per textura del 3DM'),ShutliningProperties:selected('Defineix una ranura de superfície guiada per corba al 3DM'),
 RaytracedActive:panel('Renderització progressiva a la vista activa'),RaytracedAll:panel('Renderització progressiva a totes les vistes'),
 GrasshopperHelp:panel('Obre la documentació de Grasshopper'),FileExplorer:panel('Mostra el fitxer de treball al Finder'),
 RevCloud:family('Dibuixa un núvol de revisió d’arcs sobre el pla actiu',[{type:'polyline',label:'Contorn del núvol · Retorn per continuar',minimum:3},N('Longitud màxima dels arcs')]),
 RevCloudFromCurve:family('Genera un núvol de revisió sobre una polilínia tancada',[O('Polilínia tancada'),N('Longitud màxima dels arcs')]),
 Markup:family('Dibuixa un traç de marcatge sobre el pla actiu',[{type:'polyline',label:'Traç de marcatge · Retorn per acabar',minimum:2}]),
 MarkupPanel:panel('Gestiona i alterna la visibilitat dels marcatges del document'),
 CullControlPolygon:panel('Alterna l’ocultació posterior del polígon de control'),
}
export const renderDocumentCommands=['RenderPreview','RenderInWindow','BatchRenderNamedViews','RenderPreviewInWindow','RenderPreviewWindow','RenderWindow']
for(const n of renderDocumentCommands)document19[n]=panel('Renderització del document amb Cycles')
export const docVariants={
 'setdisplaymode viewport=active mode=raytraced':'RaytracedActive','setdisplaymode viewport=all mode=raytraced':'RaytracedAll',
 'openurl https://www.rhino3d.com/docs/grasshopper':'GrasshopperHelp','namedcplane visible visible toggle enter enter':'NamedCPlanePanel',
 'namedcplane select pause enter':'NamedPlaneSelect','namedcplane import browse':'ImportNamedCPlanes','documentpropertiespage linetypes':'DocumentLinetypes',
 'linetypedisplay displaylinetypes enter':'LinetypeDisplayOn','textures showpanel toggle enter':'TexturePanel',
 'propertiespage pause curvepiping':'CurvePipingProperties','propertiespage pause displacement':'DisplacementProperties','propertiespage pause shutlining':'ShutliningProperties','propertiespage pause thickness':'ThicknessProperties','revcloud curve':'RevCloudFromCurve',
 'markup panel':'MarkupPanel',
}
export const docQueries=Object.keys(document19).filter(k=>!['EarthAnchorPoint','Arrowhead','RevCloud','RevCloudFromCurve','Markup','ExtractLineTypeSegments'].includes(k))
const fields={curvePiping:[['on','Actiu','checkbox',true],['radius','Radi','number',1],['segments','Costats','number',16],['faceted','Facetat','checkbox',false]],thickening:[['on','Actiu','checkbox',true],['distance','Gruix','number',1],['bothSides','A tots dos costats','checkbox',false],['solid','Tanca el contorn','checkbox',true],['offsetOnly','Només el desplaçament','checkbox',false]],displacement:[['on','Actiu','checkbox',true],['textureId','GUID de la textura','text',''],['blackPoint','Alçada del negre','number',0],['whitePoint','Alçada del blanc','number',1],['mappingChannel','Canal de projecció','number',1]],shutLining:[['on','Actiu','checkbox',true],['curveId','Identificador de la corba guia','text',''],['radius','Radi de ranura','number',.5],['faceted','Facetada','checkbox',false],['autoUpdate','Actualització automàtica','checkbox',true]]}
function fileInput(ui,accept,multiple,callback){
 const input=document.createElement('input');input.type='file';input.accept=accept;input.multiple=multiple
 input.onchange=async()=>{try{const files=[...input.files];if(files.some(f=>f.size>64*1024*1024)||files.reduce((s,f)=>s+f.size,0)>96*1024*1024)throw Error('La càrrega supera el límit de fitxers locals.');if(files.length)await callback(await Promise.all(files.map(async f=>[f.name,new Uint8Array(await f.arrayBuffer())])))}catch(e){ui.notice(e.message,true)}}
 input.click();return {}
}
export function rpnResult(text){
 const stack=[],unary={sqrt:Math.sqrt,sin:Math.sin,cos:Math.cos,tan:Math.tan,abs:Math.abs,neg:x=>-x,ln:Math.log},binary={'+':(a,b)=>a+b,'-':(a,b)=>a-b,'*':(a,b)=>a*b,'/':(a,b)=>a/b,'^':(a,b)=>a**b,min:Math.min,max:Math.max}
 const terms=text.trim().split(/\s+/);if(terms.length>512)throw Error('Massa termes a la calculadora.')
 for(const raw of terms){const token=raw.toLowerCase();let v
  if(token==='pi')v=Math.PI;else if(token==='e')v=Math.E;else if(/^[+-]?(?:\d+(?:\.\d*)?|\.\d+)(?:e[+-]?\d+)?$/.test(token))v=Number(token)
  else if(Object.hasOwn(unary,token)&&stack.length)v=unary[token](stack.pop())
  else if(Object.hasOwn(binary,token)&&stack.length>=2){const b=stack.pop();v=binary[token](stack.pop(),b)}
  else throw Error('Operand o operador RPN invàlid: '+raw)
  if(!Number.isFinite(v))throw Error('El càlcul no té resultat finit.');stack.push(v)
 }
 if(stack.length!==1)throw Error('La pila ha de quedar amb un únic resultat.');return stack[0]
}
export function importGuidesFrom3dm(m,bytes){
 return owned(t=>{
  const source=t(m.r.File3dm.fromByteArray(bytes))
  if(!source)throw Error('El fitxer no és 3DM.')
  const strings=source.strings()
  let raw=''
  try{raw=strings.getvalue('tracacad.guides.v1')||''}finally{source.delete.call(strings)}
  const incoming=raw?JSON.parse(raw):[]
  if(!Array.isArray(incoming)||!incoming.length)throw Error('El fitxer 3DM no conté guies de construcció.')
  const existing=JSON.parse(m.documentText('tracacad.guides.v1')||'[]')
  const sameLine=(p,q)=>{
   const dot=Math.abs(p.d[0]*q.d[0]+p.d[1]*q.d[1]+p.d[2]*q.d[2])
   if(dot<1-1e-6)return false
   const diff=[p.a[0]-q.a[0],p.a[1]-q.a[1],p.a[2]-q.a[2]]
   const cx=diff[1]*q.d[2]-diff[2]*q.d[1],cy=diff[2]*q.d[0]-diff[0]*q.d[2],cz=diff[0]*q.d[1]-diff[1]*q.d[0]
   return Math.hypot(cx,cy,cz)<=Math.max(m.settings.modelAbsoluteTolerance,1e-6)
  }
  let added=0
  for(const g of incoming){
   if(!g||!Array.isArray(g.a)||g.a.length!==3||!Array.isArray(g.d)||g.d.length!==3)continue
   const d=unit(g.d),row={a:g.a.map(Number),d}
   if(row.a.some(n=>!Number.isFinite(n))||row.d.some(n=>!Number.isFinite(n)))continue
   if(existing.some(e=>sameLine(e,row)))continue
   existing.push(row);added++
  }
  if(!added)throw Error('El fitxer no conté cap guia nova per importar.')
  m.documentText('tracacad.guides.v1',JSON.stringify(existing))
  return {count:added,message:added+' guies incorporades al document.'}
 })
}
function revCloud(m,pts,max,axis,t){
 let p=pts.slice();if(p.length>1&&V.dist(p[0],p.at(-1))<=m.settings.modelAbsoluteTolerance)p.pop()
 if(p.length<3||!(max>0))throw Error('Calen tres vèrtexs i una longitud d’arc positiva.')
 const n=axis.n,area=p.reduce((sum,a,i)=>sum+V.dot(n,V.cross(a,p[(i+1)%p.length])),0)
 if(Math.abs(area)<1e-10||p.some(q=>Math.abs(V.dot(n,V.sub(q,p[0])))>m.settings.modelAbsoluteTolerance))throw Error('El contorn ha de ser pla al pla actiu i tenir àrea.')
 const pieces=t(new m.r.PolyCurve());let total=0
 for(let i=0;i<p.length;i++){const a=p[i],b=p[(i+1)%p.length],v=V.sub(b,a),len=Math.hypot(...v),steps=Math.ceil(len/max);if(!steps||total+steps>4096)throw Error('Regula la longitud del núvol de revisió.');total+=steps
  const out=V.mul(V.cross(unit(v),n),Math.sign(area)*len/steps*.25)
  for(let j=0;j<steps;j++){const q=V.add(a,V.mul(v,j/steps)),z=V.add(a,V.mul(v,(j+1)/steps)),mid=V.add(V.mul(V.add(q,z),.5),out),arc=t(m.r.Arc.createFromPoints(q,mid,z));if(!arc?.isValid||!pieces.appendArc(arc))throw Error('No es pot unir un arc del núvol.')}
 }
 return [put(m,pieces,t,'Núvol de revisió')]
}
export function executeDocument19(m,cmd,ids,args,ax,opts,view,h){
 const ui=h.rui18?.()??{},change=f=>{const out=m.change(f);ui.changed?.(ids);return out},form=(title,fields,commit)=>form18(ui,title,fields,commit)
 if(cmd==='RaytracedActive'||cmd==='RaytracedAll'){ui.action(cmd==='RaytracedActive'?'Raytraced':'RaytracedAll');return {}}
 if(renderDocumentCommands.includes(cmd)){if(typeof ui.renderUI?.command!=='function')throw Error('El motor de renderització no està disponible.');ui.renderUI.command(cmd);return {}}
 if(cmd==='GrasshopperHelp'||cmd==='FileExplorer'){const help=cmd==='GrasshopperHelp';if(!ui.post?.(help?'ruiHelp':'ruiFinder',help?{topic:'grasshopper'}:{}))throw Error('Cal la integració nativa de macOS.');return {}}
 if(cmd==='EarthAnchorPoint')return setEarth(m,args[2],args[3],args[4],args[0],args[1])
 if(cmd==='Arrowhead'){const {id,p}=args[0];m.editable([id]);return m.withObject(id,(g,a)=>{if(!(g instanceof m.r.Curve)||g.isClosed)throw Error('Tria una corba oberta.');const end=V.dist(g.pointAtStart,p)<=V.dist(g.pointAtEnd,p)?8:16;const old=a.objectDecoration.value,newValue=((old^end)&24)/8;a.objectDecoration=[m.r.ObjectDecoration.None,m.r.ObjectDecoration.StartArrowhead,m.r.ObjectDecoration.EndArrowhead,m.r.ObjectDecoration.BothArrowhead][newValue];return [id]})}
 if(cmd.startsWith('RevCloud'))return owned(t=>{if(cmd==='RevCloud')return revCloud(m,args[0],args[1],ax,t);return m.withObject(args[0],g=>{if(!(g instanceof m.r.Curve)||!g.isClosed||!g.isPolyline())throw Error('Cal una polilínia plana tancada.');const a=t(g.tryGetPolyline());return revCloud(m,Array.from({length:a.count},(_,i)=>a.get(i)),args[1],ax,t)})})
 if(cmd==='Markup')return owned(t=>{
  const pts=args[0]
  if(!Array.isArray(pts)||pts.length<2)throw Error('Calen almenys dos punts per al traç de marcatge.')
  let layer=m.layerList().find(l=>l.name==='Markup')
  if(!layer){m.addLayer('Markup','#e03131');layer=m.layerList().find(l=>l.name==='Markup')}
  const curve=t(new m.r.PolylineCurve(pts))
  if(!curve.isValid)throw Error('El traç de marcatge no és vàlid.')
  const a=t(m.attr('Marcatge'))
  if(layer)a.layerIndex=layer.index
  a.setUserString('tracacad.markup.v1','1')
  return [m.checkId(m.objects.add(curve,a))]
 })
 if(cmd==='MarkupPanel'){
  const layer=m.layerList().find(l=>l.name==='Markup')
  const count=m.entries().filter(e=>m.withObject(e.id,(_,a)=>a.getUserString('tracacad.markup.v1')==='1')).length
  if(layer){change(()=>m.editLayer(layer.index,{visible:!layer.visible}));ui.notice?.('Marcatges ('+count+') '+(layer.visible?'ocults.':'visibles.'))}
  else ui.notice?.('No hi ha cap marcatge al document.')
  return {}
 }
 if(cmd==='CullControlPolygon'){
  const next=m.documentText('tracacad.cull-control-polygon')==='1'?'0':'1'
  change(()=>m.documentText('tracacad.cull-control-polygon',next))
  ui.notice?.('Ocultació posterior del polígon de control '+(next==='1'?'activada.':'desactivada.'))
  return {}
 }
 if(cmd==='Calc'||cmd==='CalcRPN')return form(cmd==='Calc'?'Calculadora':'Calculadora RPN',[['Expressió','text',cmd==='Calc'?'2*(3+4)':'3 4 + 2 *']],s=>{ui.notice('Resultat '+(cmd==='Calc'?arithmetic(s):rpnResult(s)));return false})
 if(cmd==='ExtractLineTypeSegments')return extractLinetype(m,ids)
 if(cmd==='SetLineType')return form('Assigna tipus de línia',[['Tipus del document','text','Dashed',linetypes(m)]],name=>change(()=>assignLinetype(m,ids,name)))
 if(cmd==='DocumentLinetypes')return form('Tipus de línia del document',[['Nom','text',''],['Trams de tinta positius i espais negatius','text','5,-2']],(name,s)=>change(()=>{const a=s.split(',').map(Number);if(!name.trim()||!a.length||a.length>128||a.some(x=>!Number.isFinite(x)||!x)||a.every(n=>n<0)||linetypes(m).includes(name.trim()))throw Error('El nom ha de ser nou i el patró ha de contenir tinta.');return owned(t=>{const st=t(new m.r.Linetype());st.name=name.trim();a.forEach(n=>st.appendSegment(Math.abs(n),n>0));const lt=m.doc.linetypes();try{lt.add(st)}finally{m.doc.delete.call(lt)}})}))
 if(cmd==='LinetypeDisplay'||cmd==='LinetypeDisplayOn'){
  const enable=(on,scale)=>change(()=>{if(!Number.isFinite(scale)||scale<=0)throw Error('L’escala ha de ser positiva.');m.documentText('tracacad.linetype-display',on?'1':'0');m.documentText('tracacad.linetype-scale',String(scale))})
  const scale=Number(m.documentText('tracacad.linetype-scale'))||1;if(cmd==='LinetypeDisplayOn'){enable(true,scale);return {}}
  return form('Visualització dels tipus de línia',[['Mostra patrons','checkbox',m.documentText('tracacad.linetype-display')!=='0'],['Escala','number',scale]],enable)
 }
 if(cmd==='ImportNamedCPlanes'||cmd==='ImportAnnotationStyles')return fileInput(ui,'.3dm',false,([[n,b]])=>{const o=change(()=>nativeImportTables(m,b,cmd==='ImportNamedCPlanes'?'allNamedConstructionPlanes':'allDimStyles'));ui.notice(o.message)})
 if(cmd==='ImportGuides')return fileInput(ui,'.3dm',false,([[n,b]])=>{const o=change(()=>importGuidesFrom3dm(m,b));ui.notice(o.message)})
 if(cmd==='NamedCPlanePanel'||cmd==='NamedPlaneSelect'){const names=nativePlaneNames(m);if(!names.length)throw Error('No hi ha plans desats al document.');return form('Plans de construcció desats',[['Pla','text',names[0],names]],name=>executeViewport(ui.views,'NamedCPlaneRestore',[name]))}
 if(cmd==='Audit3dmFile')return fileInput(ui,'.3dm',false,([[n,b]])=>{const v=inspect3dm(m.r,b);ui.dialog('Auditoria de '+n,'Objectes llegits: '+v.count+' · Geometries invàlides: '+v.invalid.length+(v.invalid.length?' · '+v.invalid.join(', '):''))})
 if(cmd==='TexturePanel'){const assets=embeddedAssets(m,true);if(!assets.size)throw Error('El document no té textures de material incrustades.');const names=[...assets.keys()];return form('Textures de material del 3DM',[['Imatge incrustada','text',names[0],names]],name=>{if(!/\.(png|jpe?g)$/i.test(name))throw Error('La previsualització admet PNG i JPEG.');const url=URL.createObjectURL(new Blob([assets.get(name)],{type:/\.png$/i.test(name)?'image/png':'image/jpeg'})),img=document.createElement('img');img.onload=img.onerror=()=>URL.revokeObjectURL(url);img.alt=name;img.style.maxWidth='100%';img.src=url;ui.dialog(name,img)})}
 if(cmd==='PackTextures')return fileInput(ui,'image/*,.bmp,.tiff,.exr,.hdr',true,files=>{const n=change(()=>packTextureAssets(m,files));ui.notice(n+' textures incrustades.')})
 if(cmd==='UnpackTextures'){ui.studio.saveFile(textureZip(m),'Textures.zip','zip');return {}}
 if(cmd==='ExportBitmaps'){const images=backgrounds18(m),files={};for(const [name,v] of Object.entries(images)){const data=v.fileName&&m.documentText('tracacad.raster.'+v.fileName);if(typeof data!=='string'||!/^data:image\/(png|jpeg);base64,/.test(data))continue;const safe=name.replace(/[^\p{L}\p{N}_.-]/gu,'_');files[safe+(data.startsWith('data:image/png')?'.png':'.jpg')]=Uint8Array.from(atob(data.split(',')[1]),c=>c.charCodeAt(0))}if(!Object.keys(files).length)throw Error('Les vistes del document no tenen mapes de bits de fons locals.');ui.studio.saveFile(zipSync(files,{level:0}),'Mapes_de_fons.zip','zip');return {}}
 const types={CurvePipingProperties:'curvePiping',DisplacementProperties:'displacement',ShutliningProperties:'shutLining',ThicknessProperties:'thickening'}
 if(types[cmd]){const type=types[cmd],old=readModifier(m,ids[0],type),list=fields[type];return form(document19[cmd][0],list.map(([k,l,mode,def])=>[l,mode,old[k]??def]),(...values)=>change(()=>setModifier(m,ids,type,Object.fromEntries(list.map(([k],i)=>[k,values[i]])))))}
 if(['ReadCommandFile','Repeat','Macros','MacroEditor','ExportRUIFile'].includes(cmd)){import('./cad-macro-file19.js').then(api=>api.executeMacroTool19(m,cmd,view,ax,ui,change,form,fileInput)).catch(e=>ui.notice(e.message,true));return {}}
 throw Error('Ordre de document desconeguda.')
}
