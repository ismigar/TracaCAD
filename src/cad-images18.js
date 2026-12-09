import {V} from './math.js'
import {owned} from './model.js'
import {form18} from './cad-interface18.js'
const point=label=>({type:'point',label}),cfg=(label,labels=[])=>[label,'Imatges i relleu',labels.map(point)]
export const image18={
 Picture:cfg('Insereix una superfície amb una imatge local',['Vèrtex inferior esquerre','Punt que defineix l’amplada']),
 Heightfield:cfg('Crea un relleu dels nivells de gris d’una imatge',['Origen del relleu','Vèrtex oposat']),
 BitmapPlace:cfg('Col·loca una imatge de fons a la vista',['Vèrtex inferior esquerre','Punt que defineix l’amplada']),
 BitmapMove:cfg('Mou la imatge de fons',['Punt base','Nova posició']),BitmapScale:cfg('Escala la imatge de fons',['Origen','Distància de referència','Nova distància']),
 BitmapAlign:cfg('Alinea dos punts de la imatge amb dos punts del model',['Primer punt de la imatge','Segon punt de la imatge','Primera destinació','Segona destinació']),
 BitmapGrayscale:cfg('Mostra la imatge de fons en escala de grisos'),BitmapColor:cfg('Mostra els colors de la imatge de fons'),
 BitmapShow:cfg('Mostra la imatge de fons'),BitmapHide:cfg('Oculta la imatge de fons'),BitmapRemove:cfg('Retira la imatge de fons'),SelPicture:cfg('Selecciona superfícies amb imatge'),
}
export const imageVariants={
 'backgroundbitmap grayscale=yes enter':'BitmapGrayscale','backgroundbitmap grayscale=no enter':'BitmapColor',
 'backgroundbitmap place pause pause enter enter':'BitmapPlace','backgroundbitmap visible=no !':'BitmapHide','backgroundbitmap visible=yes !':'BitmapShow','backgroundbitmap remove !':'BitmapRemove',
 'backgroundbitmap align pause pause pause pause !':'BitmapAlign','backgroundbitmap move pause pause !':'BitmapMove','backgroundbitmap scale pause pause pause !':'BitmapScale',
}
const key='tracacad.background-images.v1', meta='tracacad.picture.v1', pixKey='tracacad.raster.'
export const backgrounds18=m=>JSON.parse(m.documentText(key)||'{}')
function setBackground(m,view,v){const state=backgrounds18(m);if(v)state[view]=v;else delete state[view];m.documentText(key,JSON.stringify(state))}
const from64=s=>Uint8Array.from(atob(s),c=>c.charCodeAt(0))
export function attachRaster(m,file,t){
 const header=file.data.slice(0,file.data.indexOf(',')),mime=header==='data:image/png;base64'?'png':header==='data:image/jpeg;base64'?'jpg':null
 if(!mime||file.data.length>12_000_000)throw Error('Cal un PNG o JPEG local de menys de 8 MB.')
 const bytes=from64(file.data.split(',')[1]);if(mime==='png'&&!(bytes[0]===137&&bytes[1]===80&&bytes[2]===78&&bytes[3]===71)||mime==='jpg'&&!(bytes[0]===255&&bytes[1]===216))throw Error('La signatura de la imatge no coincideix amb el tipus.')
 const id=crypto.randomUUID(),name=id+'.'+mime, native=t(m.r.EmbeddedFile.fromByteArray(bytes));native.fileName=name
 const table=m.doc.embeddedFiles();try{const before=table.count;table.add(native);if(table.count!==before+1)throw Error('No s’ha pogut incrustar la imatge al 3DM.')}finally{m.doc.delete.call(table)}
 m.documentText(pixKey+name,file.data);return name
}
function imageFrame(a,b,ax,file){
 const width=V.dist(a,b)
 if(!(width>0&&file.width>0&&file.height>0))throw Error('La imatge o l’amplada és buida.')
 const x=V.mul(ax.x,V.dot(V.sub(b,a),ax.x)<0?-width:width),y=V.mul(ax.y,width*file.height/file.width)
 return {a,x,y}
}
export function picture(m,file,a,b,ax){
 return owned(t=>{
  const frame=imageFrame(a,b,ax,file),fileName=attachRaster(m,file,t),r=m.r,attr=t(m.attr(file.name||'Imatge')),
   left=t(new r.LineCurve(a,V.add(a,frame.x))),top=V.add(a,frame.y),right=t(new r.LineCurve(top,V.add(top,frame.x))),s=t(r.NurbsSurface.createRuledSurface(left,right))
  const mat=t(new r.Material());mat.name=file.name||'Imatge';mat.diffuseColor={r:255,g:255,b:255,a:255};mat.setBitmapTextureFilename(fileName)
  const materials=m.doc.materials();try{attr.materialIndex=materials.add(mat)}finally{m.doc.delete.call(materials)}
  attr.materialSource=r.ObjectMaterialSource.MaterialFromObject;attr.setUserString(meta,JSON.stringify({fileName,...frame}))
  return m.checkId(m.objects.addSurface(s,attr))
 })
}
export function pictureInfo(m,id){return m.withObject(id,(g,a)=>{const val=a.getUserString(meta);if(!val)return null;const {fileName}=JSON.parse(val);if(!(g instanceof m.r.Surface))return null;const [u,v]=[g.domain(0),g.domain(1)];return {fileName,data:m.documentText(pixKey+fileName),points:[g.pointAt(u[0],v[0]),g.pointAt(u[1],v[0]),g.pointAt(u[1],v[1]),g.pointAt(u[0],v[1])]}})}
export function heightField(m,rgba,w,h,a,b,ax,alt,type='mesh'){
 if(!Number.isInteger(w)||!Number.isInteger(h)||w<2||h<2||w*h>65536||rgba.length!==4*w*h||!Number.isFinite(alt)||alt===0)throw Error('Cal una graella de 2 a 65.536 mostres i una alçada no nul·la.')
 const dx=V.dot(V.sub(b,a),ax.x),dy=V.dot(V.sub(b,a),ax.y)
 if(!dx||!dy)throw Error('El rectangle del relleu no pot tenir àrea nul·la.')
 return owned(t=>{const r=m.r,mesh=type==='mesh'?t(new r.Mesh()):null,verts=mesh&&t(mesh.vertices()),faces=mesh&&t(mesh.faces()),srf=!mesh&&t(r.NurbsSurface.create(3,false,Math.min(4,w),Math.min(4,h),w,h)),pts=srf&&t(srf.points())
  if(srf){t(srf.knotsU()).createUniformKnots(1);t(srf.knotsV()).createUniformKnots(1)}
  for(let j=0;j<h;j++)for(let i=0;i<w;i++){const off=4*(i+w*(h-1-j)),z=(.299*rgba[off]+.587*rgba[off+1]+.114*rgba[off+2])/255
    const q=V.add(a,V.add(V.mul(ax.x,i*dx/(w-1)),V.add(V.mul(ax.y,j*dy/(h-1)),V.mul(ax.n,alt*z))))
    if(mesh){verts.add(...q);if(i&&j){const d=i+j*w;faces.addQuadFace(d-w-1,d-w,d,d-1)}}else pts.set(i,j,[...q,1])}
  if(mesh){t(mesh.normals()).computeNormals();mesh.compact()}
  const data=mesh||srf;if(!data.isValid)throw Error('La graella no forma una geometria vàlida.');return m.checkId(m.objects.add(data,t(m.attr('Relleu de la imatge'))))
 })
}
export function bitmapTransform(frame,cmd,args,ax){
 const f=structuredClone(frame)
 if(cmd==='BitmapGrayscale'||cmd==='BitmapColor'){f.grayscale=cmd==='BitmapGrayscale';return f}
 if(cmd==='BitmapShow'||cmd==='BitmapHide'){f.visible=cmd==='BitmapShow';return f}
 if(cmd==='BitmapMove'){f.a=V.add(f.a,V.sub(args[1],args[0]));return f}
 const [src,srcEnd,dst,dstEnd]=args,a=V.sub(srcEnd,src),b=cmd==='BitmapScale'?V.sub(dst,src):V.sub(dstEnd,dst),la=Math.hypot(...a),lb=Math.hypot(...b)
 if(!(la>1e-9&&lb>1e-9))throw Error('Els punts de referència han de ser diferents.')
 const s=lb/la,theta=cmd==='BitmapScale'?0:Math.atan2(V.dot(ax.n,V.cross(a,b)),V.dot(a,b))
 const transform=d=>V.mul(V.add(V.mul(d,Math.cos(theta)),V.add(V.mul(V.cross(ax.n,d),Math.sin(theta)),V.mul(ax.n,V.dot(ax.n,d)*(1-Math.cos(theta))))),s)
 f.a=V.add(cmd==='BitmapScale'?src:dst,transform(V.sub(f.a,src)));f.x=transform(f.x);f.y=transform(f.y);return f
}
async function readRaster(file){if(!file||file.size>8_000_000)throw Error('Tria una imatge PNG o JPEG de menys de 8 MB.')
 const data=await new Promise((res,rej)=>{const reader=new FileReader();reader.onload=()=>res(reader.result);reader.onerror=()=>rej(Error('No es pot llegir la imatge.'));reader.readAsDataURL(file)})
 const img=new Image();img.src=data;await img.decode();if(img.width*img.height>32e6||!/^data:image\/(png|jpeg);base64,/.test(data))throw Error('Cal una imatge PNG o JPEG de menys de 32 megapíxels.')
 return {data,img,width:img.width,height:img.height,name:file.name}
}
export function executeImage(m,cmd,ids,args,ax,opts,view,h){
 const ui=h.rui18?.()??{}
 if(cmd==='SelPicture')return {ids:[...new Set([...ids,...m.entries().filter(e=>e.visible&&!e.locked&&m.withObject(e.id,(g,a)=>Boolean(a.getUserString(meta)))).map(e=>e.id)])]}
 if(['Picture','Heightfield','BitmapPlace'].includes(cmd)){
  const input=document.createElement('input');input.type='file';input.accept='image/png,image/jpeg';const doc=m.doc
  input.onchange=async()=>{try{if(!input.files[0])return;const f=await readRaster(input.files[0]);if(m.doc!==doc)throw Error('El document ha canviat. Torna a seleccionar la imatge.')
    if(cmd==='Picture'){h.changed(m.change(()=>[picture(m,f,...args,ax)]));return}
    if(cmd==='BitmapPlace'){m.change(()=>owned(t=>setBackground(m,view,{fileName:attachRaster(m,f,t),...imageFrame(...args,ax,f),visible:true})));h.changed(ids);return}
    form18(ui,'Relleu de la imatge',[['Geometria','','mesh',[['mesh','Malla'],['nurbs','Superfície NURBS']]],['Mostres U','number',Math.min(64,f.width)],['Mostres V','number',Math.min(64,f.height)],['Alçada màxima ('+m.units+')','number',10]],(type,w,h0,alt)=>{
      if(![w,h0].every(k=>Number.isInteger(k)&&k>=2&&k<=256))throw Error('Tria entre 2 i 256 mostres per eix.')
      const canvas=document.createElement('canvas');canvas.width=w;canvas.height=h0;const ctx=canvas.getContext('2d');ctx.drawImage(f.img,0,0,w,h0);const rgba=ctx.getImageData(0,0,w,h0).data
      h.changed(m.change(()=>[heightField(m,rgba,w,h0,...args,ax,alt,type)]))})
  }catch(err){ui.notice(err.message,true)}};input.click();return {}
 }
 const current=backgrounds18(m)[view];if(!current)throw Error('Aquesta vista no conté una imatge de fons.')
 m.change(()=>setBackground(m,view,cmd==='BitmapRemove'?null:bitmapTransform(current,cmd,args,ax)));h.changed(ids);return {}
}
export function drawBackground18(views,v){
 const bg=views.backgrounds18?.[v.name];if(!bg||!bg.visible){if(v.background18)v.background18.hidden=true;return}
 const b=v.background18??=document.createElement('img')
 if(!b.isConnected){b.draggable=false;b.alt='';b.style.cssText='position:absolute;left:0;top:0;width:1px;height:1px;transform-origin:0 0;pointer-events:none';v.el.prepend(b)}
 if(b.dataset.file!==bg.fileName){b.dataset.file=bg.fileName;b.src=views.model.documentText(pixKey+bg.fileName)}
 const from=views.screen(v,V.add(bg.a,bg.y)),x=views.screen(v,V.add(V.add(bg.a,bg.y),bg.x)),y=views.screen(v,bg.a)
 b.style.filter=bg.grayscale?'grayscale(1)':''
 b.hidden=false;b.style.transform='matrix('+[x.x-from.x,x.y-from.y,y.x-from.x,y.y-from.y,from.x,from.y].join(',')+')'
}
