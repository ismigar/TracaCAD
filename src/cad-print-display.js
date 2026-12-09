import { hex } from './math.js'

const sessions=new WeakMap()
const defaults=()=>({on:false,color:'print',scale:1})
function settings(model){
  let state=sessions.get(model)
  if(!state){
    state={global:{model:defaults(),layout:defaults()}}
    sessions.set(model,state)
  }
  if(state.doc!==model.doc){
    state.doc=model.doc
    state.current={model:{...state.global.model},layout:{...state.global.layout}}
  }
  return state
}
export function printDisplayMode(model,viewport='model'){
  return model?settings(model).current[viewport]:defaults()
}
const options={
  state:['on','off','toggle'],color:['print','display'],scope:['document','global'],
  viewport:['model','layout'],detailborder:['alwaysvisible','useprintwidth'],layoutlinetypes:['on','off'],
}
export function printDisplayOption(token){
  const [option,value,extra]=token.toLowerCase().replaceAll('_','').split('=')
  if(extra!==undefined)throw Error('Opció de vista d’impressió invàlida.')
  if(option==='scale'||option==='thickness'){
    const scale=Number(value)
    if(scale>0&&Number.isFinite(scale))return ['scale',scale]
  }else if(options[option]?.includes(value))return [option,value]
  throw Error('Tria State, Color, Scale, Scope, Viewport, DetailBorder o LayoutLinetypes.')
}
export function applyPrintDisplay(model,steps){
  const data=settings(model)
  let viewport='model',scope='document'
  const updateGlobal=new Set()
  for(const [key,value] of steps.length?steps:[['state','toggle']]){
    if(key==='viewport'){viewport=value;continue}
    if(key==='scope'){scope=value;continue}
    const mode=data.current[['detailborder','layoutlinetypes'].includes(key)?'layout':viewport]
    if(key==='state'){
      mode.on=value==='toggle'?!mode.on:value==='on'
      if(scope==='global'&&value==='on')updateGlobal.add(viewport)
    }else mode[key]=value
  }
  for(const name of updateGlobal)if(data.current[name].on)data.global[name]={...data.current[name]}
}
export function objectPlotStyle(model,info){
  return model.withObject(info.id,(_,attr,t)=>{
    const layer=t(model.layers.findIndex(attr.layerIndex))
    const {ObjectPlotColorSource:color,ObjectPlotWeightSource:weight}=model.r
    const ink=attr.plotColorSource.value
    const width=attr.plotWeightSource.value===weight.PlotWeightFromObject.value?attr.plotWeight:layer?.plotWeight
    const plot=ink===color.PlotColorFromDisplay.value?info.color:
      ink===color.PlotColorFromObject.value?hex(attr.plotColor):layer?hex(layer.plotColor):info.color
    return {color:plot,width:Number.isFinite(width)?width:0}
  })
}
