import test from 'node:test'
import assert from 'node:assert/strict'
import { spawn } from 'node:child_process'
import { createServer } from 'node:http'
import { mkdtemp, readFile, rm } from 'node:fs/promises'
import os from 'node:os'
import path from 'node:path'
import { fileURLToPath } from 'node:url'
const root=fileURLToPath(new URL('../dist/',import.meta.url))
const chrome=process.env.TRACA_CHROME
const pause=ms=>new Promise(resolve=>setTimeout(resolve,ms))
async function until(fn,label,count=100){
  for(let i=0;i<count;i++){
    const answer=await fn()
    if(answer)return answer
    await pause(250)
  }
  throw Error(label)
}

test('Drawing viewport: live paths, commit and deselection with Ortho enabled',{
  skip:!chrome && 'Defineix TRACA_CHROME després de npm run build',timeout:60000,
},async t=>{
  const directory=await mkdtemp(path.join(os.tmpdir(),'traca-fabrication-ui-'))
  const profile=path.join(directory,'chrome')
  const server=createServer((req,res)=>{
    const url=req.url==='/'?'index.html':req.url.slice(1)
    if(!/^[a-zA-Z0-9._-]+$/.test(url)){res.writeHead(404).end();return}
    const content=url.endsWith('.html')?'text/html':url.endsWith('.js')?'application/javascript':url.endsWith('.css')?'text/css':'application/octet-stream'
    readFile(path.join(root,url)).then(bytes=>res.writeHead(200,{'Content-Type':content}).end(bytes),()=>res.writeHead(404).end())
  })
  await new Promise(resolve=>server.listen(0,'127.0.0.1',resolve))
  const process=spawn(chrome,['--headless','--disable-background-networking',
    '--enable-unsafe-swiftshader','--use-gl=angle','--use-angle=swiftshader','--remote-debugging-port=0',
    '--user-data-dir='+profile,'about:blank'],{stdio:'ignore'})
  let launchError
  process.on('error',error=>{launchError=error})
  let sock
  t.after(async()=>{
    sock?.close()
    if(process.exitCode===null)process.kill()
    server.closeAllConnections()
    await Promise.all([new Promise(resolve=>server.close(resolve)),pause(500)])
    await rm(directory,{force:true,recursive:true,maxRetries:3})
  })
  const port=await until(async()=>{
    if(launchError)throw launchError
    return (await readFile(path.join(profile,'DevToolsActivePort'),'utf8').catch(()=>'' )).split('\n')[0]
  },'Chrome no ha arrencat')
  const [page]=await (await fetch('http://127.0.0.1:'+port+'/json/list')).json()
  sock=new WebSocket(page.webSocketDebuggerUrl)
  await new Promise((ok,no)=>{sock.onopen=ok;sock.onerror=no})
  let id=0
  const inflight=new Map()
  sock.onmessage=e=>{
    const value=JSON.parse(e.data)
    if(value.id){inflight.get(value.id)?.(value);inflight.delete(value.id)}
  }
  const rpc=(method,params={})=>new Promise((ok,no)=>{
    const k=++id
    inflight.set(k,r=>r.error?no(Error(r.error.message)):ok(r.result))
    sock.send(JSON.stringify({id:k,method,params}))
  })
  const ui=async expression=>{
    const result=await rpc('Runtime.evaluate',{expression,returnByValue:true,awaitPromise:true})
    if(result.exceptionDetails)throw Error(result.exceptionDetails.exception?.description??result.exceptionDetails.text)
    return result.result.value
  }

  // Exercise the real viewport with pointer events; read its 2D strokes deterministically.
  await rpc('Page.enable')
  await rpc('Page.addScriptToEvaluateOnNewDocument',{source:`{
    const context=HTMLCanvasElement.prototype.getContext
    HTMLCanvasElement.prototype.getContext=function(type,...args){
      return type.startsWith('webgl') ? null : context.call(this,type,...args)
    }
    const p=CanvasRenderingContext2D.prototype, stroke=p.stroke, clear=p.clearRect
    p.stroke=function(...args){
      if(this.canvas.closest('[data-view="Top"]')){
        const counts=this.canvas.strokes??={}
        counts[this.strokeStyle]=(counts[this.strokeStyle]||0)+1
      }
      return stroke.apply(this,args)
    }
    p.clearRect=function(...args){this.canvas.strokes={};return clear.apply(this,args)}
  }`})
  await rpc('Page.navigate',{url:'http://127.0.0.1:'+server.address().port})
  await until(()=>ui('document.documentElement.dataset.ready==="true"'),'Traça no està preparada')
  assert.equal(await ui(`document.querySelector('[data-view=Top]').dataset.renderer`),'canvas')
  const strokes=()=>ui(`document.querySelector('[data-view="Top"] .hud').strokes`)
  const rect=await ui(`(()=>{
    const r=document.querySelector('[data-view="Top"]').getBoundingClientRect()
    return {x:r.x,y:r.y,w:r.width,h:r.height}
  })()`)
  const move=(u,v)=>rpc('Input.dispatchMouseEvent',{type:'mouseMoved',x:rect.x+u*rect.w,y:rect.y+v*rect.h})
  const click=async (u,v)=>{
    const params={x:rect.x+u*rect.w,y:rect.y+v*rect.h,button:'left',clickCount:1}
    await rpc('Input.dispatchMouseEvent',{type:'mousePressed',...params})
    await rpc('Input.dispatchMouseEvent',{type:'mouseReleased',...params})
  }
  await ui(`document.querySelector('[data-toggle="ortho"]').click()`)
  await ui(`traca.command('Rectangle')`)
  await click(.24,.28)
  await move(.43,.49)
  await until(async()=>(await strokes())?.['#bf7724']===4,'No es veu el contorn del rectangle')
  assert.equal((await ui('traca.state()')).items.length,0)
  await click(.43,.49)
  assert.equal((await ui('traca.state()')).items.length,1)
  await ui(`traca.command('Ellipse')`)
  await click(.64,.42)
  await move(.81,.42)
  await until(async()=>(await strokes())?.['#bf7724']===1,'No es veu el primer eix')
  await click(.81,.42)
  await move(.66,.65)
  await until(async()=>(await strokes())?.['#bf7724']===64,'No es veu el contorn de l’el·lipse')
  assert.equal((await ui('traca.state()')).items.length,1)
  await click(.66,.65)
  assert.equal((await ui('traca.state()')).items.length,2)
  await click(.33,.28)
  await until(async()=>(await strokes())?.['#ffdb55']===1,'No es veu el ressaltat del rectangle')
  assert.equal((await ui('traca.state()')).selection.length,1)
  await click(.53,.83)
  await until(async()=>!(await strokes())?.['#ffdb55'],'El ressaltat no ha desaparegut')
  assert.equal((await ui('traca.state()')).selection.length,0)
  await ui(`traca.command('Circle')`)
  await click(.22,.74)
  await move(.31,.74)
  await until(async()=>(await strokes())?.['#bf7724']===64,'El cercle ha perdut la previsualització')
  await click(.31,.74)
  await click(.31,.74)
  await until(async()=>(await ui('traca.state()')).selection.length>0,'No es pot seleccionar el cercle')
  await until(async()=>(await strokes())?.['#ffdb55']===1,'El cercle no es ressalta')
  await click(.54,.91)
  await ui(`traca.command('Line')`)
  await click(.58,.82)
  await click(.83,.82)
  await click(.7,.82)
  await until(async()=>(await ui('traca.state()')).selection.length>0,'No es pot seleccionar la línia')
  await until(async()=>(await strokes())?.['#ffdb55']===1,'La línia no es ressalta')
})
