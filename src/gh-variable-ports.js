const bool='cb95db89-6165-43b6-9c41-5702bc5bf137'
const generic='8ec86459-bf01-4409-baee-174d0d2b13d0'
const integer='2e3ab970-8545-46bb-836c-1c11e5610bce'
const text='3ede854e-c753-40eb-84cb-b48008f14fd4'
const defs=[
 ['and','040f195d-0b4e-4fe0-901f-fedb2fd3db15','BooleanOperators.Component_AndGate','Gate And',2,1,bool,['Result'],[bool]],
 ['or','5cad70f9-5a53-4c5c-a782-54a479b4abe3','BooleanOperators.Component_OrGate','Gate Or',2,1,bool,['Result'],[bool]],
 ['combine','e7c80ff6-0299-4303-be36-3080977c14a1','ArrayComponents.Component_CombineNonNulls','Combine Data',2,1,generic,['Result','Index'],[generic,integer]],
 ['pick','03b801eb-87cd-476a-a591-257fe5d5bf0f','ArrayComponents.Component_PickNChoose',"Pick'n'Choose",3,3,generic,['Result'],[generic]],
 ['merge','3cadddef-1e2b-4c09-9390-0e8f78f7609f','MergeComponents.Component_MergeVariable','Merge',2,1,generic,['Result'],[generic]],
 ['entwine','c9785b8e-2f30-4f90-8ee3-cca710f82402','MergeComponents.Component_Entwine','Entwine',3,1,generic,['Result'],[generic]],
 ['concat','2013e425-8713-42e2-a661-b57e78840337','StringComponents.Component_Concatenate','Concatenate',2,1,text,['Result'],[text]],
 ['weave','50faccbd-9c92-4175-a5fa-d65e36013db6','ArrayComponents.Component_Weave','Weave',3,3,generic,['Weave'],[generic]],
]
export const variableSpecs=defs.map(([op,guid,type,label,count,min,typeId,outputs,outputTypes])=>({
  op,guid,type:'MathComponents.'+type,label,count,min,typeId,outputs,outputTypes,
  pattern:op==='pick'||op==='weave', tree:op==='merge'||op==='entwine',
}))
const legacyMergeDefs = [
  [2,'86866576-6cc0-485a-9cd2-6f7d493f57f7','Merge'],
  [3,'481f0339-1299-43ba-b15c-c07891a8f822','Merge 03'],
  [4,'b5be5d1f-717f-493c-b958-816957f271fd','Merge 04'],
  [5,'f4b0f7b4-5a10-46c4-8191-58d7d66ffdff','Merge 05'],
  [6,'ac9b4faf-c9d5-4f6a-a5e9-58c0c2cac116','Merge 06'],
  [8,'a70aa477-0109-4e75-ba73-78725dca0274','Merge 08'],
  [10,'22f66ff6-d281-453c-bd8c-36ed24026783','Merge 10'],
  [null,'0b6c5dac-6c93-4158-b8d1-ca3187d45f25','Merge Multiple'],
]
export const legacyMergeSpecs = legacyMergeDefs.map(([fixed,guid,label]) => ({
  op:'merge', guid, label, type:'MathComponents.MergeComponents.Component_Merge'+(fixed??'N'),
  count:fixed??2, fixed, min:fixed??2, typeId:generic, outputs:['Stream'], outputTypes:[generic],
  legacy:true, tree:true,
}))
export const legacyMergeByGuid = new Map(legacyMergeSpecs.map(spec=>[spec.guid,spec]))
const variableMerge = legacyMergeSpecs.at(-1)
const arithmeticOperands = [
  ['addition','a0d62394-a118-422d-abb3-6af115c75b25','Addition'],
  ['subtraction','9c007a04-d0d9-48e4-9da3-9ba142bc4d46','Subtraction'],
  ['multiplication','ce46b74e-00c9-43c4-805a-193b69ea4a11','Multiplication'],
].map(([op,guid,label])=>({op,guid,label,operand:true,count:2,min:1,typeId:generic,outputs:['Result'],outputTypes:[generic]}))
const setOperands = [
  ['8eed5d78-7810-4ba1-968e-8a1f1db98e39','Set Union','Union'],
  ['82f19c48-9e73-43a4-ae6c-3a8368099b08','Set Intersection','Intersection'],
].map(([guid,label,output])=>({
  op:'sets',guid,label,count:2,min:1,typeId:generic,outputs:[output],outputTypes:[generic],
}))
const culture='7fa15783-70da-485c-98c0-a099e6988c3e'
const formatOperands = [
  ['c8203c3c-6bcd-4f8c-a906-befd92ebf0cb',1],
  ['758d91a0-4aec-47f8-9671-16739a8a2c5d',2],
].map(([guid,formatBase])=>({
  op:'format',guid,label:'Format',formatBase,count:formatBase+2,min:formatBase,
  typeId:generic,outputs:['Text'],outputTypes:[text],
}))
export const expressionParameterId='bc6c097c-6cc2-479c-b5aa-af99fbb72b88'
const expressionOperands = [
  ['cc2b626f-6eff-4d08-9829-2877560693f4','Evaluate',1],
  ['9df5e896-552d-4c8c-b9ca-4fc147ffa022','Expression',0],
].map(([guid,label,expressionBase])=>({
  op:'expression',guid,label,expressionBase,count:expressionBase+2,min:expressionBase,
  typeId:'ba80fd98-91a1-4958-b6a7-a94e40e52bdb',outputs:['Result'],outputTypes:[generic],
}))
const expressionName = i => 'xyzuvwabcdefghijklmnopqrst'[i] ?? alphabetic(i-26).toLowerCase()+'1'
export const variableByGuid=new Map([...variableSpecs,variableMerge,...arithmeticOperands,...setOperands,...formatOperands,...expressionOperands].map(s=>[s.guid,s]))
export const variableByType=new Map([...variableSpecs,...legacyMergeSpecs].map(s=>[s.type,s]))
const limit=2048
function alphabetic(i) {
  if (i<26) return String.fromCharCode(65+i)
  return alphabetic(Math.floor(i/26)-1)+String.fromCharCode(65+i%26)
}
export function variablePort(spec,i,{nickname,flatten=true}={}) {
  if (spec.op==='expression') {
    if (i<spec.expressionBase) return {name:'Expression',nickname:'E',typeId:expressionParameterId,optional:false}
    const name=nickname??expressionName(i-spec.expressionBase)
    return {name,nickname:name,typeId:spec.typeId,optional:true}
  }
  if (spec.formatBase) {
    if (i===0) return {name:'Format',nickname:'F',typeId:text,optional:false}
    if (i<spec.formatBase) return {name:'Culture',nickname:'C',typeId:culture,optional:false}
    const argument=i-spec.formatBase
    return {name:'Data '+argument,nickname:String(argument),typeId:generic,optional:true}
  }
  const letter=nickname??alphabetic(i)
  if(spec.op==='sets')return {name:'Set '+alphabetic(i),nickname:letter,typeId:generic,optional:true}
  if(spec.operand)return {name:alphabetic(i),nickname:letter,typeId:generic,optional:true}
  if (spec.op==='and'||spec.op==='or')return {name:letter,nickname:letter,typeId:bool,optional:true}
  if (spec.op==='concat')return {name:'Fragment '+letter,nickname:letter,typeId:text,optional:true}
  if (spec.op==='combine')return {name:'Input '+i,nickname:String(i),typeId:generic,optional:true}
  if (spec.legacy) {
    const suffix=spec.fixed ? alphabetic(i) : String(i)
    return {name:'Stream '+suffix,nickname:suffix,typeId:generic,optional:true}
  }
  if (spec.op==='merge')return {name:'Data '+(i+1),nickname:'D'+(i+1),typeId:generic,optional:true}
  if (spec.op==='entwine') {
    const path=flatten?'{0;'+i+'}':'{'+i+';x}'
    return {name:'Branch '+path,nickname:path,typeId:generic,optional:true}
  }
  return i===0?{name:'Pattern',nickname:'P',typeId:integer,optional:false}:
    {name:'Stream '+(i-1),nickname:String(i-1),typeId:generic,optional:spec.op==='pick'}
}
export function archivePortRecords(reader,chunk,inputs,outputs) {
  const {value,values}=reader
  const collect=(ports,side)=>ports.map((port,i)=>({
    id:value(port,'InstanceGuid'),name:value(port,'Name')||'',nickname:value(port,'NickName')||'',
    typeId:values(chunk,side+'Id')[i],optional:value(port,'Optional')===true,
  }))
  return {inputs:collect(inputs,'Input'),outputs:collect(outputs,'Output')}
}
export function collectVariableArchive(spec,reader,chunk,inputs,outputs,p) {
  const {value}=reader
  const records=archivePortRecords(reader,chunk,inputs,outputs)
  p.ghVariablePorts=records
  const inputsOK=inputs.length>=spec.min && inputs.length<=limit && value(chunk,'InputCount')===inputs.length &&
    inputs.every((port,i)=>port.index===i&&records.inputs[i].typeId===variablePort(spec,i).typeId)
  const outputsOK=outputs.length===spec.outputs.length && value(chunk,'OutputCount')===outputs.length &&
    outputs.every((port,i)=>port.index===i&&records.outputs[i].typeId===spec.outputTypes[i])
  if(!inputsOK||!outputsOK)p.variablePortError='La signatura dels ports variables desats és incompatible amb el connector.'
}
export function collectLegacyMergeArchive(spec,reader,inputs,outputs,p,variableInput) {
  const {value,values}=reader
  const read=(port,typeId)=>({
    id:value(port,'InstanceGuid'),name:value(port,'Name')||'',
    nickname:value(port,'NickName')||'',typeId,optional:value(port,'Optional')===true,
  })
  const ports={
    inputs:inputs.map(port=>read(port,spec.typeId)),
    outputs:outputs.map(port=>read(port,spec.outputTypes[0])),
  }
  const valid=(source,records)=>source.every((port,i)=>port.index===i&&typeof records[i].id==='string')
  const variableIds=variableInput ? values(variableInput,'ID') : []
  const consistent=spec.fixed!==null || (value(variableInput,'Count')===inputs.length &&
    variableIds.length===inputs.length && variableIds.every(id=>id===spec.typeId))
  if (!consistent || inputs.length>limit || (spec.fixed!==null && inputs.length!==spec.fixed) || outputs.length!==1 ||
      !valid(inputs,ports.inputs) || !valid(outputs,ports.outputs)) {
    p.variablePortError='La signatura dels ports desats de Merge és incompatible amb el connector.'
  } else if(spec.fixed===null) p.ghVariablePorts=ports
}
export function variableProfile(node) {
  const guid=node?.params?.componentGuid||node?.type?.match(/^gha\.[^:]+:gh-([a-f0-9-]+)$/i)?.[1]
  return variableByGuid.get(guid?.toLowerCase())
}
export function editVariablePort(graph,node,index,action,makeId=()=>crypto.randomUUID()) {
  const spec=variableProfile(node)
  if (!spec || node.params?.variablePortError) throw Error('Aquest component no admet aquesta edició de ports.')
  const p=node.params||{},saved=p.ghVariablePorts,count=saved?.inputs.length??p.inputNames?.length??spec.count
  if(!Number.isInteger(index)||index<0||index>count||index<(spec.expressionBase??spec.formatBase??0)||spec.pattern&&index===0||spec.legacy&&index<spec.min)throw Error('Índex de port invàlid.')
  if (action!=='insert'&&action!=='remove')throw Error('Operació de port invàlida.')
  if(action==='insert'&&count>=limit || action==='remove'&&(index>=count||count<=spec.min))
    throw Error('Nombre de ports fora del rang admès.')
  const opts={flatten:p.flattenInputs!==false}
  const list=(saved?.inputs||Array.from({length:count},(_,i)=>({...variablePort(spec,i,opts),id:makeId(),name:p.inputNames?.[i]||variablePort(spec,i,opts).name}))).map(v=>({...v}))
  if(action==='insert'){
    let n=0
    const used=new Set(list.map(v=>v.nickname))
    const nameAt = spec.op==='expression' ? expressionName : alphabetic
    while(used.has(nameAt(n)))n++
    list.splice(index,0,{...variablePort(spec,index,{...opts,nickname:nameAt(spec.operand?index:n)}),id:makeId()})
  }else list.splice(index,1)
  if(!['and','or','concat','expression'].includes(spec.op))list.forEach((v,i)=>Object.assign(v,variablePort(spec,i,spec.operand?{...opts,nickname:v.nickname}:opts)))
  const shift=i=>action==='insert'?(i>=index?i+1:i):(i>index?i-1:i===index?-1:i)
  const updated={...p,ghVariablePorts:{inputs:list,outputs:saved?.outputs||spec.outputs.map((name,i)=>({id:makeId(),name,nickname:spec.op==='expression'?'R':name,typeId:spec.outputTypes[i],optional:false}))},
    inputNames:list.map(v=>v.name),optionalPorts:list.flatMap((v,i)=>v.optional?[i]:[])}
  for(const field of ['defaults','portOptions','portModes','inputLabels','ghArithmeticNumberTypes']){
    if(!p[field])continue
    const dst=Array.isArray(p[field])?[]:{}
    for(const [k,v] of Object.entries(p[field])){const j=shift(Number(k));if(j>=0)dst[j]=v}
    updated[field]=dst
  }
  const links=graph.links.flatMap(l=>l.to!==node.id?[l]:shift(l.input)<0?[]:[{...l,input:shift(l.input)}])
  node.params=updated;graph.links=links
}

export function updateEntwineLayout(node) {
  const p=node.params,spec=variableProfile(node)
  if(spec?.op!=='entwine')return
  const inputs=p.ghVariablePorts?.inputs
  if(inputs) {
    inputs.forEach((v,i)=>Object.assign(v,variablePort(spec,i,{flatten:p.flattenInputs!==false})))
    p.inputNames=inputs.map(v=>v.name)
  }
}
