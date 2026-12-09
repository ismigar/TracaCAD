import glyphs from './gdt-glyphs.json' with {type:'json'}
import {V} from './math.js'

export const gdtKey='tracacad.gdt.v1'
export const gdtFont='Y14.5-2018'
export const gdtCharacteristics=[
  ['straightness','Rectitud','¶'],['flatness','Planitud','¸'],['roundness','Circularitat','´'],
  ['cylindricity','Cilindricitat','³'],['lineProfile','Perfil de línia','¹'],['surfaceProfile','Perfil de superfície','º'],
  ['angularity','Angularitat','²'],['perpendicularity','Perpendicularitat','¼'],['parallelism','Paral·lelisme','·'],
  ['position','Posició','¿'],['concentricity','Concentricitat','µ'],['symmetry','Simetria','»'],
  ['runout','Batement circular','½'],['totalRunout','Batement total','¾'],
]
export const gdtModifiers=[
  ['','—',''],['mmc','Màxim de material','Ì'],['lmc','Mínim de material','Ë'],
  ['tangent','Pla tangent','Ò'],['projected','Zona projectada','Î'],['free','Estat lliure','Å'],['dynamic','Perfil dinàmic','ð'],
]
export const gdtZones=[['','—',''],['diameter','Diàmetre','Ø'],['sphere','Diàmetre esfèric','Û']]
const symbols=rows=>new Map(rows.map(([id,,glyph])=>[id,glyph]))
const kinds=symbols([['','Sense símbol',''],...gdtCharacteristics]), modifiers=symbols(gdtModifiers), zones=symbols(gdtZones)
const datumModifiers=new Set(['','mmc','lmc'])
const decimal=/^\d{1,8}(?:\.\d{1,8})?$/
const normalizeNumber=value=>String(value??'').trim().replace(',','.')
const datumIdentifier=/^[A-Z]{1,3}$/
export const defaultGdtRow=()=>({kind:'position',value:'0.1',zone:'diameter',modifier:'',
  datums:Array.from({length:3},()=>({name:'',modifier:''}))})

function validateTolerance(entry) {
  const value=normalizeNumber(entry.value)
  if(!zones.has(entry.zone)||!modifiers.has(entry.modifier)||!decimal.test(value))
    throw Error('Indica un valor de tolerància vàlid.')
  return {value,zone:entry.zone,modifier:entry.modifier}
}

export function validateGdtRows(rows) {
  if(!Array.isArray(rows)||!rows.length||rows.length>3)throw Error('Indica entre una i tres files de tolerància.')
  return rows.map(row=>{
    if(!kinds.has(row.kind))throw Error('Indica una característica vàlida.')
    const tolerance=validateTolerance(row)
    const secondary=row.secondary && validateTolerance(row.secondary)
    const datums=[]
    for(const entry of row.datums??[]) {
      const name=String(entry.name??'').trim().toUpperCase()
      const modifier=entry.modifier??''
      if(!datumModifiers.has(modifier)||(!name&&modifier)||name&&!/^[A-Z]{1,3}(?:-[A-Z]{1,3})?$/.test(name))
        throw Error('Les referències han de ser lletres o referències combinades, com A-B.')
      if(name)datums.push({name,modifier})
    }
    if(datums.length>3)throw Error('Indica com a màxim tres referències per fila.')
    return {kind:row.kind,...tolerance,...(secondary?{secondary}:{}),datums}
  })
}
export function validateGdtDetails(details={}) {
  const projection=normalizeNumber(details.projection)
  const identifier=String(details.identifier??'').trim().toUpperCase()
  if(projection&&!decimal.test(projection))throw Error('Indica una alçada de projecció vàlida.')
  if(identifier&&!datumIdentifier.test(identifier))throw Error('L’identificador admet entre una i tres lletres.')
  return {projection,identifier}
}
export function gdtCells(row) {
  const symbol=kinds.get(row.kind)
  const tolerance=entry=>zones.get(entry.zone)+entry.value+modifiers.get(entry.modifier)
  return [...(symbol?[symbol]:[]),tolerance(row),...(row.secondary?[tolerance(row.secondary)]:[]),
    ...row.datums.map(entry=>entry.name+modifiers.get(entry.modifier))]
}

// Native text uses the archived font's framing glyphs; the view and print paths
// use its glyph outlines and close each cell geometrically.
export function encodeGdtRows(rows,details={},rhinoFormat=false) {
  const {projection,identifier}=validateGdtDetails(details)
  const encode=cell=>[...cell].map(glyph=>{
    if(/^[0-9.]$/.test(glyph))return glyph+(glyph==='.'?'\\':'`')
    return glyph+(glyphs[glyph]?.[0]>700?'~':'_')
  }).join('')
  const lines=validateGdtRows(rows).map(row=>{
    const cells=gdtCells(row).map(encode)
    if(rhinoFormat||!row.kind||row.secondary)return '{'+cells.join('|')+'}'
    return cells.map(cell=>'æ'+cell+'è').join('')
  })
  for(const entry of [projection,identifier])if(entry)lines.push('{í'+encode(entry)+'í}')
  return lines.join('\n')
}

export function parseGdtText(text) {
  return parseGdtAnnotation(text)?.rows??null
}

export function parseGdtAnnotation(text) {
  try {
    const find=(lookup,glyph)=>[...lookup].find(([id,char])=>char===glyph)?.[0]
    const strip=cell=>cell.replace(/[`_~\\ç ]/g,'')
    const tolerance=cell=>{
      const match=/^([ØÛ]?)(\d+(?:[.,]\d+)?)([ÌËÒÎÅð]?)$/.exec(cell)
      return match && {zone:find(zones,match[1]),value:match[2],modifier:find(modifiers,match[3])}
    }
    const rows=[],details={}
    let rhinoFormat=false
    for(const line of String(text).trim().split(/\r?\n/)){
      const extra=/^\{í([^í]+)í\}$/.exec(line)
      if(extra){
        const value=strip(extra[1])
        if(decimal.test(value)&&!details.projection&&!details.identifier)details.projection=value
        else if(datumIdentifier.test(value)&&!details.identifier)details.identifier=value
        else throw Error()
        continue
      }
      if(details.projection||details.identifier)throw Error()
      const native=/^\{([^{}]+)\}$/.exec(line)
      const cells=native?native[1].split('|').map(strip):[...line.matchAll(/æ([^è]+)è/g)].map(([,cell])=>strip(cell))
      if(!native&&!/^(?:æ[^è]+è)+$/.test(line))throw Error()
      rhinoFormat||=Boolean(native)
      const kind=find(kinds,cells[0])||''
      if(kind)cells.shift()
      const primary=tolerance(cells.shift())
      if(!primary)throw Error()
      const secondary=tolerance(cells[0])
      if(secondary)cells.shift()
      rows.push({kind,...primary,...(secondary?{secondary}:{}),
        datums:cells.map(cell=>{
          const match=/^([A-Z-]+)([ÌË]?)$/.exec(cell)
          if(!match)throw Error()
          return {name:match[1],modifier:find(modifiers,match[2])}
        })})
    }
    return {rows:validateGdtRows(rows),details:validateGdtDetails(details),rhinoFormat}
  } catch {return null}
}

function moveGlyph(d,x,y) {
  return d.replace(/([MLQC])(-?\d+) (-?\d+)( [^MLQCZ]+)?/g,(_match,command,a,b,extra='')=>{
    const points=[Number(a),Number(b),...extra.trim().split(' ').filter(Boolean).map(Number)]
    return command+points.map((value,i)=>value+(i%2 ? y : x)).join(' ')
  })
}

export function gdtDrawing(rows,details={}) {
  const paths=[]
  let width=0
  const lines=rows.map(gdtCells)
  for(const text of [details.projection,details.identifier])if(text)lines.push([text])
  lines.forEach((cells,index)=>{
    const y=index*1100
    let x=0
    for(const [cellIndex,cell] of cells.entries()){
      const start=x
      x+=140
      for(const char of cell){
        const glyph=glyphs[char]
        if(!glyph)continue
        paths.push(moveGlyph(glyph[1],x,y))
        x+=glyph[0]
      }
      x+=140
      paths.push(`M${start} ${y-780}H${x}V${y-737}H${start}ZM${start} ${y+231}H${x}V${y+274}H${start}Z`)
      paths.push(`M${x-43} ${y-737}H${x}V${y+231}H${x-43}Z`)
      if(cellIndex===0)paths.push(`M0 ${y-737}H43V${y+231}H0Z`)
    }
    width=Math.max(width,x)
  })
  return {d:paths.join(''),width,top:-780,bottom:(lines.length-1)*1100+274}
}

export function displayGdt(rows,plane,height,details={}) {
  const drawing=gdtDrawing(rows,details)
  const {origin:p,xAxis:x,yAxis:y}=plane
  const transform=([a,b])=>V.add(p,V.add(V.mul(x,a*height/1000),V.mul(y,-b*height/1000)))
  const border=[[0,drawing.top],[drawing.width,drawing.top],[drawing.width,drawing.bottom],[0,drawing.bottom]]
  return {paths:[],points:[],meshes:[],pickFrame:border.map(transform),
    labels:[{p,x,y,height,text:[...rows.map(row=>gdtCells(row).join(' | ')),details.projection,details.identifier].filter(Boolean).join('\n'),gdt:drawing}],partial:false}
}
