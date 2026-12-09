import { existsSync, readFileSync } from 'node:fs'
import { resolve, dirname } from 'node:path'
import { fileURLToPath } from 'node:url'
import { createRequire } from 'node:module'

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
const lock=JSON.parse(readFileSync(resolve(desktop,'package-lock.json'),'utf8'))
const electronVersion=lock.packages?.['node_modules/electron']?.version
if(!/^\d+\.\d+\.\d+$/.test(electronVersion??''))throw new Error('Cal fixar la versió d’Electron al lockfile.')
for(const path of [resolve(web,'index.html'),resolve(web,'app.js'),resolve(web,'Licenses')]) {
  if(!existsSync(path))throw new Error('Executa npm run build abans de fer el paquet: '+path)
}
const [platform,arch,targets]=variant
process.env.CSC_IDENTITY_AUTO_DISCOVERY='false'
await build({
  projectDir:desktop,
  publish:'never',
  targets:platform.createTarget(targets,arch),
  config:{
    appId:'org.tracacad.desktop.preview',
    productName:'Traca CAD Desktop',
    executableName:'traca-cad-desktop',
    copyright:'Copyright © 2026 Traça CAD contributors',
    electronVersion,
    npmRebuild:false,
    asar:true,
    files:['*.cjs','package.json','!*.test.cjs'],
    extraResources:[{from:web,to:'traca-web',filter:['**/*']}],
    directories:{output},
    artifactName:'Traca-CAD-Desktop-${version}-${os}-${arch}.${ext}',
    mac:{identity:'-',hardenedRuntime:false,notarize:false},
    dmg:{sign:false},
    win:{signAndEditExecutable:false},
    nsis:{oneClick:false,perMachine:false,allowToChangeInstallationDirectory:true,createDesktopShortcut:false,createStartMenuShortcut:false},
    linux:{category:'Graphics',maintainer:'Traça CAD contributors'},
  },
})
