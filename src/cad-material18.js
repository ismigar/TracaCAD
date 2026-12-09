import {owned,nativePlane} from './model.js'
import {documentHatches} from './hatch-patterns.js'
import {form18} from './cad-interface18.js'
import {toNewKernel,toEditorKernel} from './cad-kernel-bridge.js'
import {V} from './math.js'
import {synchronizeMaterialColor} from './render-rdk.js'
const txt=label=>({type:'text',label}),obj=label=>({type:'object',label}),p=label=>({type:'point',label}),n=label=>({type:'number',measure:'factor',label})
const cfg=(label,args=[],need=1)=>[label,'Materials i dibuix',args,need]
export const material18={
  RefreshAllTextures:cfg('Torna a llegir les textures de les vistes',[],0),
  RenderMergeIdenticalMaterials:cfg('Fusiona materials de renderitzat amb els mateixos paràmetres',[{type:'confirm',optional:true,label:'SameNameOnly=Yes/No · Retorn per fusionar'}],0),
  SynchronizeRenderColors:cfg('Aplica els colors de visualització als materials · AllLayers per a totes les capes'),
  SynchronizeAllLayerColors:cfg('Aplica els colors de totes les capes als seus materials',[],0),
  ObjectDiffuseColor:cfg('Canvia el color difús de l’objecte'),ObjectSpecularColor:cfg('Canvia el color especular de l’objecte'),
  ObjectMaterialFromLayer:cfg('Pren el material de la capa'),ObjectMatchMaterial:cfg('Copia el material de l’objecte de referència',[obj('Objecte de referència')]),
  DocumentAnnotationStyles:cfg('Estils d’anotació del document',[],0),SetCurrentAnnotationStyle:cfg('Activa un estil d’anotació',[txt('Nom de l’estil')],0),
  DupAnnotationStyle:cfg('Duplica un estil d’anotació',[txt('Estil existent'),txt('Nom de la còpia')],0),
  SelDimOverride:cfg('Selecciona anotacions amb propietats d’estil substituïdes',[],0),
  SelFontUse:cfg('Selecciona anotacions per nom de lletra',[txt('Nom de la família tipogràfica')],0),
  Hatch:cfg('Trama del patró actual en una cara plana o un contorn tancat'),HatchBase:cfg('Canvia el punt base de les trames',[p('Punt base')]),
  HatchSetScale:cfg('Canvia el factor de repetició',[n('Factor de repetició')]),
  MatchMapping:cfg('Copia els canals de projecció de la referència',[obj('Objecte de referència'),{...txt('Canal de textura · Retorn per a 1 o AllChannels'),optional:true}]),
  ExtractCustomMappingObject:cfg('Extreu la geometria de projecció a la capa actual',[{...n('Canal de textura · Retorn per al canal 1'),optional:true}]),
  ApplyCustomMapping:cfg('Aplica una superfície o malla de projecció',[obj('Superfície o malla de projecció'),{...n('Canal de textura · Retorn per al canal 1'),optional:true}]),
  ApplyOCSMapping:cfg('Orienta la textura respecte de l’objecte',[p('Origen de la projecció'),p('Punt de l’eix X'),p('Punt cap a l’eix Y')]),
  ApplySurfaceMapping:cfg('Aplica la projecció de superfície als objectes',[{...n('Canal de textura · Retorn per al canal 1'),optional:true}]),
  RemoveMappingChannel:cfg('Elimina el canal de projecció dels objectes',[{...n('Canal de textura · Retorn per al canal 1'),optional:true}]),
  ApplyPlanarMapping:cfg('Coordenades UV de malla per projecció plana',[p('Primer cantó'),p('Cantó oposat')]),
  ApplyBoxMapping:cfg('Coordenades UV per projecció de caixa',[p('Primer cantó'),p('Cantó diagonal 3D')]),
  ApplySphericalMapping:cfg('Coordenades UV per projecció esfèrica',[p('Centre'),n('Radi')]),
  ApplyCylindricalMapping:cfg('Coordenades UV per projecció cilíndrica',[p('Centre de la base'),n('Radi'),n('Alçada')]),
}
export const materialVariants={
  'synchronizerendercolors alllayers':'SynchronizeAllLayerColors',
  'properties pause material object "rhinoceros" color colorpicker enterend':'ObjectDiffuseColor',
  'properties pause material object "rhinoceros" glosscolor colorpicker enterend':'ObjectSpecularColor',
  'properties material layer enter':'ObjectMaterialFromLayer',
  'properties pause material match pause color=yes glossfinish=yes transparency=yes texturemap=yes transparencymap=yes bumpmap=yes environmentmap=yes enter enter enter enter':'ObjectMatchMaterial',
  'documentpropertiespage annotationstyles':'DocumentAnnotationStyles',hatchscale:'HatchSetScale',
}
const textureSlots={texturemap:'Bitmap',bumpmap:'Bump',environmentmap:'Environment',transparencymap:'Transparency'}
for(const [raw,slot] of Object.entries(textureSlots))for(const on of [false,true]){
  const cmd='Material'+slot+(on?'On':'Off')
  material18[cmd]=cfg((on?'Activa':'Desactiva')+' la textura '+slot)
  materialVariants['properties pause material object rhinoceros '+raw+' onoff '+(on?'on':'off')+' enterend']=cmd
}
export const materialQueries=new Set(['RefreshAllTextures','ObjectDiffuseColor','ObjectSpecularColor','DocumentAnnotationStyles','SelDimOverride','SelFontUse'])
function table(m,key,t){const tab=m.doc[key]();t({delete:()=>m.doc.delete.call(tab)});return tab}
function effective(m,a){return a.materialSource.value===m.r.ObjectMaterialSource.MaterialFromObject.value?a.materialIndex:owned(t=>t(m.layers.findIndex(a.layerIndex)).renderMaterialIndex)}
function updateMaterials(m,ids,mutate){
  m.editable(ids)
  return owned(t=>{const materials=table(m,'materials',t),cache=new Map()
    for(const id of ids)m.withObject(id,(g,a)=>{
      const old=effective(m,a);if(!cache.has(old)){const existing=old>=0?t(materials.findIndex(old)):null
        const mat=existing?t(m.r.CommonObject.decode(existing.encode())):t(new m.r.Material());mat.id=crypto.randomUUID()
        mutate(mat,t);const index=materials.add(mat);if(index<0)throw Error('No es pot actualitzar el material.');cache.set(old,index)}
      a.materialIndex=cache.get(old);a.materialSource=m.r.ObjectMaterialSource.MaterialFromObject
    });return ids
  })
}
const rgb=c=>[c.r,c.g,c.b].map(n=>Math.max(0,Math.min(255,n|0)).toString(16).padStart(2,'0')).join('')
function selectStyle(m,name,t){const tab=table(m,'dimstyles',t);for(let i=0;i<tab.count;i++){const s=t(tab.get(i));if(s.name===name)return s}throw Error('Estil d’anotació desconegut.')}
function syncDisplayColors(m,ids,allLayers) {
  if(!allLayers)m.editable(ids)
  const objectSource=m.r.ObjectMaterialSource.MaterialFromObject,colors=m.r.ObjectColorSource
  return owned(t=>{
    const materials=table(m,'materials',t), uses=new Map(), byLayer=new Set()
    const count=index=>{if(index>=0)uses.set(index,(uses.get(index)||0)+1)}
    const layers=m.layerList()
    for(const layer of layers)count(layer.material)
    for(const item of m.entries())m.withObject(item.id,(_,a)=>{
      if(a.materialSource.value===objectSource.value)count(a.materialIndex)
    })
    function assign(index,name,color) {
      const previous=index>=0?t(materials.findIndex(index)):null
      const shared=previous && uses.get(index)>1
      const material=shared?t(m.r.CommonObject.decode(previous.encode())):previous||t(new m.r.Material())
      if(!previous)material.name=name
      if(shared)material.id=crypto.randomUUID()
      synchronizeMaterialColor(m,material,color,t)
      if(previous&&!shared)return index
      const result=materials.add(material)
      if(result<0)throw Error('No s’ha pogut assignar el color al material.')
      return result
    }
    if(allLayers)for(const layer of layers)byLayer.add(layer.index)
    else for(const id of ids)m.withObject(id,(_,a)=>{
      if(a.colorSource.value===colors.ColorFromMaterial.value)return
      const ownMaterial=a.materialSource.value===objectSource.value && a.materialIndex>=0
      if(ownMaterial||a.colorSource.value===colors.ColorFromObject.value) {
        const color=a.colorSource.value===colors.ColorFromObject.value?a.objectColor:t(m.layers.findIndex(a.layerIndex)).color
        a.materialIndex=assign(ownMaterial?a.materialIndex:-1,a.name||'Material',color)
        a.materialSource=objectSource
      } else byLayer.add(a.layerIndex)
    })
    for(const index of byLayer){
      const layer=t(m.layers.findIndex(index))
      layer.renderMaterialIndex=assign(layer.renderMaterialIndex,layer.name,layer.color)
    }
    return ids
  })
}
export function executeMaterial(m,cmd,ids,args,ax,opts,view,h){
  const ui=h.rui18?.()??{},r=m.r,k=m.subdKernel
  if (cmd==='RefreshAllTextures') {
    if (!ui.renderUI?.refreshTextures) throw Error('Les vistes de renderització no estan disponibles.')
    const count=ui.renderUI.refreshTextures()
    return {message:count ? 'S’estan tornant a llegir les textures de les vistes.' : 'Cap vista renderitzada activa.'}
  }
  if(cmd==='SynchronizeRenderColors'||cmd==='SynchronizeAllLayerColors')
    return syncDisplayColors(m,ids,cmd==='SynchronizeAllLayerColors')
  if(cmd==='ObjectMaterialFromLayer'){m.editable(ids);for(const id of ids)m.withObject(id,(g,a)=>{a.materialSource=r.ObjectMaterialSource.MaterialFromLayer});return ids}
  if(cmd==='ObjectMatchMaterial'){const i=m.withObject(args[0],(g,a)=>effective(m,a));m.editable(ids);for(const id of ids)m.withObject(id,(g,a)=>{a.materialIndex=i;a.materialSource=r.ObjectMaterialSource.MaterialFromObject});return ids}
  const tex=/^Material(Bitmap|Bump|Environment|Transparency)(On|Off)$/.exec(cmd)
  if(tex)return updateMaterials(m,ids,(mat,t)=>{const [slot,on]=tex.slice(1),texture=t(mat['get'+slot+'Texture']())
    if(!texture){if(on==='On')throw Error('El material no té cap fitxer assignat a la textura '+slot+'.');return}
    texture.enabled=on==='On';mat['set'+slot+'Texture'](texture);if(t(mat['get'+slot+'Texture']()).enabled!==(on==='On'))throw Error('No s’ha conservat el canvi a la textura.')
  })
  if(cmd==='ObjectDiffuseColor'||cmd==='ObjectSpecularColor'){const prop=cmd==='ObjectDiffuseColor'?'diffuseColor':'specularColor'
    const current=m.withObject(ids[0],(g,a,t)=>{const idx=effective(m,a),mat=idx<0?t(new r.Material()):t(table(m,'materials',t).findIndex(idx));return '#'+rgb(mat[prop])})
    return form18(ui,'Color del material',[['Color','color',current]],color=>{const n=parseInt(color.slice(1),16),value={r:n>>16,g:(n>>8)&255,b:n&255,a:255};m.change(()=>updateMaterials(m,ids,(mat,t)=>{mat[prop]=value;const pbr=t(mat.physicallyBased());if(prop==='diffuseColor'&&pbr.supported)pbr.baseColor={r:value.r/255,g:value.g/255,b:value.b/255,a:1}}));ui.changed(ids)})}
  if(cmd==='SetCurrentAnnotationStyle'||cmd==='DupAnnotationStyle'||cmd==='DocumentAnnotationStyles')return owned(t=>{
    const styles=table(m,'dimstyles',t)
    if(cmd==='DocumentAnnotationStyles'){if(!styles.count){m.change(()=>{const s=t(new r.DimensionStyle());s.name='Traça';styles.add(s)})}
      const all=Array.from({length:styles.count},(_,i)=>t(styles.get(i)).name),first=all[0],s=selectStyle(m,first,t)
      return form18(ui,'Estils d’anotació',[['Estil','',first,all],['Alçada del text','number',s.textHeight],['Longitud de fletxa','number',s.arrowLength]],(name,height,arrow)=>{if(!(height>0&&arrow>0))throw Error('Calen alçades positives.');m.change(()=>owned(t=>{const chosen=selectStyle(m,name,t);chosen.textHeight=height;chosen.arrowLength=arrow}));ui.changed()})}
    const source=selectStyle(m,args[0],t)
    if(cmd==='SetCurrentAnnotationStyle'){m.documentText('tracacad.dimstyle.current',source.id);return ids}
    const name=args[1];if(!name.trim()||Array.from({length:styles.count},(_,i)=>t(styles.get(i)).name).includes(name))throw Error('Tria un nom d’estil únic.')
    const clone=t(r.CommonObject.decode(source.encode()));clone.name=name;clone.id=crypto.randomUUID();styles.add(clone);return ids
  })
  if(cmd==='SelDimOverride'||cmd==='SelFontUse')return {ids:[...new Set([...ids,...m.entries().filter(e=>e.visible&&!e.locked&&m.withObject(e.id,(g,a,t)=>{
    if(!(g instanceof r.AnnotationBase))return false;if(cmd==='SelDimOverride')return g.hasPropertyOverrides
    const style=t(table(m,'dimstyles',t).findId(g.dimensionStyleId))||t(new r.DimensionStyle()),font=t(g.getFont(style));return [font?.familyName,font?.faceName,font?.familyNameEnglish].some(s=>typeof s==='string'&&s.toLowerCase()===args[0].toLowerCase())
  })).map(e=>e.id)])]}
  m.editable(ids)
  if(cmd==='Hatch'||cmd==='HatchBase'||cmd==='HatchSetScale')return owned(t=>ids.map(id=>m.withObject(id,(g,a)=>{
    if(cmd!=='Hatch'){if(!(g instanceof r.Hatch))throw Error('Selecciona trames.');if(cmd==='HatchBase')g.basePoint=args[0];else{if(!(args[0]>0))throw Error('L’escala de la trama ha de ser positiva.');g.patternScale=args[0]}return id}
    if(!k)throw Error('Cal el nucli de trames.')
    let b
    if(g instanceof r.Curve&&g.isClosed)b=t(r.Brep.createTrimmedPlane(nativePlane(ax,g.pointAtStart),g))
    else if(g instanceof r.Brep&&t(g.faces()).count===1&&t(t(g.faces()).get(0)).isPlanar(m.settings.modelAbsoluteTolerance))b=g
    if(!b?.isValid)throw Error('Selecciona contorns tancats del pla actiu o una cara plana.')
    const patterns=documentHatches(m),pattern=patterns.patterns.get(patterns.active)
    const b9=toNewKernel(m,b,t),hatch=t(k.Hatch.createFromBrep(b9,0,patterns.active,0,1,new k.Point3d(...(ax.origin||[0,0,0]))))
    if(!hatch?.isValid)throw Error('No s’ha pogut construir la trama.')
    const e=toEditorKernel(m,hatch,t)
    // The single-object transfer document has its own pattern table indices.
    e.patternIndex=patterns.active
    return m.checkId(m.objects.add(e,t(m.attr(pattern?.name || 'Trama sòlida'))))
  })))
  if(cmd.startsWith('Apply'))return owned(t=>ids.map(id=>m.withObject(id,(mesh,attr)=>{
    if(!(mesh instanceof r.Mesh))throw Error('La projecció UV local admet malles de polígon.');if(!k)throw Error('Cal el nucli de projecció UV.')
    const g=toNewKernel(m,mesh,t),center=args[0],origin=new k.Point3d(...center),plane=new k.Plane(origin,new k.Vector3d(...ax.x),new k.Vector3d(...ax.y)),xform=k.Transform.identity;let mapping
    if(cmd==='ApplyPlanarMapping'||cmd==='ApplyBoxMapping'){const delta=V.sub(args[1],center),spans=[ax.x,ax.y,ax.n].map(n=>V.dot(n,delta));if(!spans[0]||!spans[1]||cmd==='ApplyBoxMapping'&&!spans[2])throw Error('Els costats del mapa han de tenir longitud.');const [x,y,z]=spans.map((v,i)=>new k.Interval(Math.min(0,v),Math.max(0,v)||(!v&&i===2?1:0)));mapping=t(cmd==='ApplyBoxMapping'?k.TextureMapping.createBoxMapping(plane,x,y,z,true):k.TextureMapping.createPlaneMapping(plane,x,y,z))}
    else if(cmd==='ApplySphericalMapping'){if(!(args[1]>0))throw Error('El radi ha de ser positiu.');mapping=t(k.TextureMapping.createSphereMapping(new k.Sphere(origin,args[1])))}
    else{if(!(args[1]>0&&args[2]>0))throw Error('Calen un radi i una alçada positius.');mapping=t(k.TextureMapping.createCylinderMapping(new k.Cylinder(new k.Circle(plane,args[1]),args[2]),true))}
    if(!mapping)throw Error('No s’ha pogut crear la projecció UV.');g.setTextureCoordinates(mapping,xform,false)
    const uv=t(g.textureCoordinates),vv=t(g.vertices);if(!uv.count||uv.count!==vv.count)throw Error('La projecció UV no cobreix tots els vèrtexs.')
    const converted=toEditorKernel(m,g,t);m.objects.delete(id);return m.checkId(m.objects.addMesh(converted,attr))
  })))
  throw Error('Comandament de material desconegut.')
}
