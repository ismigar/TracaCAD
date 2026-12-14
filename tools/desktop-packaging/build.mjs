import { existsSync, readFileSync, writeFileSync, unlinkSync } from 'node:fs'
import { createHash } from 'node:crypto'
import { execFileSync } from 'node:child_process'
import { resolve, dirname } from 'node:path'
import { fileURLToPath } from 'node:url'
import { createRequire } from 'node:module'
import { prepareLinuxAppImageToolset } from './linux-appimage-toolset.mjs'
import { desktopNotices } from './desktop-notices.mjs'

const here=dirname(fileURLToPath(import.meta.url))
const root=resolve(here,'../..')
const require=createRequire(import.meta.url)
const { Arch, Platform, build }=require('electron-builder')
const variants={
  'darwin-arm64':[Platform.MAC,Arch.arm64,['dmg']],
  'win32-x64':[Platform.WINDOWS,Arch.x64,['nsis']],
  'linux-x64':[Platform.LINUX,Arch.x64,['AppImage']],
}
const key=process.platform+'-'+process.arch
const variant=variants[key]
const arg=process.argv[2]
if (!variant || !arg || process.argv.length!==3) {
  console.error('Ús: node tools/desktop-packaging/build.mjs CARPETA-NOVA (macOS arm64, Windows x64, Linux x64)')
  process.exit(2)
}
const output=resolve(arg)
if(existsSync(output))throw new Error('La carpeta de sortida ja existeix.')
const desktop=resolve(root,'desktop'), web=resolve(root,'dist')
function revision() {
  execFileSync('git',['diff','--quiet','HEAD','--'],{cwd:root})
  return execFileSync('git',['rev-parse','HEAD'],{cwd:root,encoding:'utf8'}).trim()
}
const commit=revision()
execFileSync(process.execPath,[resolve(root,'scripts/build-web.mjs')],{cwd:root,stdio:'inherit'})
if(revision()!==commit)throw new Error('El codi ha canviat durant la compilació.')
const lock=JSON.parse(readFileSync(resolve(desktop,'package-lock.json'),'utf8'))
const electronVersion=lock.packages?.['node_modules/electron']?.version
if(!/^\d+\.\d+\.\d+$/.test(electronVersion??''))throw new Error('Cal fixar la versió d’Electron al lockfile.')
for(const path of [resolve(web,'index.html'),resolve(web,'app.js'),resolve(web,'Licenses')]) {
  if(!existsSync(path))throw new Error('Executa npm run build abans de fer el paquet: '+path)
}
const [platform,arch,targets]=variant
const resources=[{from:web,to:'traca-web',filter:['**/*']}]
if(desktopNotices[key]){
  const notices=resolve(here,'notices')
  for(const name of desktopNotices[key])
    if(!existsSync(resolve(notices,name)))throw new Error('Falta l’avís de distribució: '+name)
  resources.push({from:notices,to:'traca-web/Licenses/desktop',filter:desktopNotices[key]})
}
const nativeVariants={
  'darwin-arm64':['macos',['TracaGeometry','lib/librhino3dm_native.dylib','OpenNURBS-LICENSE.txt']],
  'linux-x64':['linux',['TracaGeometry','lib/librhino3dm_native.so','OpenNURBS-LICENSE.txt']],
  'win32-x64':['windows',['TracaGeometry.exe','OpenNURBS-LICENSE.txt','OpenNURBS-zlib-notice.txt']],
}
if(nativeVariants[key]){
  const [os,files]=nativeVariants[key]
  const native=resolve(root,'dist-native-'+os,'traca-native')
  const styles=['geometry9/OpenNURBS-LICENSE.txt','geometry9/OpenNURBS-zlib-notice.txt']
  if(os==='windows') styles.push('geometry9/TracaGeometry9.exe')
  else styles.push('geometry9/TracaGeometry9',os==='macos'?'geometry9/lib/librhino3dm_native.dylib':'geometry9/lib/librhino3dm_native.so')
  if(os==='linux') styles.push('geometry9/OpenNURBS-android_uuid-BSD.txt')
  files.push(...styles)
  for(const name of files)
    if(!existsSync(resolve(native,name)))throw new Error('Falta el nucli verificat de '+os+': '+name)
  resources.push({from:native,to:'traca-native',filter:files})
}
process.env.CSC_IDENTITY_AUTO_DISCOVERY='false'
const previousToolset=process.env.APPIMAGE_TOOLS_PATH
const appImage=key==='linux-x64'?prepareLinuxAppImageToolset():null
if(appImage)process.env.APPIMAGE_TOOLS_PATH=appImage.toolset
try {
  await build({
    projectDir:desktop,
    publish:'never',
    targets:platform.createTarget(targets,arch),
    config:{
      appId:'org.tracacad.desktop.preview',
      productName:'Traca CAD Desktop',
      executableName:'traca-cad-desktop',
      copyright:'Copyright © 2026 Traca CAD contributors',
      electronVersion,
      npmRebuild:false,
      asar:true,
      files:['*.cjs','usage.json','package.json','!*.test.cjs'],
      extraResources:resources,
      directories:{output},
      artifactName:'Traca-CAD-Desktop-${version}-${os}-${arch}.${ext}',
      mac:{identity:'-',hardenedRuntime:false,notarize:false},
      dmg:{sign:false},
      win:{signAndEditExecutable:false},
      afterPack:key==='win32-x64'?({appOutDir})=>{
        // ANGLE loads the tested Windows System32 runtime instead. A changed
        // Electron artifact requires a fresh inspection and WebGL integration test.
        const compiler=resolve(appOutDir,'d3dcompiler_47.dll')
        const hash=createHash('sha256').update(readFileSync(compiler)).digest('hex')
        if(hash!=='f5c95e919b4ffa1ac71049cd45b9f986d2965e6888395ca2806337985334fa56')
          throw new Error('Canvi al compilador de Direct3D d’Electron; cal repetir l’auditoria.')
        unlinkSync(compiler)
      }:undefined,
      nsis:{oneClick:false,perMachine:false,allowToChangeInstallationDirectory:true,createDesktopShortcut:false,createStartMenuShortcut:false,packElevateHelper:false},
      linux:{category:'Graphics',maintainer:'Traca CAD contributors'},
    },
  })
} finally {
  if(appImage){
    appImage.cleanup()
    if(previousToolset===undefined)delete process.env.APPIMAGE_TOOLS_PATH
    else process.env.APPIMAGE_TOOLS_PATH=previousToolset
  }
}

if(revision()!==commit)throw new Error('El codi ha canviat durant l’empaquetament.')
const webSha256=createHash('sha256').update(readFileSync(resolve(web,'app.js'))).digest('hex')
writeFileSync(resolve(output,'build-source.json'),JSON.stringify({commit,webSha256,electronVersion},null,2)+'\n')
