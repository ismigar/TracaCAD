import test from 'node:test'
import assert from 'node:assert/strict'
import { createServer } from 'node:http'
import { readFile } from 'node:fs/promises'
import path from 'node:path'
import { fileURLToPath } from 'node:url'
import { createRequire } from 'node:module'

const chrome=process.env.TRACA_CHROME
const v9dir=process.env.TRACA_STYLES_FIXTURES
const playwright=process.env.TRACA_PLAYWRIGHT
const root=fileURLToPath(new URL('../dist/',import.meta.url))
const require=createRequire(import.meta.url)

test('Chromium + native v9 helper: create first style, assign, undo/redo, save with geometry changes and reopen',{
  skip:!(chrome && v9dir && playwright)&&'Cal TRACA_CHROME, TRACA_STYLES_FIXTURES i TRACA_PLAYWRIGHT',timeout:85000,
},async t=>{
  const {chromium}=require(playwright)
  const {createLayoutKernel}=require('../desktop/layout-kernel.cjs')
  const helper=path.join(v9dir,process.platform==='win32'?'TracaGeometry9.exe':'TracaGeometry9')
  const kernel=createLayoutKernel(helper,true)
  assert.ok(kernel.available)
  const server=createServer((req,res)=>{
    const name=req.url==='/'?'index.html':req.url.slice(1)
    if(!/^[a-zA-Z0-9._-]+$/.test(name)){res.writeHead(404).end();return}
    const type=name.endsWith('.html')?'text/html':name.endsWith('.js')?'application/javascript':name.endsWith('.css')?'text/css':'application/octet-stream'
    readFile(path.join(root,name)).then(bytes=>res.writeHead(200,{'Content-Type':type}).end(bytes),()=>res.writeHead(404).end())
  })
  await new Promise(resolve=>server.listen(0,'127.0.0.1',resolve))
  t.after(()=>{server.closeAllConnections();server.close()})
  const browser=await chromium.launch({executablePath:chrome,headless:true,
    args:['--disable-background-networking','--enable-unsafe-swiftshader','--use-gl=angle','--use-angle=swiftshader']})
  t.after(()=>browser.close())
  const page=await browser.newPage()
  await page.exposeFunction('namedNative',request=>kernel.request(request))
  await page.addInitScript(()=>{globalThis.tracaDesktop={namedStyles:request=>globalThis.namedNative(request),post:()=>false}})
  await page.goto('http://127.0.0.1:'+server.address().port)
  await page.waitForFunction(()=>document.documentElement.dataset.ready==='true')
  const open=(bytes,name)=>page.evaluate(([b,n])=>traca.openNativeFile(b,n),[bytes,name])
  const file=async name=>(await readFile(path.join(v9dir,name))).toString('base64')
  const native=async (op,data)=>kernel.request({operation:op,geometry:{archive3dm:90,opennurbs:0,data}})
  const archive=()=>page.evaluate(()=>traca.copyDocumentBytes())
  const command=s=>page.evaluate(cmd=>traca.command(cmd),s)
  const dialog=page.locator('#dialog')
  const menu=async()=>{await command('SectionStyles');await dialog.waitFor({state:'visible'})}
  const submit=async()=>{
    await dialog.locator('form').evaluate(f=>f.requestSubmit())
    try{await dialog.waitFor({state:'hidden',timeout:12000})}
    catch(cause){throw Error(await page.locator('#prompt').textContent(),{cause})}
  }

  for (const name of ['Seccio-v9.3dm','Seccio-heretada-v9.3dm']) {
    assert.equal(await open(await file(name),name),'document')
    await menu()
    await dialog.locator('[data-named-style-width]').fill('3.75')
    await submit()
    assert.equal(await page.evaluate(()=>traca.state().dirty),true)
    const edited=await native('section-styles-read',await archive())
    assert.equal(edited.styles[0].style.width,3.75)
    await command('Undo')
  }
  assert.equal(await open(await file('Seccio-buida-v9.3dm'),'Buit.3dm'),'document')
  await menu()
  assert.equal(await dialog.locator('[data-named-style-action]').inputValue(),'create')
  await dialog.locator('[data-named-style-name]').fill('Secció del model')
  await dialog.locator('[data-named-style-width]').fill('4.75')
  await dialog.locator('[data-named-style-explicit-color]').check()
  await dialog.locator('[data-named-style-color]').fill('#3a5b7c')
  await submit()
  const made=await archive()
  const initial=await native('section-styles-read',made)
  assert.equal(initial.styles.length,1)
  assert.equal(initial.styles[0].name,'Secció del model')
  assert.equal(initial.styles[0].style.width,4.75)
  assert.equal(initial.styles[0].style.color,'#3a5b7c')
  assert.deepEqual(initial.links,[])
  const object=await page.evaluate(()=>traca.state().items[0].id)
  await page.evaluate(id=>traca.selectById([id]),object)
  await menu()
  await dialog.locator('[data-named-style-action]').selectOption('assign')
  await dialog.locator('[data-named-style-target]').selectOption('O')
  await submit()
  const assigned=await archive()
  const objectLink=['O',object.toLowerCase(),initial.styles[0].id.toLowerCase(),1]
  assert.deepEqual((await native('section-styles-read',assigned)).links.map(row=>row.map(v=>typeof v==='string'&&v.length===36?v.toLowerCase():v)),[objectLink])
  await command('Undo')
  assert.deepEqual((await native('section-styles-read',await archive())).links,[])
  await command('Redo')
  assert.deepEqual((await native('section-styles-read',await archive())).links.length,1)
  await menu()
  await dialog.locator('[data-named-style-action]').selectOption('assign')
  await dialog.locator('[data-named-style-target]').selectOption('L')
  await submit()
  const verifyLinks=async bytes=>{
    const report=await native('section-styles-read',bytes)
    assert.deepEqual(report.styles,initial.styles)
    assert.equal(report.links.length,2)
    assert.ok(report.links.every(row=>row[2]===initial.styles[0].id))
    assert.ok(report.links.some(row=>row[0]==='L'))
    assert.ok(report.links.some(row=>row[0]==='O' && row[1].toLowerCase()===object.toLowerCase() && row[3]===1))
  }
  await verifyLinks(await archive())
  await command('Point 7,8,9')
  assert.equal(await page.evaluate(()=>traca.state().items.length),2)
  const final=await archive()
  await verifyLinks(final)
  assert.equal(await open(final,'Reobert.3dm'),'document')
  assert.equal(await page.evaluate(()=>traca.state().items.length),2)
  await verifyLinks(await archive())
  await page.evaluate(()=>traca.newDocument())
  await command('SectionStyles')
  await page.waitForFunction(()=>document.querySelector('#prompt')?.textContent.includes('3DM v9'))
  assert.equal(await dialog.isVisible(),false)
})
