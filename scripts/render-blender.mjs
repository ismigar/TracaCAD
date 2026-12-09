import { spawn } from 'node:child_process'
import { constants } from 'node:fs'
import { access, copyFile, lstat, mkdtemp, open, readdir, realpath, rm, stat, writeFile } from 'node:fs/promises'
import { homedir, tmpdir } from 'node:os'
import path from 'node:path'
import { fileURLToPath } from 'node:url'

const MiB = 1024 * 1024
const helper = fileURLToPath(new URL('./render-cycles.py', import.meta.url))
const usage = 'node scripts/render-blender.mjs ESCENA.traca-render.json SORTIDA.png [--blender EXE] [--textures CARPETA]\nPer a diverses vistes, SORTIDA és una carpeta existent.'

async function blenderPath(selected) {
  const relative = ['Blender.app', 'Contents', 'MacOS', 'Blender']
  const names = [path.join('/Applications', ...relative), path.join(homedir(), 'Applications', ...relative)]
  if (process.platform === 'win32') {
    for (const root of [process.env.ProgramFiles, process.env.LOCALAPPDATA]) {
      if (!root) continue
      const folder = path.join(root, 'Blender Foundation')
      for (const name of (await readdir(folder).catch(()=>[])).sort((a,b)=>b.localeCompare(a,undefined,{numeric:true}))) {
        if (/^Blender [\d.]+$/.test(name)) names.push(path.join(folder,name,'blender.exe'))
      }
    }
  }
  for (const dir of (process.env.PATH || '').split(path.delimiter).filter(path.isAbsolute)) {
    names.push(path.join(dir, process.platform === 'win32' ? 'blender.exe' : 'blender'))
  }
  for (const name of selected ? [path.resolve(selected)] : names) {
    try {
      await access(name, constants.X_OK)
      if ((await stat(name)).isFile()) return await realpath(name)
    } catch {}
  }
  throw Error('No s’ha trobat Blender. Instal·la Blender 4.5 o posterior i indica’n l’executable amb --blender si cal.')
}

async function boundedFile(name,max) {
  const file=await open(name,constants.O_RDONLY | constants.O_NONBLOCK)
  try {
    const meta=await file.stat(), {size}=meta
    if (!meta.isFile() || size>max) throw Error('El fitxer no és regular o supera la mida permesa: '+path.basename(name))
    const b=Buffer.alloc(size)
    for (let offset=0;offset<size;) {
      const {bytesRead}=await file.read(b,offset,size-offset,offset)
      if (!bytesRead) throw Error('El fitxer ha canviat mentre es llegia.')
      offset+=bytesRead
    }
    return b
  }finally{await file.close()}
}
const vector = (v, n)=>Array.isArray(v) && v.length===n && v.every(Number.isFinite)
const camera = v=>v && ['eye','target','up'].every(k=>vector(v[k],3)) && (!v.shift || vector(v.shift,2))
  && typeof v.perspective==='boolean' && Number.isFinite(v.span) && v.span>0 && Number.isFinite(v.fov)

async function materialize(source, folder) {
  const packet = JSON.parse((await boundedFile(source,180*MiB)).toString('utf8'))
  if (packet?.format!=='traca.cycles.v1') throw Error('Tria un fitxer d’escena exportat amb Traça CAD.')
  const {scene, jobs} = packet
  if (!scene || !camera(scene.camera) || !Array.isArray(scene.objects) || !scene.objects.length ||
    !Array.isArray(scene.lights) || !scene.settings || !vector(scene.center,3) ||
    !Number.isFinite(scene.size) || scene.size<=0) throw Error('L’escena és incompleta: comprova la càmera i la geometria.')
  if (scene.customMappingDocument || scene.objects.some(v=>Object.keys(v?.material?.customMeshChannels || {}).length))
    throw Error('L’escena requereix canals de textura del nucli natiu de Traça.')
  if (jobs!==undefined && (!Array.isArray(jobs) || !jobs.length || jobs.length>10000))
    throw Error('El nombre de vistes a renderitzar no és vàlid.')
  for (const job of jobs || []) {
    if (!job || !camera(job.camera)) throw Error('Una vista no conté una càmera vàlida.')
    if (job.sun && (job.sun.type!=='SUN' || scene.lights.at(-1)?.type!=='SUN'))
      throw Error('Falta el sol del fotograma.')
  }

  const dir = folder ? await realpath(folder) : undefined
  const allowed = /\.(png|jpe?g|tiff?|bmp|exr|hdr|tga|webp)$/i
  const textures = Object.create(null)
  let encodedSize=0
  for (const [key,entry] of Object.entries(scene.textures || {})) {
    if (typeof entry?.data==='string') textures[key]={data:entry.data}
    else {
      const name = typeof entry?.local==='string' ? entry.local.split(/[\\/]/).at(-1) : ''
      if (!dir || !name || !allowed.test(name) || /[:\x00]/.test(name))
        throw Error('Falta una textura externa: '+(name || '(nom invàlid)')+'. Indica --textures CARPETA.')
      const file = await realpath(path.join(dir,name)).catch(()=>null)
      const relative = file && path.relative(dir,file)
      if (!relative || relative.startsWith('..'+path.sep) || relative==='..' || path.isAbsolute(relative))
        throw Error('No s’ha trobat una textura dins la carpeta autoritzada: '+name)
      textures[key] = {data:(await boundedFile(file,24*MiB)).toString('base64')}
    }
    encodedSize+=textures[key].data.length
    if (encodedSize>180*MiB) throw Error('Les textures superen els 180 MiB.')
  }
  scene.textures=textures
  return {scene,jobs}
}

export async function planLocalRender(source, output, folder) {
  const {scene,jobs}=await materialize(source,folder)
  if (!jobs) {
    if (!/\.png$/i.test(output)) throw Error('El fitxer de sortida ha d’acabar en .png.')
    return {scene,entries:[{file:path.resolve(output)}]}
  }
  const dir=await realpath(output)
  if (!(await stat(dir)).isDirectory()) throw Error('Tria una carpeta de sortida existent.')
  const seen=new Set()
  const entries=jobs.map(job=>{
    const name=job.name
    if (typeof name!=='string' || name.trim()!==name || !name || name.length>150 ||
      /[<>:"\/\\|?*\p{Cc}.]$/u.test(name) || /[<>:"\/\\|?*\p{Cc}]/u.test(name) ||
      /^(CON|PRN|AUX|NUL|COM[1-9]|LPT[1-9])(?:\.|$)/i.test(name))
      throw Error('Hi ha una vista amb un nom de sortida invàlid.')
    const key=name.normalize('NFC').toLowerCase()
    if (seen.has(key)) throw Error('Dues vistes tenen el mateix nom de sortida.')
    seen.add(key)
    return {file:path.join(dir,name+'.png'),camera:job.camera,sun:job.sun}
  })
  return {scene,entries}
}

async function run(blender, sandbox, scene, output) {
  const input=path.join(sandbox,'scene.json'), png=path.join(sandbox,'render.png')
  const serialized=JSON.stringify(scene)
  if (Buffer.byteLength(serialized)>180*MiB) throw Error('L’escena amb les textures supera els 180 MiB.')
  await writeFile(input,serialized,{flag:'wx',mode:0o600})
  const preserve = new Set(['HOME','USER','PATH','LOGNAME','LANG','LC_ALL','LC_CTYPE','SYSTEMROOT','WINDIR','USERPROFILE','PROGRAMFILES','LOCALAPPDATA','APPDATA','DISPLAY','WAYLAND_DISPLAY'])
  const env = Object.fromEntries(Object.entries(process.env).filter(([k])=>preserve.has(k.toUpperCase())))
  for (const k of ['TMPDIR','TMP','TEMP','XDG_CACHE_HOME','BLENDER_USER_RESOURCES','BLENDER_USER_CONFIG','BLENDER_USER_SCRIPTS','BLENDER_USER_EXTENSIONS','BLENDER_USER_DATAFILES']) env[k]=sandbox
  env.PYTHONDONTWRITEBYTECODE='1'
  await new Promise((resolve,reject)=>{
    const child=spawn(blender,['--background','--factory-startup','--disable-autoexec','--offline-mode','--threads','4','--python-exit-code','2','--python',helper,'--',input,png],{cwd:sandbox,env,stdio:'inherit'})
    child.once('error',reject)
    child.once('close',(code,signal)=>code===0 ? resolve() : reject(Error('Blender ha acabat amb '+(signal || 'el codi '+code)+'.')))
  })
  const file=await open(png,'r')
  try {
    const signature=Buffer.alloc(8)
    await file.read(signature,0,8,0)
    if (!signature.equals(Buffer.from([137,80,78,71,13,10,26,10]))) throw Error('Blender no ha produït un PNG vàlid.')
  } finally {await file.close()}
  await copyFile(png,output,constants.COPYFILE_EXCL)
}

async function main(args) {
  if (args.length===1 && args[0]==='--help') {console.log(usage);return}
  const [source,output,...flags]=args
  if (!source || !output || flags.length%2) throw Error(usage)
  const opts=new Map()
  for (let i=0;i<flags.length;i+=2) {
    if (!['--blender','--textures'].includes(flags[i]) || opts.has(flags[i])) throw Error(usage)
    opts.set(flags[i],flags[i+1])
  }
  const {scene,entries}=await planLocalRender(source,output,opts.get('--textures'))
  for (const {file} of entries) {
    const result=await lstat(file).then(()=>true,e=>{if(e.code==='ENOENT') return false;throw e})
    if (result) throw Error('Ja existeix el fitxer de sortida: '+file)
  }
  const blender=await blenderPath(opts.get('--blender'))
  for (const {file,camera,sun} of entries) {
    console.log('Iniciant Blender per a '+path.basename(file)+'… La primera arrencada pot trigar.')
    const sandbox=await mkdtemp(path.join(tmpdir(),'traca-cycles-'))
    try {
      const frame=camera ? {...scene,camera} : scene
      if (sun) frame.lights=[...scene.lights.slice(0,-1),sun]
      await run(blender,sandbox,frame,file)
      console.log('PNG desat: '+file)
    } finally {await rm(sandbox,{recursive:true,force:true})}
  }
}

if (process.argv[1] && fileURLToPath(import.meta.url)===path.resolve(process.argv[1])) {
  main(process.argv.slice(2)).catch(e=>{ console.error(e.message); process.exitCode=1 })
}
