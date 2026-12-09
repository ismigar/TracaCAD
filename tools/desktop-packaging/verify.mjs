import assert from 'node:assert/strict'
import { spawnSync } from 'node:child_process'
import { mkdtempSync, readdirSync, readFileSync, rmSync, statSync, writeFileSync, mkdirSync } from 'node:fs'
import { createHash } from 'node:crypto'
import { resolve, dirname } from 'node:path'
import { tmpdir } from 'node:os'
import { fileURLToPath } from 'node:url'
import rhino3dm from 'rhino3dm'
import { Model } from '../../src/model.js'
import { nativeNurbsRecords } from '../../src/cad-nurbs-history3dm.js'
import { desktopNotices } from './desktop-notices.mjs'

const root=resolve(dirname(fileURLToPath(import.meta.url)),'../..')
const folderArg=process.argv[2]
if(!folderArg || process.argv.length!==3)throw new Error('Ús: node tools/desktop-packaging/verify.mjs CARPETA-DE-PAQUETS')
const out=resolve(folderArg)
const env=process.env
function run(exe,args,opts={}) {
  const p=spawnSync(exe,args,{env,timeout:180000,encoding:'utf8',stdio:'inherit',...opts})
  if(p.error)throw p.error
  if(p.status!==0)throw new Error(exe+' ha acabat amb codi '+p.status)
}
const endings={linux:'.AppImage',win32:'.exe',darwin:'.dmg'}
const extension=endings[process.platform]
if(!extension)throw new Error('Plataforma no prevista.')
const files=readdirSync(out).filter(f=>f.startsWith('Traca-CAD-Desktop-')&&f.endsWith(extension)&&statSync(resolve(out,f)).isFile())
assert.equal(files.length,1,'Cal un únic instal·lador de la plataforma.')
const artifact=resolve(out,files[0])
const scratch=mkdtempSync(resolve(tmpdir(),'traca-package-smoke-'))
let mount
let mounted=false
function only(paths) {
  for(const p of paths)try{if(statSync(p).isFile())return p}catch(e){if(e.code!=='ENOENT')throw e}
  throw new Error('No s’ha trobat l’executable dins del paquet.')
}
try {
  const buildSource=JSON.parse(readFileSync(resolve(out,'build-source.json'),'utf8'))
  let executable, level, resources
  if(process.platform==='darwin'){
    mount=resolve(scratch,'mount')
    mkdirSync(mount)
    run('/usr/bin/hdiutil',['verify',artifact])
    run('/usr/bin/hdiutil',['attach','-quiet','-readonly','-nobrowse','-mountpoint',mount,artifact])
    mounted=true
    const bundles=readdirSync(mount,{withFileTypes:true}).filter(e=>e.isDirectory() && e.name.endsWith('.app'))
    assert.equal(bundles.length,1,'Cal una sola app dins del DMG.')
    const app=resolve(mount,bundles[0].name)
    run('/usr/bin/codesign',['--verify','--deep','--strict',app])
    executable=only([resolve(app,'Contents/MacOS/traca-cad-desktop'),resolve(app,'Contents/MacOS/Traca CAD Desktop')])
    resources=resolve(app,'Contents/Resources')
    level='DMG mounting + packaged executable; Finder/Gatekeeper acceptance not implied'
  }else if(process.platform==='linux'){
    run(artifact,['--appimage-extract'],{cwd:scratch,stdio:'ignore'})
    executable=only([resolve(scratch,'squashfs-root/AppRun')])
    resources=resolve(scratch,'squashfs-root/resources')
    level='AppImage extraction + AppRun; no FUSE or system installation tested'
  }else{
    if(env.GITHUB_ACTIONS==='true' && env.RUNNER_ENVIRONMENT==='github-hosted' && env.TRACA_TEST_NSIS==='1'){
      // Standard NSIS absolute, unquoted, final /D argument. Only in a disposable hosted runner.
      const install=resolve(scratch,'Traca CAD installation')
      run(artifact,['/S','/D='+install],{windowsVerbatimArguments:true})
      executable=only([resolve(install,'traca-cad-desktop.exe'),resolve(install,'Traca CAD Desktop.exe')])
      resources=resolve(install,'resources')
      level='NSIS silent install + installed executable on a clean Windows runner; no SmartScreen or graphical first launch'
    }else{
      executable=only([resolve(out,'win-unpacked/traca-cad-desktop.exe'),resolve(out,'win-unpacked/Traca CAD Desktop.exe')])
      resources=resolve(out,'win-unpacked/resources')
      level='Packaged executable; NSIS installation not tested'
    }
  }
  for(const name of desktopNotices[process.platform+'-'+process.arch]??[]){
    const expected=readFileSync(resolve(root,'tools/desktop-packaging/notices',name))
    const actual=readFileSync(resolve(resources,'traca-web/Licenses/desktop',name))
    assert.deepEqual(actual,expected,'Avís de tercer absent o alterat: '+name)
  }
  if(process.platform==='linux'){
    const lib=resolve(scratch,'squashfs-root/usr/lib')
    let files=[]
    try{files=readdirSync(lib)}catch(e){if(e.code!=='ENOENT')throw e}
    assert.deepEqual(files,[],'L’AppImage porta biblioteques del sistema no esperades')
  }
  if(process.platform==='win32'){
    for(const file of [resolve(dirname(resources),'d3dcompiler_47.dll'),resolve(resources,'elevate.exe')]){
      try{
        statSync(file)
        assert.fail('L’instal·lador per usuari no ha de portar '+file)
      }catch(e){if(e.code!=='ENOENT')throw e}
    }
    assert.ok(statSync(resolve(dirname(resources),'dxcompiler.dll')).isFile())
  }
  const actualWeb=createHash('sha256').update(readFileSync(resolve(resources,'traca-web/app.js'))).digest('hex')
  assert.equal(actualWeb,buildSource.webSha256,'Els recursos empaquetats no coincideixen amb la compilació.')
  const fixture=resolve(scratch,'fixtures')
  run(process.execPath,[resolve(root,'scripts/make-rhino8-loft-proof.mjs'),fixture])
  const source=resolve(fixture,'Traça - Loft editat.3dm')
  const output=resolve(fixture,'Sortida.3dm')
  run(executable,['--verify',source,output])
  if (!env.TRACA_V9_FIXTURE) throw Error('Cal la prova sintètica 3DM v9 per validar el paquet.')
  run(executable,['--verify-styles-v9',resolve(env.TRACA_V9_FIXTURE),resolve(fixture,'Estils-editats-v9.3dm')])
  run(executable,['--verify-styles-v9',resolve(dirname(env.TRACA_V9_FIXTURE),'Seccio-heretada-v9.3dm'),
    resolve(fixture,'Estil-heretat-editat-v9.3dm')])
  const sourceBytes=readFileSync(source), outputBytes=readFileSync(output)
  const a=nativeNurbsRecords(sourceBytes), b=nativeNurbsRecords(outputBytes)
  assert.equal(a.length,1)
  assert.deepEqual(b,a)
  const model=new Model(await rhino3dm())
  try{
    model.load(sourceBytes)
    assert.equal(model.entries().length,4)
    assert.equal(model.units,'mm')
    model.load(outputBytes)
    assert.equal(model.entries().length,5)
    assert.equal(model.units,'mm')
  }finally{model.dispose()}
  if(process.platform==='win32' && env.GITHUB_ACTIONS==='true' &&
      env.RUNNER_ENVIRONMENT==='github-hosted' && env.TRACA_TEST_NSIS==='1'){
    // Keep DevTools loopback and limited to the disposable test runner.
    run(process.execPath,[resolve(root,'tools/desktop-packaging/verify-windows-system-d3d.mjs')],{
      env:{...env,TRACA_P:scratch,TRACA_WIN_APP:dirname(resources)},
    })
  }
  const revision=spawnSync('git',['rev-parse','HEAD'],{cwd:root,encoding:'utf8'})
  assert.equal(revision.status,0)
  const commit=revision.stdout.trim()
  assert.match(commit,/^[0-9a-f]{40}$/)
  assert.equal(commit,buildSource.commit,'El paquet i el comprovador són de versions diferents.')
  const sha256=createHash('sha256').update(readFileSync(artifact)).digest('hex')
  writeFileSync(resolve(out,'SHA256SUMS.txt'),sha256+'  '+files[0]+'\n')
  writeFileSync(resolve(out,'acceptance.json'),JSON.stringify({
    commit,electronVersion:buildSource.electronVersion,webSha256:actualWeb,platform:process.platform,arch:process.arch,artifact:files[0],sha256,level,operation:'3DM v8 Loft',
    fixtureCheck:'Native history matched after open, edit and save', release:false,
  },null,2)+'\n')
  console.log('PASS '+level+'; v8 Loft retained; '+files[0])
}finally{
  if(mounted)run('/usr/bin/hdiutil',['detach',mount])
  rmSync(scratch,{recursive:true,force:true})
}
