// Build an explicitly local Apple Silicon preview. Does not install or publish.
import { execFileSync } from 'node:child_process'
import { createHash } from 'node:crypto'
import { createReadStream } from 'node:fs'
import fs from 'node:fs/promises'
import os from 'node:os'
import path from 'node:path'
import { fileURLToPath } from 'node:url'

const root=fileURLToPath(new URL('../',import.meta.url))
const [destination,...extra]=process.argv.slice(2)
if(!destination||extra.length)throw Error('Ús: node scripts/build-native-mac.mjs /ruta/Traca-CAD-Prova.app')
if(process.platform!=='darwin'||process.arch!=='arm64')throw Error('La compilació de prova requereix un Mac Apple Silicon.')
const out=path.resolve(destination)
if(!out.toLowerCase().endsWith('.app'))throw Error('La destinació ha d’acabar en .app.')
const existing=await fs.lstat(out).catch(e=>{if(e.code!=='ENOENT')throw e})
if(existing)throw Error('La destinació ja existeix. No se substituirà.')
const stage=await fs.mkdtemp(path.join(path.dirname(out),'.traca-native-'))
const bundle=path.join(stage,'Traca.app')
const contents=path.join(bundle,'Contents')
const resources=path.join(contents,'Resources')
const helpers=path.join(contents,'Helpers')
const exe=path.join(contents,'MacOS','TracaCAD')
const src=(...names)=>path.join(root,...names)
const run=(bin,args,options={})=>execFileSync(bin,args,{cwd:root,stdio:'inherit',...options})
const xcrun=(...args)=>run('/usr/bin/xcrun',args)
const sign=(file,id)=>run('/usr/bin/codesign',['--force','--sign','-',...(id?['--identifier',id]:[]),file])
const dylib='librhino3dm_native.dylib'
const sources=[
  {id:'8',version:'8.6.0',revision:'fe7be5f4dd51f0d1ff2e8a3cc6b02d3a3058f866',
    srcSha:'97a6ca77b2defd9b6b68f66552c7fa7ea133b524132c898d06f82fd69b1c7c8f',
    pkgSha:'7e9b66e5eed8e89063d87d151076bb929e41fd0b11753d4eb8e09d734d120574',
    libSha:'f263890aff2bdbf92360ce980dc783d0322fa02af1836a72250698aa9b166101'},
  {id:'9',version:'9.2.0-beta.1',revision:'39742772f4576e2c78063b2c725b10e8fd925500',
    srcSha:'913de5edb6864a6267f9700d1e815acf960b62670bdb46afa84eceac225a6800',
    pkgSha:'2434a505c9cbb1a4085ad22fa8329cb1cfad1a07e90ce6553f0e02aff6cf9b71',
    libSha:'e965db6bd5ee5d586574b19a15ddf826df8b5bddc7ddc39b72ea2914b7a6d9dc'},
]
async function sha(file) {
  const hash=createHash('sha256')
  for await(const data of createReadStream(file))hash.update(data)
  return hash.digest('hex')
}
async function check(file,expected) {
  if(await sha(file)!==expected)throw Error('SHA-256 inesperada: '+path.basename(file))
  return file
}
async function fetchFile(url,file,hash,provided) {
  if(provided)return check(provided,hash)
  run('/usr/bin/curl',['--fail','--silent','--show-error','--location','--proto','=https','--max-time','180','--output',file,url])
  return check(file,hash)
}
async function kernel(configuration) {
  const {id,version,revision,srcSha,pkgSha,libSha}=configuration
  const working=path.join(stage,'open'+id)
  const headers=path.join(working,'headers')
  const frameworks=id==='8'?path.join(contents,'Frameworks'):path.join(contents,'Frameworks','Geometry9')
  for(const name of [headers,frameworks])await fs.mkdir(name,{recursive:true})
  const archive=await fetchFile('https://codeload.github.com/mcneel/opennurbs/tar.gz/'+revision,
    path.join(working,'source.tar.gz'),srcSha,process.env['TRACA_OPENNURBS_'+id+'_ARCHIVE'])
  // Extract only the published root headers and license after checking the exact archive checksum.
  const folder='opennurbs-'+revision
  const names=run('/usr/bin/tar',['-tf',archive],{stdio:['ignore','pipe','inherit'],maxBuffer:2**21}).toString().split('\n')
  const selected=names.filter(name=>name.startsWith(folder+'/')&&/^(opennurbs[^/]*\.h|LICENSE)$/.test(name.slice(folder.length+1)))
  if(!selected.includes(folder+'/LICENSE')||!selected.includes(folder+'/opennurbs.h'))throw Error('Arxiu OpenNURBS incomplet.')
  run('/usr/bin/tar',['-xf',archive,'-C',headers,'--strip-components','1',...selected])
  await fs.copyFile(path.join(headers,'LICENSE'),path.join(resources,'Licenses','openNURBS-native-'+id+'.txt'))
  const target=path.join(frameworks,dylib)
  const cached=path.join(os.homedir(),'Library','Caches','TracaCAD','rhino3dm-native',version,dylib)
  const source=process.env['TRACA_RHINO3DM_'+id+'_NATIVE']
  if(source) await fs.copyFile(await check(source,libSha),target)
  else if(await sha(cached).catch(()=>null)===libSha) await fs.copyFile(cached,target)
  else {
    const pkg=await fetchFile('https://api.nuget.org/v3-flatcontainer/rhino3dm/'+version+'/rhino3dm.'+version+'.nupkg',
      path.join(working,'runtime.nupkg'),pkgSha)
    const blob=run('/usr/bin/unzip',['-p',pkg,'runtimes/osx-arm64/native/'+dylib],{stdio:['ignore','pipe','inherit'],maxBuffer:45*2**20})
    await fs.writeFile(target,blob)
    await check(target,libSha)
  }
  await fs.chmod(target,0o755)
  const min='-mmacosx-version-min=14.0', opts=['-O2','-Wall','-Wextra','-Werror','-arch','arm64',min]
  const rpath='-Wl,-rpath,@executable_path/../Frameworks'+(id==='9'?'/Geometry9':'')
  const obj=[]
  for(const file of ['texture_channels','layout_views','layout_write','layout_import','purge_components','section_styles',
      'brep_edge_repair','surface_seam','divide_creases','divide_crease_trims','divide_crease_curves','divide_crease_shared']) {
    const object=path.join(working,file+'.o')
    xcrun('clang++','-std=c++17',...opts,'-isystem',headers,'-c',src('mac',file+'.cpp'),'-o',object)
    obj.push(object)
  }
  const helper=path.join(helpers,id==='8'?'TracaGeometry':'TracaGeometry9')
  xcrun('clang',...opts,src('mac','geometry_kernel.c'),...obj,'-lc++','-L'+frameworks,'-lrhino3dm_native',rpath,'-o',helper)
  sign(target)
  sign(helper)
  if(id==='9'){
    const work=path.join(helpers,'TracaWorksession')
    xcrun('clang++','-std=c++17',...opts,'-isystem',headers,src('mac','worksession_archive.cpp'),
      '-L'+frameworks,'-lrhino3dm_native',rpath,'-o',work)
    sign(work)
  }
}

try {
  run(process.execPath,[src('scripts','build-web.mjs')])
  for(const dir of [resources,helpers,path.dirname(exe)])await fs.mkdir(dir,{recursive:true})
  const files=['app.js','index.html','kernel-occ.js','kernel-occ-wasm.js','kernel9.js','kernels.js',
    'mac-workspace.css','oeis-data.js','rhino-mac-panel-icons.css','rhino-mac-toolbar.css','rhino3dm.min.js','style.css']
  for(const f of files)await fs.copyFile(src('dist',f),path.join(resources,f))
  const licenseDir=path.join(resources,'Licenses')
  await fs.mkdir(licenseDir)
  for(const f of await fs.readdir(src('dist','Licenses'))) {
    if(!f.endsWith('.txt')||!(await fs.lstat(src('dist','Licenses',f))).isFile())throw Error('Avís de llicència inesperat: '+f)
    await fs.copyFile(src('dist','Licenses',f),path.join(licenseDir,f))
  }
  await fs.copyFile(src('mac','Info.plist'),path.join(contents,'Info.plist'))
  await fs.copyFile(src('desktop','usage.json'),path.join(resources,'usage.json'))
  await fs.copyFile(src('mac','menu-mac.json'),path.join(resources,'menu-mac.json'))
  await fs.copyFile(src('scripts','render-cycles.py'),path.join(resources,'render_cycles.py'))
  const icons=path.join(stage,'AppIcon.iconset')
  xcrun('swift',src('mac','make-icon.swift'),icons)
  run('/usr/bin/iconutil',['-c','icns','-o',path.join(resources,'AppIcon.icns'),icons])
  for(const configuration of sources)await kernel(configuration)
  const swift=['App','Usage','DocumentShare20','HatchLibrary','LinkedModelBridge20','LinkedModelFiles20','Render',
    'ViewportWindow','WebPanel','WorkflowFileBridge20','WorkflowFiles20','main']
  xcrun('swiftc','-O','-swift-version','5','-target','arm64-apple-macos14.0',
    ...swift.map(f=>src('mac',f+'.swift')),'-framework','AppKit','-framework','WebKit','-o',exe)
  sign(bundle,'local.tracacad.distribution.candidate')
  run('/usr/bin/codesign',['--verify','--deep','--strict',bundle])
  // Hard promise: never overwrite. Serialize this preview's delivery with an exclusive reservation.
  await fs.mkdir(out)
  try {
    await fs.rename(path.join(bundle,'Contents'),path.join(out,'Contents'))
  } catch(e) { await fs.rmdir(out).catch(()=>{}); throw e }
  console.log(out)
} finally { await fs.rm(stage,{recursive:true,force:true}) }
