import { XMLParser, XMLValidator } from 'fast-xml-parser'
import { unzipSync,zipSync } from 'three/addons/libs/fflate.module.js'

// Names and bit values from Rhino 9.1 for Mac's exported legacy.plist and OsnapModes.
const area='User.Options.'
const snapBits={near:2,center:32,vertex:64,knot:128,quad:512,mid:2048,intersection:8192,end:131072,perpendicular:524288,tan:2097152,point:134217728}
const knownSnapBits=Object.values(snapBits).reduce((a,b)=>a|b,0)
const bool=(label,key,negate=false,initial=false)=>({label,type:'bool',
  read:v=>negate?!v.settings[key]:(v.settings[key]??initial),apply:(v,n)=>{v.settings[key]=negate?!n:n}})
export const optionFields20={
  'ModelAid.GridSnapOn':bool('Ajust de graella','snap'),
  'ModelAid.OrthoOn':bool('Ortogonal','ortho'),
  'ModelAid.PlanarOn':bool('Moviment en el pla','planar'),
  'ModelAid.SuspendOSnap':bool('Suspensió dels ajustos a objectes','osnap',true),
  'ModelAid.SnapToLocked':bool('Ajust a objectes blocats','snapLocked',false,true),
  'ModelAid.OSnapMode':{label:'Modes d’ajust a objectes',type:'int',read:v=>[...v.snapModes].reduce((sum,k)=>sum|(snapBits[k]||0),0),
    apply:(v,mask)=>{v.snapModes=new Set(Object.keys(snapBits).filter(k=>(mask&snapBits[k])!==0))},test:n=>n>=0 && n<=0x7fffffff},
  'SmartTrack.UseSmartTrack':bool('Seguiment intel·ligent','tracking'),
  'View.RotateCircleIncrement':{label:'Passos de rotació per volta',type:'int',read:v=>Math.max(1,Math.round(360/(v.rotationIncrement||6))),
    apply:(v,n)=>{v.rotationIncrement=360/n},test:n=>n>0 && n<=36000},
}
function profileEntries(bytes){
  const text=new TextDecoder('utf-8',{fatal:true}).decode(bytes)
  const cleaned=text.replace(/<!DOCTYPE\s+plist\s+PUBLIC\s+"-\/\/Apple\/\/DTD PLIST 1\.0\/\/EN"\s+"https?:\/\/www\.apple\.com\/DTDs\/PropertyList-1\.0\.dtd"\s*>/i,'')
  if(/<!(?:DOCTYPE|ENTITY)\b/i.test(cleaned) || XMLValidator.validate(cleaned)!==true)throw Error('El perfil d’opcions no és un plist XML vàlid.')
  const doc=new XMLParser({preserveOrder:true,ignoreAttributes:true,processEntities:false,parseTagValue:false,trimValues:false}).parse(cleaned)
  const elements=doc.find(e=>Array.isArray(e.plist))?.plist.find(e=>Array.isArray(e.dict))?.dict
  if(!elements)throw Error('El perfil ha de contenir un diccionari d’opcions.')
  const nodes=elements.filter(e=>!Object.hasOwn(e,'#text')),entries=new Map()
  if(nodes.length%2 || nodes.length>100000)throw Error('El diccionari d’opcions és invàlid o massa gran.')
  for(let i=0;i<nodes.length;i+=2){
    const key=nodes[i].key?.[0]?.['#text'];if(typeof key!=='string'||!key)throw Error('S’ha trobat una clau de perfil invàlida.')
    if(entries.has(key))throw Error('El perfil té claus duplicades.')
    entries.set(key,nodes[i+1])
  }
  return entries
}
export function readRhinoOptions20(bytes,name='Opcions.rhsettings') {
  if(!(bytes instanceof Uint8Array) || bytes.length>64*1024*1024)throw Error('L’arxiu d’opcions supera el límit de 64 MiB.')
  let xml=bytes
  if(!/\.plist$/i.test(name)){
    let entries,seen=0
    try {entries=unzipSync(bytes,{filter:entry=>{
      if(++seen>10000)throw Error('Massa entrades al contenidor.')
      if(entry.name!=='legacy.plist')return false
      if(entry.originalSize>8*1024*1024)throw Error('El perfil de macOS supera 8 MiB.')
      return true
    }})}catch(e){throw Error('Contenidor de preferències invàlid. '+e.message)}
    xml=entries['legacy.plist']
    if(!xml)throw Error('El contenidor no inclou legacy.plist, el perfil d’opcions del Mac.')
  }
  if(xml.length>8*1024*1024)throw Error('El perfil de macOS supera 8 MiB.')
  const items=profileEntries(xml),values={}
  for(const [key,f] of Object.entries(optionFields20)){
    const n=items.get(area+key);if(!n)continue
    let value
    if(f.type==='bool')value=Object.hasOwn(n,'true')?true:Object.hasOwn(n,'false')?false:undefined
    else{const raw=n.integer?.[0]?.['#text'];if(typeof raw==='string' && /^\d+$/.test(raw)){const candidate=Number(raw);if(Number.isSafeInteger(candidate) && f.test(candidate))value=candidate}}
    if(value===undefined)throw Error('Valor invàlid per a «'+f.label+'».')
    values[key]=value
  }
  if(!Object.keys(values).length)throw Error('El perfil no conté cap preferència de modelatge compatible.')
  return {values,other:items.size-Object.keys(values).length,unknownSnapBits:(values['ModelAid.OSnapMode']??0)&~knownSnapBits}
}
export function applyRhinoOptions20(views,values,keys) {
  for(const key of keys){const field=optionFields20[key];if(!field || !Object.hasOwn(values,key))throw Error('Opció d’importació no disponible.')}
  for(const key of keys)optionFields20[key].apply(views,values[key])
}
export function exportRhinoOptions20(views){
  const now=new Date().toISOString().slice(0,10)
  // The Rhino Options import header verifies the format/build fields; identify the writer independently.
  const header={ComputerName:'Traça CAD',UserName:'Traça CAD',RhinoBuildDate:'2026-11-11',RhinoSdkVersion:'2449512725',RhinoUuid:'953a29b7-895d-4389-9374-f5106f10d17d',ExportDate:now}
  const lines=['<?xml version="1.0" encoding="UTF-8"?>','<!DOCTYPE plist PUBLIC "-//Apple//DTD PLIST 1.0//EN" "http://www.apple.com/DTDs/PropertyList-1.0.dtd">','<plist version="1.0"><dict>']
  for(const [k,value] of Object.entries(header))lines.push('<key>User.Rhino Options.'+k+'</key><string>'+value+'</string>')
  for(const [key,f] of Object.entries(optionFields20)){
    const v=f.read(views)
    lines.push('<key>'+area+key+'</key>',f.type==='bool'?(v?'<true/>':'<false/>'):'<integer>'+v+'</integer>')
  }
  lines.push('</dict></plist>')
  return zipSync({'legacy.plist':new TextEncoder().encode(lines.join('\n'))},{level:6})
}
