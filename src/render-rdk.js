// Standard content IDs exposed by Rhino.Render.ContentUuids and stored in 3DM documents.
import { XMLBuilder, XMLParser } from 'fast-xml-parser'

const physical = '5a8d7b9b-cdc9-49de-8c16-2ef64fb097ab'
const basic = 'ba51c000-ba51-c000-ba51-c0ba51c00000'
const checker = 'fd60c44e-080c-4967-92aa-410e8aa95a0f'
const bitmap = '57e0ed08-1907-4529-b01b-0c4a242455fd'
const simpleBitmap = 'cfb368a4-ffb2-404a-bba9-497203b5053a'
const slots = {color:'pbr-base-color', roughness:'pbr-roughness', metallic:'pbr-metallic', opacity:'pbr-opacity', alpha:'pbr-alpha', bump:'pbr-bump', emission:'pbr-emission'}
const rgb1 = [0,0,0,1], rgb2 = [1,1,1,1]
const bounded = (n,min,max) => Math.min(max,Math.max(min,n))

export function physicalContent(model, material, keep) {
  const id = material?.renderMaterialInstanceId
  if (!id || id === '00000000-0000-0000-0000-000000000000') return null
  const table = model.doc.renderContent()
  try {
    const content = keep(table.findId(id))
    return content?.typeId === physical ? content : null
  } finally { model.doc.delete.call(table) }
}
function number(node, key, fallback) {
  const text = node.getParameter(key)
  const value = text === '' ? NaN : Number(text)
  return Number.isFinite(value) ? value : fallback
}
export function physicalAlpha(content, material) {
  const alpha=material.alpha
  const fallback=Number.isFinite(alpha) ? alpha : 1
  return bounded(content ? number(content,'pbr-alpha',fallback) : fallback,0,1)
}
function flag(node, key, fallback) {
  const value = node.getParameter(key)
  return value === '' ? fallback : value === 'true' || value === '1'
}
function vector(node, key, fallback) {
  const raw = node.getParameter(key)
  const result = raw.split(',').map(Number).slice(0,fallback.length)
  return raw && result.length === fallback.length && result.every(Number.isFinite) ? result : fallback
}
function mapped(node) {
  const [u,v] = vector(node,'rdk-texture-repeat',[1,1,1])
  const [x,y] = vector(node,'rdk-texture-offset',[0,0,0])
  const [rx,ry,rz] = vector(node,'rdk-texture-rotation',[0,0,0])
  if (rx || ry || ![0,2,4].includes(number(node,'rdk-texture-projection-mode',0))) return null
  const cos = Math.cos(rz * Math.PI/180), sin = Math.sin(rz * Math.PI/180)
  const a = u*cos, b = -u*sin, c = v*sin, d = v*cos
  return [a,b,-a*x-b*y,c,d,-c*x-d*y].map(value=>value || 0)
}
function mapTree(node, keep, fallback, depth = 0) {
  if (depth > 12) return null
  const matrix = mapped(node)
  if (!matrix) return null
  const mode=number(node,'rdk-texture-projection-mode',0)
  const channel=number(node,'rdk-texture-mapping-channel',1)
  const projection=mode===2 ? {projection:'world'} : mode===4 ? {projection:'world-box'} : channel>1 ? {channel} : {}
  if (node.typeId === bitmap || node.typeId === simpleBitmap) {
    const filename = node.getParameter('filename') || node.fileName
    const sameFile = fallback && (!filename || filename === fallback.source || filename === fallback.path)
    const path = sameFile ? fallback.path : filename
    const source = sameFile ? fallback.source || path : path
    const clamp = number(node,'rdk-texture-wrap-type',1) === 0
    return path ? {path,source,matrix,...projection,clampU:clamp,clampV:clamp,
      alpha:flag(node,'use-alpha-channel',true) || flag(node,'alpha-transparency',false),
      filter:flag(node,'filter',true)} : null
  }
  if (node.typeId !== checker) return null
  const arms = ['one','two'].map((word,i)=>{
    const slot = 'color-'+word
    const color = vector(node,slot,i ? rgb2 : rgb1)
    const amount = bounded(number(node,'texture-amount-'+word,1),0,1)
    const child = keep(node.findChild(slot))
    if (!child || !amount || !flag(node,'texture-on-'+word,true)) return {color}
    const texture = mapTree(child,keep,null,depth+1)
    return texture ? {color,amount,texture} : null
  })
  if (arms.includes(null)) return null
  if (flag(node,'swap-colors',false)) arms.reverse()
  return {kind:'checker2d',matrix,...projection,arms,remap:flag(node,'remap-textures',true)}
}
export function applyRenderContent(content, textures, keep) {
  if (!content) return
  for (const [slot,name] of Object.entries(slots)) {
    const child = keep(content.findChild(name))
    if (!child) continue
    const amount = number(content,name+'-double-amount',number(content,name+'-amount',100)/100)
    if (!flag(content,name+'-on',true) || amount === 0) { delete textures[slot]; continue }
    const mapping = mapTree(child,keep,textures[slot])
    if (mapping) textures[slot] = {...mapping,amount,rdk:true}
    else if (child.typeId === checker && !textures[slot]) textures[slot] = {kind:'unavailable',
      reason:'Aquest damer conté una projecció o una textura filla que Cycles encara no pot representar.'}
  }
}
export function bitmapLeaves(texture, visit) {
  if (texture.path) visit(texture)
  for (const arm of texture.arms || []) if (arm.texture) bitmapLeaves(arm.texture,visit)
}

const xmlOptions = {ignoreAttributes:false,attributeNamePrefix:'',preserveOrder:true,trimValues:false,
  parseTagValue:false,processEntities:false}
const escape = s=>String(s).replaceAll('&','&amp;').replaceAll('<','&lt;').replaceAll('>','&gt;').replaceAll('"','&quot;')
const plugin = '16592d58-4a2f-401d-bf5e-3b87741c1b1b'
const engine = '99999999-9999-9999-9999-999999999999'
function contentNode(tag,type,slot,name) {
  return {[tag]:[],':@':{'type-id':type,'instance-id':crypto.randomUUID(),'type-name':type===bitmap?'rcm-basic-texture':type,
    'plug-in-id':tag==='material'?'638a0098-0511-482b-95bf-8cf47fd32c17':plugin,'render-engine-id':engine,
    'instance-name':escape(name),...(slot?{'child-slot-name':slot}:{})}}
}
function setValues(root,values) {
  for (const scope of ['parameters','parameters-v8','simulation']) {
    let section = root.find(x=>x[scope])
    if (!section) { if (scope==='simulation') continue; section={[scope]:[]}; root.push(section) }
    for (const [name,[type,value]] of Object.entries(values)) {
      const key = scope==='parameters-v8' ? 'parameter' : name
      let entry = section[scope].find(x=>x[key] && (key!=='parameter' || x[':@']?.name===name))
      if (!entry) {
        if (scope==='simulation') continue
        entry={[key]:[],':@':{type,...(key==='parameter'?{name}:{})}}
        section[scope].push(entry)
      }
      entry[key]=[{'#text':escape(value)}]
    }
  }
}
function reidentify(node) {
  node[':@']['instance-id'] = crypto.randomUUID()
  delete node[':@']['group-id']
  for (const item of node.material || node.texture || []) if (item.texture) reidentify(item)
}
function makeChecker(settings) {
  const {colors,repeat} = settings
  if (!Array.isArray(colors) || colors.length!==2 || colors.some(v=>typeof v!=='string' || !/^#[0-9a-f]{6}$/i.test(v)) ||
      !Number.isFinite(repeat) || repeat<=0 || repeat>1000) throw Error('Revisa els colors i les repeticions del damer.')
  const child=contentNode('texture',checker,slots.color,'Damer 2D')
  const rgba=color=>[1,3,5].map(k=>parseInt(color.slice(k,k+2),16)/255).concat(1).join(',')
  setValues(child.texture,{
    'color-one':['color',rgba(colors[0])],'color-two':['color',rgba(colors[1])],
    'rdk-texture-repeat':['vector3d',[repeat,repeat,1]],'rdk-texture-projection-mode':['int',0],
  })
  return child
}
export function storePhysicalContent(model, material, original, properties, imagePath, keep) {
  const {checker:check,textureAmount:amount}=properties
  if (!original && !check && (amount === undefined || !imagePath)) return
  if (amount!==undefined && !(Number.isFinite(amount) && amount>=0 && amount<=1))
    throw Error('La intensitat de la textura ha d’estar entre el 0 i el 100 %.')
  const root=original ? new XMLParser(xmlOptions).parse(original.getXML(true)).find(x=>x.material)
    : contentNode('material',physical,null,material.name)
  if (!root) throw Error('No s’ha pogut llegir el material físic.')
  reidentify(root)
  root[':@']['instance-name']=escape(material.name)
  const b=keep(material.physicallyBased()),c=b.baseColor
  const values={'pbr-base-color':['color',[c.r,c.g,c.b,1]],'pbr-metallic':['double',b.metallic],
    'pbr-roughness':['double',b.roughness],'pbr-opacity':['double',b.opacity],'pbr-opacity-ior':['double',b.opacityIOR]}
  if (check || imagePath) {
    const remaining=root.material.filter(x=>!x.texture || x[':@']?.['child-slot-name']!==slots.color)
    const node=check ? makeChecker(check) : contentNode('texture',bitmap,slots.color,imagePath)
    if (!check) setValues(node.texture,{filename:['string',imagePath],'use-alpha-channel':['bool',true]})
    root.material = [...remaining,node]
    values[slots.color+'-on']=['bool',true]
  }
  if (amount!==undefined && root.material.some(x=>x.texture && x[':@']?.['child-slot-name']===slots.color)) {
    values[slots.color+'-double-amount']=['double',amount]
    values[slots.color+'-amount']=['int',Math.round(amount*100)]
  }
  setValues(root.material,values)
  const content=keep(new model.r.RenderMaterial())
  if (!content.setXML(new XMLBuilder(xmlOptions).build([root]))) throw Error('El 3DM ha rebutjat la xarxa del material.')
  const table=model.doc.renderContent()
  try {
    table.add(content)
    const saved=keep(table.findId(content.id))
    if (!saved) throw Error('No s’ha pogut desar la xarxa del material.')
    material.renderMaterialInstanceId=content.id
  } finally { model.doc.delete.call(table) }
}

export function synchronizeMaterialColor(model, material, rgb, keep) {
  const table=model.doc.renderContent()
  try {
    const original=keep(table.findId(material.renderMaterialInstanceId))
    const pbr=keep(material.physicallyBased())
    const type=original?.typeId || (pbr?.supported ? physical : basic)
    if (type!==basic && type!==physical)
      throw Error('Aquest tipus de material necessita el seu connector per sincronitzar el color.')
    const color={r:rgb.r/255,g:rgb.g/255,b:rgb.b/255,a:1}
    material.diffuseColor={...rgb,a:255}
    if(pbr?.supported) pbr.baseColor=color
    // Legacy bitmaps already have a native material slot. Leave the legacy representation
    // in place when there is no RDK graph to copy, so Rhino keeps using that slot.
    if (!original && (pbr?.supported || Object.values(model.r.TextureType.values).some(type=>keep(material.getTexture(type))?.fileName)))
      return
    const root=original ? new XMLParser(xmlOptions).parse(original.getXML(true)).find(x=>x.material)
      : contentNode('material',type,null,material.name)
    if (!root) throw Error('El contingut del material és invàlid.')
    reidentify(root)
    root[':@']['instance-name']=escape(material.name)
    const slot=type===physical?'pbr-base-color':'diffuse'
    const values={[slot]:['color',[color.r,color.g,color.b,1]]}
    if (!original) {
      const rgba = c => ['color',[c.r/255,c.g/255,c.b/255,1]]
      Object.assign(values,{
        shine:['double',material.shine/255], transparency:['double',material.transparency],
        reflectivity:['double',material.reflectivity], ior:['double',material.indexOfRefraction],
        'fresnel-enabled':['bool',material.fresnelReflections], 'disable-lighting':['bool',material.disableLighting],
        'polish-amount':['double',1-material.reflectionGlossiness], 'clarity-amount':['double',1-material.refractionGlossiness],
        'reflectivity-color':rgba(material.reflectionColor), 'transparency-color':rgba(material.transparentColor),
        emission:rgba(material.emissionColor), ambient:rgba(material.ambientColor),
      })
    }
    setValues(root.material,values)
    const content=keep(new model.r.RenderMaterial())
    if(!content.setXML(new XMLBuilder(xmlOptions).build([root])))throw Error('El material ha rebutjat el color.')
    table.add(content)
    if(!keep(table.findId(content.id)))throw Error('No s’ha pogut desar el material de renderitzat.')
    material.renderMaterialInstanceId=content.id
  } finally {model.doc.delete.call(table)}
}
