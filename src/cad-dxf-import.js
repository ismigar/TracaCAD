import { nativePlane, owned } from './model.js'
import { V } from './math.js'

// Original DXF reader for documented group codes; never executes or follows
// links in a drawing. An unsupported entity rejects the complete operation.
export const dxfUnits = Object.freeze({
  1:'Inches',2:'Feet',3:'Miles',4:'Millimeters',5:'Centimeters',6:'Meters',7:'Kilometers',
  8:'Microinches',9:'Mils',10:'Yards',11:'Angstroms',12:'Nanometers',13:'Microns',
  14:'Decimeters',15:'Dekameters',16:'Hectometers',
})
export const modelUnitToMm = Object.freeze({
  Angstroms:1e-7,Nanometers:1e-6,Microns:.001,Millimeters:1,Centimeters:10,Decimeters:100,
  Meters:1000,Dekameters:1e4,Hectometers:1e5,Kilometers:1e6,Microinches:.0000254,
  Mils:.0254,Inches:25.4,Feet:304.8,Yards:914.4,Miles:1609344,NauticalMiles:1852000,
})
const maxBytes=20*1024*1024, maxPairs=500000, maxEntities=15000, maxVertices=80000
const decimal=/^[+-]?(?:\d+(?:\.\d*)?|\.\d+)(?:e[+-]?\d+)?$/i
const fail=message=>{throw Error('DXF · '+message)}
function real(s,fallback){
  if(s===undefined&&fallback!==undefined)return fallback
  if(!decimal.test(s??'')||!Number.isFinite(Number(s))||Math.abs(Number(s))>1e13)fail('valor numèric invàlid.')
  return Number(s)
}
function integer(s,fallback){
  if(s===undefined&&fallback!==undefined)return fallback
  if(!/^[+-]?\d+$/.test(s??'')||!Number.isSafeInteger(Number(s)))fail('valor enter invàlid.')
  return Number(s)
}
const one=(row,code)=>row.find(p=>p[0]===code)?.[1]
const xyz=(row,x)=>[real(one(row,x)),real(one(row,x+10)),real(one(row,x+20),0)]
const zero=(row,codes)=>codes.every(c=>row.filter(p=>p[0]===c).every(p=>real(p[1])===0))
const modelspace=row=>integer(one(row,67),0)===0&&(!one(row,410)||one(row,410).toLowerCase()==='model')
function ocs(row){
  const n=[real(one(row,210),0),real(one(row,220),0),real(one(row,230),1)]
  if(!Math.hypot(...n))fail('normal d’extrusió nul·la.')
  const z=V.unit(n)
  const x=V.unit(V.cross(Math.abs(z[0])<1/64&&Math.abs(z[1])<1/64?[0,1,0]:[0,0,1],z))
  return {x,y:V.cross(z,x),n:z}
}
function nameOf(row){
  const name=one(row,8)||'0'
  if(name.length>100||/[\u0000-\u001f]/.test(name))fail('nom de capa invàlid.')
  return name
}
function records(pairs){
  const result=[]
  for(const p of pairs){
    if(p[0]===0)result.push({kind:p[1].toUpperCase(),row:[]})
    else if(result.length)result.at(-1).row.push(p)
    else fail('registre sense tipus.')
  }
  return result
}
function lwVertices(row){
  const out=[]
  for(const [code,value] of row){
    if(code===10)out.push({x:real(value),y:null,b:0})
    else if(code===20||code===42){
      if(!out.length)fail('ordre de vèrtexs no vàlid.')
      const v=out.at(-1)
      if(code===20){if(v.y!==null)fail('coordenada Y repetida.');v.y=real(value)}
      else {if(v.hasBulge)fail('curvatura repetida.');v.b=real(value);v.hasBulge=true}
    }
  }
  if(out.some(v=>v.y===null)||integer(one(row,90))!==out.length)fail('recompte de vèrtexs incoherent.')
  return out
}
function parseSections(bytes){
  if(!(bytes instanceof Uint8Array)||!bytes.length||bytes.length>maxBytes)fail('fitxer buit o de més de 20 MB.')
  let text
  try{text=new TextDecoder('utf-8',{fatal:true}).decode(bytes)}catch{fail('cal un DXF de text ASCII o UTF-8.')}
  if(text.includes('\0'))fail('el DXF binari no és compatible.')
  const lines=text.replace(/\r\n?/g,'\n').split('\n')
  // Only ignore trailing line endings, never a blank DXF value in a pair.
  if(lines.length%2===1&&lines.at(-1).trim()==='')lines.pop()
  if(lines.length%2||lines.length/2>maxPairs)fail('estructura incompleta o massa gran.')
  const sections=new Map()
  let current=null,eof=false
  for(let i=0;i<lines.length;i+=2){
    const c=integer(lines[i].trim()),s=lines[i+1].trim()
    if(c<0||c>1071||eof)fail('codi de grup invàlid o dades després d’EOF.')
    if(c===999)continue // Comments are metadata.
    if(c===0&&s.toUpperCase()==='SECTION'){
      if(current||i+3>=lines.length||lines[i+2].trim()!=='2')fail('inici de secció invàlid.')
      const key=lines[i+3].trim().toUpperCase();i+=2
      if(sections.has(key))fail('secció repetida.')
      current=[];sections.set(key,current)
    }else if(c===0&&s.toUpperCase()==='ENDSEC'){
      if(!current)fail('final de secció inesperat.')
      current=null
    }else if(c===0&&s.toUpperCase()==='EOF'){
      if(current)fail('secció sense acabar.')
      eof=true
    }else{
      if(!current)fail('grup fora de secció.')
      current.push([c,s])
    }
  }
  if(!eof||current||!sections.has('ENTITIES'))fail('falta la secció de geometria o el final del fitxer.')
  return sections
}
export function readFabricationDXF(bytes){
  const sections=parseSections(bytes),header=sections.get('HEADER')??[],at=header.findIndex(([c,v])=>c===9&&v==='$INSUNITS')
  if(at>=0&&header[at+1]?.[0]!==70)fail('unitats DXF invàlides.')
  const code=at<0?0:integer(header[at+1][1])
  if(code!==0&&!dxfUnits[code])fail('no s’admeten les unitats de longitud del fitxer.')
  const rows=records(sections.get('ENTITIES')),entities=[]
  let vertices=0
  for(let i=0;i<rows.length;i++){
    const {kind,row}=rows[i]
    if(!modelspace(row))fail('entitat fora de l’espai del model.')
    if(!zero(row,[39]))fail('el gruix d’extrusió requereix una importació 3D.')
    const layer=nameOf(row)
    if(kind==='LINE'){entities.push({kind,layer,a:xyz(row,10),b:xyz(row,11)})}
    else if(kind==='POINT'){entities.push({kind,layer,center:xyz(row,10)})}
    else if(kind==='CIRCLE'||kind==='ARC'){
      const radius=real(one(row,40))
      if(radius<=0)fail('radi invàlid.')
      const start=kind==='ARC'?real(one(row,50)):0
      const end=kind==='ARC'?real(one(row,51)):360
      if(kind==='ARC'&&(((end-start)%360+360)%360)<1e-8)fail('angle d’arc invàlid.')
      entities.push({kind,layer,center:xyz(row,10),radius,start,end,axes:ocs(row)})
    }else if(kind==='LWPOLYLINE'||kind==='POLYLINE'){
      if(!zero(row,kind==='LWPOLYLINE'?[40,41,43]:[40,41]))fail('una polilínia té amplada i no es pot importar com una línia central.')
      const flags=integer(one(row,70),0), allowed=129
      if(flags<0||flags>255||flags&~allowed)fail('polilínia 3D, malla o corba ajustada no admesa.')
      const axes=ocs(row),z=real(one(row,kind==='LWPOLYLINE'?38:30),0)
      let points
      if(kind==='LWPOLYLINE')points=lwVertices(row)
      else{
        points=[]
        while(rows[i+1]?.kind==='VERTEX'){
          const v=rows[++i].row
          if(integer(one(v,70),0)||!zero(v,[40,41]))fail('vèrtex ajustat, 3D o amb amplada.')
          points.push({x:real(one(v,10)),y:real(one(v,20)),b:real(one(v,42),0)})
        }
        if(rows[++i]?.kind!=='SEQEND')fail('polilínia antiga sense SEQEND.')
      }
      vertices+=points.length
      if(points.length<2||vertices>maxVertices||points.some(p=>Math.abs(p.b)>1e4))fail('polilínia fora dels límits.')
      const closed=Boolean(flags&1)
      if(!closed&&points.at(-1).b)fail('curvatura al darrer vèrtex d’una polilínia oberta.')
      entities.push({kind:'POLYLINE',layer,points,axes,z,closed})
    }else fail('tipus no admès: '+kind.replace(/[^A-Z0-9_]/g,'').slice(0,30)+'. No s’ha importat res.')
    if(entities.length>maxEntities)fail('massa entitats.')
  }
  if(!entities.length)fail('el fitxer no conté entitats compatibles.')
  if(new Set(entities.map(e=>e.layer.toLowerCase())).size>128)fail('massa capes.')
  return {units:dxfUnits[code]??null,entities}
}
export function unitFactor(model,source){
  const mm=modelUnitToMm[source]
  const target=Object.keys(modelUnitToMm).find(k=>model.r.UnitSystem[k]?.value===model.settings.modelUnitSystem.value)
  if(!mm||!target)throw Error('Indica unitats físiques al fitxer i al document de destinació.')
  return mm/modelUnitToMm[target]
}
export function addImportedLayer(m,label,color='#567980'){
  let name=label,n=2
  const present=new Set(m.layerList().map(l=>l.name.toLowerCase()))
  while(present.has(name.toLowerCase()))name=label+' ('+n+++')'
  return m.addLayer(name,color)
}

export function insertFabricationDXF(m, parsed, sourceUnits=parsed.units){
  const scale=unitFactor(m,sourceUnits),r=m.r
  const scalePoint=p=>p.map(c=>{const value=c*scale;if(!Number.isFinite(value)||Math.abs(value)>1e13)fail('coordenades fora del rang després de convertir unitats.');return value})
  const world=(axes,[x,y,z])=>scalePoint(V.add(V.mul(axes.x,x),V.add(V.mul(axes.y,y),V.mul(axes.n,z))))
  const secondArc=(a,b,c,keep)=>{
    const arc=keep(r.Arc.createFromPoints(a,b,c))
    if(!arc?.isValid)fail('arc circular degenerat.')
    return arc
  }
  return m.change(()=>{
    const layers=new Map(),output=[]
    for(const entry of parsed.entities)output.push(owned(keep=>{
      const key=entry.layer.toLowerCase()
      if(!layers.has(key))layers.set(key,addImportedLayer(m,'DXF · '+entry.layer))
      const a=keep(new r.ObjectAttributes())
      a.layerIndex=layers.get(key)
      a.name='DXF '+entry.kind
      let id
      if(entry.kind==='LINE'){
        const [p,q]=[entry.a,entry.b].map(scalePoint)
        if(V.dist(p,q)<1e-10)fail('línia de longitud nul·la.')
        id=m.objects.addLine(p,q,a)
      }else if(entry.kind==='POINT'){
        id=m.objects.addPoint(scalePoint(entry.center),a)
      }else if(entry.kind==='CIRCLE'){
        const p=world(entry.axes,entry.center),c=keep(new r.Circle(p,entry.radius*scale))
        c.plane=nativePlane(entry.axes,p)
        if(!c.isValid)fail('cercle invàlid.')
        id=m.objects.addCircle(c,a)
      }else if(entry.kind==='ARC'){
        const at=ang=>{
          const theta=ang*Math.PI/180,[x,y,z]=entry.center
          return world(entry.axes,[x+entry.radius*Math.cos(theta),y+entry.radius*Math.sin(theta),z])
        }
        const sweep=((entry.end-entry.start)%360+360)%360
        id=m.objects.addArc(secondArc(at(entry.start),at(entry.start+sweep/2),at(entry.start+sweep),keep),a)
      }else if(entry.kind==='POLYLINE'){
        const {points,z,axes,closed}=entry
        const ordered=closed?[...points,points[0]]:points
        const p=ordered.map(({x,y})=>world(axes,[x,y,z]))
        if(p.some((v,i)=>i&&V.dist(v,p[i-1])<1e-10))fail('polilínia amb vèrtexs consecutius iguals.')
        if(!points.some(v=>v.b))id=m.objects.addPolyline(p,a)
        else{
          const poly=keep(new r.PolyCurve())
          for(let i=0;i+1<p.length;i++){
            const v=ordered[i],w=ordered[i+1]
            let segment
            if(v.b){
              const mid=world(axes,[(v.x+w.x+(w.y-v.y)*v.b)/2,(v.y+w.y-(w.x-v.x)*v.b)/2,z])
              segment=keep(r.ArcCurve.createFromArc(secondArc(p[i],mid,p[i+1],keep)))
            }else segment=keep(new r.LineCurve(p[i],p[i+1]))
            if(!segment?.isValid||!poly.appendSegment(segment))fail('segments de policorba incompatibles.')
          }
          if(!poly.isValid||Boolean(poly.isClosed)!==closed)fail('policorba invàlida.')
          id=m.objects.addCurve(poly,a)
        }
      }else fail('tipus intern no admès.')
      return m.checkId(id)
    }))
    return output
  },false,'ModelImport')
}
