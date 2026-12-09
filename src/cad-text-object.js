import {nativePlane,owned} from './model.js'
import {planes,V} from './math.js'
import {executeObjectCommand} from './object-commands.js'
import {archiveBase64} from './gh-files.js'

export const textObjectCommands={
  TextObject:['Objecte de text','Sòlids',[],0],
  PlaceTextObject:['Situa la geometria del text','Sòlids',[{type:'point',label:'Punt d’inserció'}],0],
}
const defaults={text:'',font:'Arial',height:2.5,depth:10,angle:0,output:'curves',align:'left',vertical:'top',group:'none',
  bold:false,italic:false,lineScale:1,spacing:0,kerning:false,smallCaps:false,smallCapsScale:80,center:false,engraving:false}
const drafts=new WeakMap()

export function textObjectRuns(text) {
  const lines=text.split(/\r\n|[\n\r\u0085\u2028\u2029]/).map(line=>{
    const runs=[]
    let previous=0
    for(const match of line.matchAll(/\[\[(?:\/)?([^/\[\]]+)\/([^/\[\]]+)\]\]/g)){
      const top=match[1].trim(),bottom=match[2].trim()
      if(!top||!bottom)continue
      if(match.index>previous)runs.push({text:line.slice(previous,match.index)})
      runs.push({top,bottom})
      previous=match.index+match[0].length
    }
    if(previous<line.length)runs.push({text:line.slice(previous)})
    return runs
  })
  if(!lines.some(line=>line.some(run=>run.top)))return {lines,userText:text}
  const userText=lines.map(runs=>runs.reduce((value,run)=>
    run.text!==undefined?value+run.text:value+(value&&!/\s$/.test(value)?' ':'')+run.top+'/'+run.bottom,'')
  ).join('\n')
  return {lines,userText}
}

function contour(r,commands,keep,open=false) {
  if(commands.length<2)return null
  const curve=keep(new r.PolyCurve()),start=[...commands[0].slice(1),0],polygon=[start]
  let from=start
  for(const [degree,...coords] of commands.slice(1)){
    const points=[from]
    for(let i=0;i<coords.length;i+=2)points.push([coords[i],coords[i+1],0])
    const to=points.at(-1)
    if(points.every(point=>V.dist(point,from)<1e-10))continue
    const segment=keep(r.NurbsCurve.create(false,degree,points))
    if(!segment||!curve.appendCurve(segment))throw Error('No s’ha pogut traçar el contorn de la lletra.')
    const domain=segment.domain
    for(let i=1;i<=(degree===1?1:16);i++)polygon.push(degree===1?to:segment.pointAt(domain[0]+(domain[1]-domain[0])*i/16))
    from=to
  }
  if(open)return curve.segmentCount?{curve}:null
  if(V.dist(start,from)>1e-10&&!curve.appendCurve(keep(new r.LineCurve(from,start))))
    throw Error('No s’ha pogut tancar el contorn.')
  const area=polygon.reduce((sum,[x,y],i)=>{
    const [a,b]=polygon[(i+1)%polygon.length]
    return sum+x*b-y*a
  },0)/2
  return curve.isClosed&&Math.abs(area)>1e-12?{curve,polygon,area}:null
}

function contains(poly,[x,y]) {
  let inside=false
  for(let i=0,j=poly.length-1;i<poly.length;j=i++){
    const [ax,ay]=poly[i],[bx,by]=poly[j]
    if((ay>y)!==(by>y)&&x<(bx-ax)*(y-ay)/(by-ay)+ax)inside=!inside
  }
  return inside
}

function glyphBodies(r,paths,options,keep) {
  const open=options.output==='curves'&&options.engraving
  const loops=paths.map(path=>contour(r,path,keep,open)).filter(Boolean)
  if(options.output==='curves')return loops.map(item=>item.curve)
  loops.sort((a,b)=>Math.abs(a.area)-Math.abs(b.area))
  for(let i=loops.length-1;i>=0;i--){
    const item=loops[i]
    item.container=loops.slice(i+1).find(loop=>contains(loop.polygon,item.polygon[0]))
    item.depth=item.container?item.container.depth+1:0
    if((item.area>0)!==(item.depth%2===0))item.curve.reverse()
  }
  return loops.filter(item=>item.depth%2===0).map(outer=>{
    const height=options.output==='solids'?options.depth:options.height
    const extrusion=keep(new r.Extrusion())
    if(!extrusion.setPathAndUp([0,0,0],[0,0,height],[0,1,0])||!extrusion.setOuterProfile(outer.curve,true))
      throw Error('No s’ha pogut crear el perfil de la lletra.')
    for(const hole of loops.filter(loop=>loop.container===outer))
      if(!extrusion.addInnerProfile(hole.curve))throw Error('No s’ha pogut conservar un forat de la lletra.')
    const brep=keep(extrusion.toBrep(true))
    if(!brep?.isValid||!brep.isSolid)throw Error('La lletra no delimita un sòlid vàlid.')
    if(options.output==='solids')return brep
    const faces=brep.faces()
    keep({delete:()=>brep.delete.call(faces)})
    for(let i=0;i<faces.count;i++){
      const face=keep(faces.get(i)),bounds=keep(face.getBoundingBox(true))
      if(Math.abs(bounds.min[2])<1e-8&&Math.abs(bounds.max[2])<1e-8)
        return keep(face.duplicateFace(false))
    }
    throw Error('No s’ha pogut extreure la cara plana de la lletra.')
  })
}

export function makeTextObject(model,outlines,options,origin,axes) {
  const r=model.r,angle=options.angle*Math.PI/180
  const rotate=(a,b)=>V.add(V.mul(axes.x,a),V.mul(axes.y,b))
  const frame={x:rotate(Math.cos(angle),Math.sin(angle)),y:rotate(-Math.sin(angle),Math.cos(angle)),n:axes.n}
  return owned(keep=>{
    const glyphs=outlines.map(glyph=>glyphBodies(r,glyph,options,keep))
    const shapes=glyphs.flat()
    if(!shapes.length)throw Error('La font no conté cap contorn per a aquest text.')
    let localOrigin=[0,0,0]
    if(options.center){
      const bounds=shapes.map(shape=>keep(shape.getBoundingBox()))
      localOrigin=[0,1].map(axis=>(Math.min(...bounds.map(box=>box.min[axis]))+Math.max(...bounds.map(box=>box.max[axis])))/2)
      localOrigin.push(0)
    }
    const transform=keep(r.Transform.planeToPlane(nativePlane(planes.Top,localOrigin),nativePlane(frame,origin)))
    const ids=[]
    for(const glyph of glyphs){
      const members=glyph.map(geometry=>{
        if(!geometry?.isValid||!geometry.transform(transform))throw Error('La geometria del text no és vàlida.')
        const attrs=keep(model.attr('Objecte de text'))
        for(const [key,value] of Object.entries({String:options.userText??options.text,Font:options.font,Height:options.height,
          Bold:options.bold?'Yes':'No',Italic:options.italic?'Yes':'No'}))
          attrs.setUserString('TextObject_'+key,String(value))
        return model.checkId(model.objects.add(geometry,attrs))
      })
      if(members.length>1&&['character','both'].includes(options.group))executeObjectCommand(model,'Group',members)
      ids.push(...members)
    }
    if(ids.length>1&&['string','both'].includes(options.group))executeObjectCommand(model,'Group',ids)
    return ids
  })
}

function formEditor(ui,apply) {
  const form=document.createElement('form')
  form.className='formrow'
  const controls={}
  const field=(key,label,type='text',choices=[])=>{
    const wrap=document.createElement('label')
    const input=document.createElement(type==='select'?'select':type==='textarea'?'textarea':'input')
    if(type==='select')for(const [id,title] of choices)input.add(new Option(title,id))
    else if(type!=='textarea')input.type=type
    if(type==='checkbox')input.checked=defaults[key]
    else input.value=defaults[key]
    input.name='text-object-'+key
    if(type==='number')input.step='any'
    controls[key]=input
    wrap.append(label,input);form.append(wrap)
  }
  field('text','Text','textarea')
  const fraction=document.createElement('button')
  fraction.type='button'
  fraction.textContent='Insereix una fracció apilada'
  fraction.onclick=()=>{
    const text=controls.text,start=text.selectionStart
    text.setRangeText('[[1/2]]',start,text.selectionEnd)
    text.focus()
    text.setSelectionRange(start+2,start+5)
  }
  form.append(fraction)
  field('font','Font instal·lada')
  const fontFile=document.createElement('input')
  fontFile.type='file'
  fontFile.accept='.ttf,.otf'
  fontFile.name='text-object-font-file'
  const fileLabel=document.createElement('label')
  fileLabel.append('O bé tria un fitxer de font (.ttf o .otf)',fontFile)
  form.append(fileLabel)
  fontFile.onchange=()=>{controls.font.disabled=Boolean(fontFile.files.length)}
  field('height','Alçada','number')
  field('output','Resultat','select',[['curves','Corbes'],['surfaces','Superfícies'],['solids','Sòlids']])
  field('depth','Gruix','number')
  field('angle','Rotació','number')
  field('align','Alineació','select',[['left','Esquerra'],['center','Centre'],['right','Dreta']])
  field('vertical','Alineació vertical','select',[['top','Superior'],['middle','Central'],['bottom','Inferior']])
  field('group','Agrupació','select',[['none','Cap'],['string','Tot el text'],['character','Per caràcter'],['both','Text i caràcters']])
  field('bold','Negreta','checkbox')
  field('italic','Cursiva','checkbox')
  field('engraving','Font de gravat de traç únic','checkbox')
  const typography=document.createElement('details')
  const summary=document.createElement('summary')
  summary.textContent='Composició del text'
  typography.append(summary)
  form.append(typography)
  const typesetting=[
    ['lineScale','Escala d’interlineat','number'],['spacing','Espai addicional entre caràcters','number'],
    ['kerning','Kerning de la font','checkbox'],['smallCaps','Converteix les minúscules en versaletes','checkbox'],
    ['smallCapsScale','Mida de les versaletes (%)','number'],['center','Col·loca pel centre del text','checkbox'],
  ]
  for(const [key,label,type] of typesetting){
    field(key,label,type)
    typography.append(controls[key].parentElement)
  }
  controls.smallCaps.onchange=()=>{controls.smallCapsScale.disabled=!controls.smallCaps.checked}
  controls.smallCaps.onchange()
  controls.output.onchange=()=>{controls.depth.disabled=controls.output.value!=='solids'}
  controls.engraving.onchange=()=>{
    if(controls.engraving.checked)controls.output.value='curves'
    controls.output.disabled=controls.engraving.checked
    controls.output.onchange()
  }
  controls.output.onchange()
  const button=document.createElement('button')
  button.textContent='Col·loca'
  form.append(button)
  const dialog=ui.dialog('Objecte de text',form)
  form.onsubmit=async event=>{
    event.preventDefault()
    if(button.disabled)return
    const options=Object.fromEntries(Object.entries(controls).map(([key,input])=>
      [key,input.type==='checkbox'?input.checked:input.type==='number'?input.valueAsNumber:input.value]))
    const file=fontFile.files[0]
    if(!options.text.trim()||!file&&!options.font.trim()||!(options.height>0)||!Number.isFinite(options.angle)||
      !(options.lineScale>0)||!Number.isFinite(options.spacing)||
      options.smallCaps&&!(options.smallCapsScale>0&&options.smallCapsScale<=100)||
      options.output==='solids'&&!(options.depth>0)){
      ui.notice('Indica el text, la font i unes dimensions vàlides.',true)
      return
    }
    if(file){
      button.disabled=true
      try {
        if(file.size>8*1024*1024)throw Error('La font supera els 8 MB.')
        options.fontData=archiveBase64(new Uint8Array(await file.arrayBuffer()))
        if(!dialog.open)return
      } catch(error) {
        ui.notice(error.message,true)
        button.disabled=false
        return
      }
    }
    dialog.close()
    apply(options)
  }
}

export function executeTextObject(model,cmd,_ids,args,axes,_options,_view,h) {
  const ui=h.rui18()
  if(cmd==='TextObject'){
    const doc=model.doc,channel=globalThis.webkit?.messageHandlers?.geometryKernel
    if(!channel)throw Error('Cal l’app del Mac per llegir els contorns de la font.')
    formEditor(ui,options=>{
      const {lines,userText}=textObjectRuns(options.text)
      const {fontData,...settings}=options
      channel.postMessage({operation:'text-object-outlines',...settings,fontData:fontData??'',lines}).then(({outlines,font,engraving})=>{
        if(doc!==model.doc||!outlines.length)throw Error('No hi ha contorns de text al document actiu.')
        drafts.set(model,{doc,outlines,options:{...settings,font,engraving,userText}})
        ui.line().input('PlaceTextObject')
      }).catch(error=>ui.notice(String(error.message??error),true))
    })
    return {}
  }
  const draft=drafts.get(model)
  if(!draft||draft.doc!==model.doc)throw Error('Executa TextObject per definir el text.')
  const result=model.change(()=>makeTextObject(model,draft.outlines,draft.options,args[0],axes))
  drafts.delete(model)
  ui.changed(result)
  return {}
}
