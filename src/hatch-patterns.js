import defaults from './data/standard-hatches.json' with {type:'json'}
import {getKernel} from './interop-3dm9.js'
import {hatchSettings,keepHatchSettings} from './hatch-settings.js'

const rowsKey='tracacad.hatch.lines.v1'
const key=name=>name.trim().normalize('NFC').toLowerCase()
export const standardHatches=Object.entries(defaults).map(([name,lines])=>({name,description:'',units:0,model:false,lines,fill:lines.length?1:0}))

function decodePAT(bytes) {
  if(typeof bytes==='string')return bytes.replace(/^\uFEFF/,'')
  if(bytes[0]===255 && bytes[1]===254)return new TextDecoder('utf-16le').decode(bytes)
  if(bytes[0]===254 && bytes[1]===255)return new TextDecoder('utf-16be').decode(bytes)
  try{return new TextDecoder('utf-8',{fatal:true}).decode(bytes)}
  catch{return new TextDecoder('windows-1252').decode(bytes)}
}
const real=/^[+-]?(?:\d+\.?\d*|\.\d+)(?:e[+-]?\d+)?$/i
export function parsePAT(bytes) {
  const patterns=[]
  let current=null,units=0,model=false
  for(const [index,line] of decodePAT(bytes).split(/\r\n|[\n\r]/).entries()){
    const text=line.trim()
    const directive=/^;\s*%\s*(VERSION|UNITS|TYPE)\s*=\s*([^;]+)/i.exec(text)
    const fail=reason=>{throw Error('Línia '+(index+1)+' del PAT. '+reason)}
    if(directive){
      const value=directive[2].trim().toUpperCase()
      switch(directive[1].toUpperCase()){
        case 'VERSION': if(!['3','3.0','2','2.0','1','1.0'].includes(value))fail('Versió de PAT desconeguda.');break
        case 'UNITS':
          if(!['MM','INCH'].includes(value))fail('Les unitats han de ser MM o INCH.')
          units=value==='MM'?2:8
          if(current && !current.lines.length)current.units=units
          break
        case 'TYPE':
          if(!['MODEL','DRAFTING'].includes(value))fail('El tipus ha de ser MODEL o DRAFTING.')
          model=value==='MODEL'
          if(current && !current.lines.length)current.model=model
      }
      continue
    }
    const record=text.split(';',1)[0].trim()
    if(!record)continue
    if(record.startsWith('*')){
      const [name,...desc]=record.slice(1).split(',')
      if(!name.trim() || patterns.length>=8192)fail('Falta el nom del patró o hi ha massa patrons.')
      current={name:name.trim(),description:desc.join(',').trim(),units,model,fill:1,lines:[]}
      patterns.push(current)
      continue
    }
    const fields=record.split(',').map(v=>v.trim())
    if(!current || fields.length<5 || fields.length>261 || fields.some(v=>!real.test(v)))fail('Definició de línia invàlida.')
    const row=fields.map(Number)
    if(row.some(v=>!Number.isFinite(v)) || current.lines.length>=8192 || row[4]===0)fail('La línia necessita una separació perpendicular vàlida.')
    row[0]=row[0]*Math.PI/180
    current.lines.push(row)
  }
  if(!patterns.length||patterns.some(p=>!p.lines.length))throw Error('El PAT conté un patró sense línies.')
  return patterns
}

export function writePAT(patterns) {
  if(!patterns.length || patterns.some(p=>p.fill!==1 || !p.lines?.length))throw Error('Selecciona patrons de línies per desar-los en PAT.')
  // PAT 3.0 declares one unit for the entire file.
  const unit=patterns.some(p=>p.units===2)?2:patterns.some(p=>p.units===8)?8:0
  const text=unit?[';%VERSION=3.0',';%UNITS='+(unit===2?'MM':'INCH')]:[]
  for(const p of patterns){
    if(p.units!==0 && p.units!==2 && p.units!==8)throw Error('Aquest patró requereix unes unitats que el PAT no admet.')
    if(unit && !p.units)throw Error('Exporta els patrons sense unitats en un fitxer separat.')
    if(/[,;\r\n]/.test(p.name) || /[;\r\n]/.test(p.description||''))throw Error('El nom o la descripció contenen separadors PAT.')
    text.push('*'+p.name+(p.description?','+p.description:''),';%TYPE='+(p.model?'MODEL':'DRAFTING'))
    const factor=unit===p.units?1:unit===2?25.4:1/25.4
    for(const [angle,...coords] of p.lines)
      text.push([angle*180/Math.PI,...coords.map(v=>v*factor)].map(v=>Number(v.toPrecision(15))).join(','))
  }
  return new TextEncoder().encode(text.join('\n')+'\n')
}

function nativeRequest(request) {
  const handler=globalThis.webkit?.messageHandlers?.geometryKernel
  if(!handler)throw Error('Cal el nucli de geometria de Traça CAD al Mac.')
  return handler.postMessage(request)
}
function packLines(lines) {
  const size=lines.reduce((sum,line)=>sum+4+line.length*8,0)
  if(size>18_000_000)throw Error('El patró supera el límit de línies.')
  const bytes=new Uint8Array(size),view=new DataView(bytes.buffer)
  let offset=0
  for(const line of lines){
    view.setUint32(offset,line.length-5,true);offset+=4
    for(const value of line){view.setFloat64(offset,value,true);offset+=8}
  }
  const chunks=[]
  for(let i=0;i<bytes.length;i+=0x4000)chunks.push(String.fromCharCode(...bytes.subarray(i,i+0x4000)))
  return btoa(chunks.join(''))
}
function readTable(kernel,bytes,fn) {
  const doc=kernel.File3dm.fromByteArray(bytes)
  if(!doc)throw Error('El document 3DM de patrons és invàlid.')
  const table=doc.hatchPatterns
  try {return fn(doc,table)}finally{doc.delete.call(table);doc.delete()}
}
function readRow(pattern,version){
  return {name:pattern.name,description:pattern.description,...hatchSettings(pattern,version),
    index:pattern.index,id:pattern.id,fill:pattern.fillType.value,archive:pattern.encode()}
}
export async function readHatchFile(bytes,name,kernel,bridge=nativeRequest){
  if(/\.pat$/i.test(name))return parsePAT(bytes)
  if(!/\.3dm$/i.test(name))throw Error('Tria un fitxer de patrons PAT o 3DM.')
  const results=readTable(kernel,bytes,(doc,table)=>Array.from({length:table.count},(_,i)=>{
    const p=table.get(i)
    try{return readRow(p,doc.archiveVersion)}finally{p.delete()}
  }))
  for(const p of results)p.lines=p.fill===1?await bridge({operation:'hatch-read-lines',geometry:p.archive}):[]
  return results
}
function settingsFor(kernel,pattern,source){
  const unit=kernel.UnitSystem.values[source.units]
  if(!unit)throw Error('La unitat del patró no és vàlida.')
  pattern.patternUnitSystem=unit
  pattern.alwaysModelDistances=source.model
  keepHatchSettings(pattern,source)
}
// All native conversions finish before the current document is edited.
export async function addHatchPatterns(model,sources,bridge=nativeRequest){
  if(!sources.length)return []
  const kernel=model.subdKernel??await getKernel()
  model.subdKernel=kernel
  const startDoc=model.doc,startRevision=model.revision,archives=[]
  for(const source of sources){
    if(!kernel.HatchPattern.isValidComponentName(source.name))throw Error('Nom de patró invàlid.')
    let p=source.archive?kernel.HatchPattern.decode(source.archive):new kernel.HatchPattern()
    try{
      p.name=source.name;p.description=source.description||''
      if(source.fill===1 && !source.archive){
        const archive=await bridge({operation:'hatch-write-lines',geometry:p.encode(),count:source.lines.length,payload:packLines(source.lines)})
        const withLines=kernel.HatchPattern.decode(archive)
        if(!withLines || withLines.hatchLineCount!==source.lines.length){withLines?.delete();throw Error('No s’han pogut codificar les línies de trama.')}
        p.delete();p=withLines
      }
      settingsFor(kernel,p,source)
      if(source.fill===1)p.setUserString(rowsKey,JSON.stringify(source.lines))
      archives.push(p.encode())
    }finally{p.delete()}
  }
  if(model.doc!==startDoc || model.revision!==startRevision)throw Error('El model ha canviat. Torna a afegir els patrons.')
  return model.change(()=>readTable(kernel,model.bytes(),(doc,table)=>{
    const taken=new Set()
    for(let i=0;i<table.count;i++){const p=table.get(i);try{taken.add(key(p.name))}finally{p.delete()}}
    const added=[]
    for(const archive of archives){
      const p=kernel.HatchPattern.decode(archive)
      try{
        const original=p.name
        for(let n=2;taken.has(key(p.name));n++)p.name=original+' ('+n+')'
        const prior=table.count
        table.add(p)
        if(table.count!==prior+1)throw Error('No s’ha pogut afegir el patró '+p.name+'.')
        const entry=table.findName(p.name)
        try{added.push({name:entry.name,id:entry.id,index:entry.index});taken.add(key(entry.name))}finally{entry.delete()}
      }finally{p.delete()}
    }
    const settings=doc.settings,options=new kernel.File3dmWriteOptions()
    try {
      settings.currentHatchPatternId=added[0].id
      options.version=8;options.saveUserData=true
      const updated=model.r.File3dm.fromByteArray(doc.toByteArray(options))
      if(!updated)throw Error('No s’ha pogut desar la taula de trames.')
      model.swap(updated)
    } finally {settings.delete();options.delete()}
    return added
  }))
}

const cache=new WeakMap()
export function documentHatches(model){
  if(!model.subdKernel)return {active:-1,patterns:new Map()}
  const prev=cache.get(model)
  if(prev?.doc===model.doc && prev.revision===model.revision)return prev
  const data=readTable(model.subdKernel,model.bytes(),(doc,table)=>{
    const settings=doc.settings,patterns=new Map()
    let active=-1
    try{
      for(let i=0;i<table.count;i++){
        const p=table.get(i)
        try{
          let lines=null
          try{lines=JSON.parse(p.getUserString(rowsKey)||'null')}catch{}
          const row=readRow(p,doc.archiveVersion),old=prev?.patterns.get(p.index)
          if(!Array.isArray(lines) || !lines.every(l=>Array.isArray(l) && l.length>=5 && l.length<=261 && l.every(Number.isFinite)))lines=null
          if(!lines && old?.archive.data===row.archive.data)lines=old.lines
          patterns.set(p.index,{...row,lines})
          if(p.id===settings.currentHatchPatternId)active=p.index
        }finally{p.delete()}
      }
    }finally{settings.delete()}
    return {patterns,active,doc:model.doc,revision:model.revision}
  })
  cache.set(model,data)
  return data
}

export async function prepareHatchLines(model,bridge=nativeRequest){
  const data=documentHatches(model)
  if(data.loading)return data.loading
  const missing=[...data.patterns.values()].filter(p=>p.fill===1 && p.lines===null)
  if(!missing.length)return false
  data.loading=(async()=>{
    for(const p of missing)p.lines=await bridge({operation:'hatch-read-lines',geometry:p.archive})
    return model.doc===data.doc && model.revision===data.revision
  })()
  try{return await data.loading}finally{delete data.loading}
}
