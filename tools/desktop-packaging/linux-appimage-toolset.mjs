import {createHash} from 'node:crypto'
import {execFileSync, spawnSync} from 'node:child_process'
import {mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync} from 'node:fs'
import {tmpdir} from 'node:os'
import {dirname, join, resolve} from 'node:path'

const url='https://github.com/electron-userland/electron-builder-binaries/releases/download/appimage-12.0.1/appimage-12.0.1.7z'
const sha256='d12ff7eb8f1d1ec4652ca5237a7fbdca33acc0c758045636feca62dc6ecb8ec4'
const allowlist={
  'runtime-x64':'24da8e0e149b7211cbfb00a545189a1101cb18d1f27d4cfc1895837d2c30bc30',
  'linux-x64/mksquashfs':'716ffd8fd6fe7137bde1d497f000204df34ebf9b4497b3cae60a9f67cdb54143',
  'linux-x64/desktop-file-validate':'8fa058a9b457149811a3134d0a4751ed656914e1f74d853fc72c762bb7d612b6',
}
function verify(bytes, digest, name) {
  if(createHash('sha256').update(bytes).digest('hex')!==digest)
    throw Error('Empremta inesperada del toolset AppImage: '+name)
}
export function prepareLinuxAppImageToolset({
  archive=process.env.TRACA_APPIMAGE_TOOLS_ARCHIVE,
  sevenZip=['7zz','7z'].find(name=>spawnSync(name,['i'],{stdio:'ignore'}).status===0),
}={}){
  if(!sevenZip)throw Error('Cal 7-Zip (7zz o 7z) per construir l’AppImage Linux.')
  const temp=mkdtempSync(join(tmpdir(),'traca-appimage-toolset-'))
  const cleanup=()=>rmSync(temp,{recursive:true,force:true})
  try {
    const input=archive?resolve(archive):join(temp,'appimage-12.0.1.7z')
    if(!archive)execFileSync('curl',['--fail','--silent','--show-error','--location',
      '--retry','2','--max-time','120','--proto','=https',url,'--output',input])
    verify(readFileSync(input),sha256,'appimage-12.0.1.7z')
    const toolset=join(temp,'tools')
    mkdirSync(join(toolset,'lib','x64'),{recursive:true})
    // Legacy electron-builder expects this directory, but none of the six old
    // platform libraries is part of Traça's AppImage; use libraries from the OS.
    for(const [name, hash] of Object.entries(allowlist)){
      const file=join(toolset,name)
      const bytes=execFileSync(sevenZip,['x','-so','--',input,name],{maxBuffer:4*1024*1024})
      verify(bytes,hash,name)
      mkdirSync(dirname(file),{recursive:true})
      writeFileSync(file,bytes,{flag:'wx',mode:0o755})
    }
    return {toolset,cleanup}
  } catch(e) {
    cleanup()
    throw e
  }
}
