import {build} from 'esbuild'
import { createHash } from 'node:crypto'
import { readFile } from 'node:fs/promises'
import {fileURLToPath} from 'node:url'
import {parseArgs} from 'node:util'
const {values}=parseArgs({options:{'report-only':{type:'boolean'}}})
const root=fileURLToPath(new URL('../',import.meta.url))
const {metafile}=await build({
  absWorkingDir:root, entryPoints:['src/app.js'], outfile:'app.js',
  write:false, bundle:true, minify:true, legalComments:'inline',
  target:'safari16.4', define:{'import.meta.url':'"file:///traca-offline/"'},
  external:['node:*'], metafile:true,
})
const output=Object.values(metafile.outputs).find(item=>item.entryPoint==='src/app.js')
if(!output)throw Error('No s’ha pogut inspeccionar la compilació real de Traça.')
const rows=Object.entries(output.inputs)
const groups=[
  ['Adaptadors i taules GH1 pendents de procedència',
    /^src\/compiled-(gh\.js|cil\.js|(?:arithmetic|list|math)-catalog\.json|math-release\.json)$/],
  ['Localització i calendaris a regenerar o documentar',
    /^src\/compiled-(calendar-tables|format-locales|text-locales)\.json$/],
  ['Mapes de compatibilitat GH2 pendents de prova per component',
    /^src\/gh2-(?:.*-)?catalog\.js$/],
]
const blocked=groups.flatMap(([label,filter])=>{
  const inputs=rows.filter(([name,s])=>filter.test(name)&&s.bytesInOutput>0)
  return inputs.length?[{label,bytes:inputs.reduce((n,[,s])=>n+s.bytesInOutput,0),files:inputs.map(([f])=>f)}]:[]
})
// OEIS is emitted outside esbuild. Check the exact adapted dataset and the
// attribution that goes with it, independently from the JavaScript audit.
const oeis=async name=>readFile(new URL('../'+name,import.meta.url))
let oeisVerified=false
try {
  const recipe=JSON.parse(await oeis('src/data/oeis-provenance.json'))
  const sha=createHash('sha256').update(await oeis('src/data/oeis.json')).digest('hex')
  const notice=(await oeis('licenses/OEIS.txt')).toString('utf8')
  await oeis('scripts/prepare-oeis.py')
  oeisVerified=recipe.license==='CC-BY-SA-4.0' && sha===recipe.outputSha256 &&
    notice.includes(sha) && notice.includes('https://oeis.org/wiki/The_OEIS_End-User_License_Agreement')
}catch(error){
  if(error.code!=='ENOENT')throw error
}
if(!oeisVerified)blocked.push({label:'La còpia d’OEIS no concorda amb la procedència documentada',files:['src/data/oeis.json']})
console.log(JSON.stringify({entry:'src/app.js',catalogsClear:blocked.length===0,publicationApproved:false,oeisVerified,review:blocked},null,2))
if(blocked.length && !values['report-only'])process.exitCode=1
