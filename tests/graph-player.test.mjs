import test from 'node:test'
import assert from 'node:assert/strict'
import { prepareGraphPlayer, readGraphPlayer, playerFileLimit } from '../src/graph-player.js'
import { binaryGHArchive } from '../src/gh-archive-encode.js'
import { encodeGrasshopper2 } from '../src/gh2-files.js'
import { gh2MeshFixture, ids } from './helpers/gh2-mesh.mjs'
import { asFile, readyGraph } from './helpers/graph-player.mjs'

test('el reproductor carrega el graf propi, mostra controls i resol sense modificar la font',async()=>{
  const bytes=asFile(), snapshot=Uint8Array.from(bytes)
  const p=await readGraphPlayer(bytes,'Cercle.tgraph')
  assert.deepEqual(p.controls.map(({label,value})=>[label,value]),[['Radi del cercle',8]])
  assert.equal(p.outputs.length,1)
  assert.equal(p.run().geometry[0].args[1],8)
  const result=p.run(new Map([['radius',13]]))
  assert.equal(result.geometry[0].args[1],13)
  assert.deepEqual(result.results[0].preview,['Circle'])
  assert.deepEqual(bytes,snapshot)
  assert.equal(p.run().geometry[0].args[1],8)
  for(const value of [21,0,1.25,NaN])assert.throws(()=>p.run(new Map([['radius',value]])),/Revisa el valor/)
})

test('es resolen GHZ sintètics amb paràmetres i una malla, sense Rhino ni complements',async()=>{
  const {format,version,...graph}=readyGraph
  const p=await readGraphPlayer(encodeGrasshopper2(graph),'Cercle.ghz')
  assert.equal(p.controls[0].label,'Radi del cercle')
  assert.equal(p.run().geometry[0].args[1],8)
  const mesh=await readGraphPlayer(gh2MeshFixture(),'Malla.ghz')
  assert.ok(mesh.run().results.some(r=>r.preview[0]==='6'))
  await assert.rejects(readGraphPlayer(gh2MeshFixture({unknown:true}),'Desconegut.ghz'),/avisos|no admès/)
})

test('el reproductor carrega les consultes de vèrtex i actualitza la malla sense editar el GHZ',async()=>{
  const bytes=gh2MeshFixture({vertexQueries:true,coincident:true}), original=Uint8Array.from(bytes)
  const p=await readGraphPlayer(bytes,'Costura.ghz')
  const result=p.run()
  assert.ok(result.results.some(r=>r.id===ids.roommates && r.out===0 && r.preview.includes('4')))
  const index=p.controls.find(c=>c.id===ids.queryIndex)
  assert.ok(index)
  const other=p.run(new Map([[index.id,3]]))
  assert.ok(other.results.some(r=>r.id===ids.roommates && r.out===1 && r.preview.includes('0')))
  assert.deepEqual(bytes,original)
})

test('el lector GH binari admet un control sintètic de Grasshopper 1',async()=>{
  const c=(name,items=[],chunks=[],index=-1)=>({name,items,chunks,index})
  const f=(name,type,value)=>({name,type,value,index:-1})
  const slider=c('Slider',[f('Digits',3,0),f('Interval',3,1),f('Min',6,1),f('Max',6,10),f('Value',6,3)])
  const container=c('Container',[
    f('Name',10,'Number Slider'),f('NickName',10,'Pas'),
    f('InstanceGuid',9,'1f65ea7b-8a08-40d1-84e1-d2432519c001'),f('SourceCount',3,0),
  ],[slider])
  const object=c('Object',[f('Name',10,'Number Slider'),f('GUID',9,'57da07bd-ecab-415d-9d86-af36d7073abc')],[container],0)
  const file=binaryGHArchive(c('Root',[],[c('Definition',[],[
    c('DefinitionProperties',[f('Name',10,'Pas binari propi')]),
    c('DefinitionObjects',[f('ObjectCount',3,1)],[object]),
  ])]))
  const p=await readGraphPlayer(file,'Prova.gh')
  assert.equal(p.controls[0].label,'Pas')
  assert.deepEqual(p.run(new Map([[p.controls[0].id,7]])).results[0].preview,['7'])
})

test('fitxers no admesos, opcions actives, tipus extensos, dependències i cicles no es calculen',async()=>{
  await assert.rejects(readGraphPlayer(asFile(),'Fals.exe'),/Tria un fitxer/)
  await assert.rejects(readGraphPlayer(new Uint8Array(playerFileLimit+1),'Gran.tgraph'),/4 MiB/)
  await assert.rejects(readGraphPlayer(asFile({...readyGraph,version:2}),'Futur.tgraph'),/Versió/)
  const single=(type,params={},links=[])=>({nodes:[{id:'one',type,params,x:0,y:0}],links})
  for(const type of ['unsupported','goldGetGeometry','gh2Cluster','expression','python','gh2DataFromFile','portable:foreign'])
    assert.throws(()=>prepareGraphPlayer(single(type)),/Bloc no admès/)
  for(const props of [{definition:{}},{portOptions:{0:{expression:'x+1'}}},{references:['other-file']},{sliderExpression:'2*x'}])
    assert.throws(()=>prepareGraphPlayer(single('number',props)),/Opcions no admeses/)
  assert.throws(()=>prepareGraphPlayer(single('pointParam',{defaults:[{kind:'shape',op:'Native',args:['data'] }]})),/només admet valors literals/)
  assert.throws(()=>prepareGraphPlayer(single('relay',{},[{from:'one',to:'one',out:0,input:0}])),/cicles/)
  assert.throws(()=>prepareGraphPlayer(single('relay',{},[{from:'one',to:'one',out:1,input:0}])),/Cable a un port/)
})

test('un resultat invàlid no ofereix ni tan sols geometria parcial',()=>{
  const broken=structuredClone(readyGraph)
  broken.nodes[0].params.min=0
  broken.nodes[0].params.value=0
  const p=prepareGraphPlayer(broken)
  assert.throws(()=>p.run(),/Cercle final · La magnitud/)
})
