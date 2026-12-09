import test from 'node:test'
import assert from 'node:assert/strict'
import { readFile } from 'node:fs/promises'
import { ExtensionRegistry } from '../src/extensions.js'
import { componentFor, outputGeometry, solveGraph, treeItems } from '../src/graph.js'
import { assertPortableInputTrees, portableLimits } from '../src/portable-graph-extension.js'
import { parseGraphJSON, stringifyGraph } from '../src/graph-json.js'
import { recoverGraphOriginal, retainGraphOriginal } from '../src/graph-original.js'

const example = async name=> JSON.parse(await readFile(new URL('../Exemples/'+name, import.meta.url), 'utf8'))
const plugin = await example('Trepant-v2.tracaext.json')
const host = await example('Prova-trepant.tgraph')
const legacy = await example('Taller.tracaext.json')
const circleOf = s => outputGeometry(host,s).find(x => x.op === 'Circle')
const copy = v=>structuredClone(v)

test('el component portable entra pel registre existent, crea geometria i es conserva després de reobrir', () => {
  const reg = new ExtensionRegistry()
  assert.equal(reg.install(JSON.stringify(plugin)), 'taller.portable')
  assert.deepEqual(reg.commands(), [])
  const installed = reg.list()[0]
  assert.equal(installed.version, 2)
  assert.equal(reg.component('taller.portable:cercle-trepant').portableGraph, true)
  const first = solveGraph(host, reg)
  assert.equal(first.errors.size, 0)
  assert.deepEqual(treeItems(first.results.get('forat')[0]), [{kind:'point', p:[12,20,0]}])
  assert.deepEqual(circleOf(first).args, [[12,20,0],3])

  const reopened = new ExtensionRegistry(reg.serialize())
  const graph = parseGraphJSON(stringifyGraph(host))
  graph.nodes.find(n=>n.id==='diametre').params.value = 8
  const solution = solveGraph(graph, reopened)
  assert.equal(solution.errors.size, 0)
  assert.deepEqual(circleOf(solution).args, [[12,20,0],4])
  assert.throws(() => reopened.install(plugin), /identitat/)
  reopened.setEnabled('taller.portable',false)
  assert.match(solveGraph(graph,reopened).errors.get('forat'), /sense implementació/)
  assert.equal(graph.nodes.length, host.nodes.length)
  assert.deepEqual(graph.links,host.links)
  reopened.setEnabled('taller.portable',true)
  assert.deepEqual(circleOf(solveGraph(graph,reopened)).args, [[12,20,0],4])
})

test('rebutja operacions i camps no portables sense instal·lar mig paquet', () => {
  for (const change of [
    p=>{p.commands=[{id:'p',steps:['Box']}]},
    p=>{p.toolbars=[{}]},
    p=>{p.components[0].graph.nodes[0].params.script='return 3'},
    p=>{p.components[0].graph.nodes.find(n=>n.id==='radi').type='expression'},
    p=>{p.components[0].graph.nodes.find(n=>n.id==='radi').type='net:fetch'},
    p=>{p.components[0].graph.nodes.find(n=>n.id==='radi').type='taller.portable:cercle-trepant'},
    p=>{p.components[0].graph.nodes.find(n=>n.id==='radi').params={references:['foobar']}},
    p=>{p.components[0].graph.nodes.find(n=>n.id==='dos').params.value=Infinity},
    p=>{p.components[0].graph.nodes[0].id='constructor'},
    p=>{p.components[0].graph.nodes[0].params=null},
    p=>{Object.defineProperty(p.components[0].graph.nodes[0], 'id', {get:()=>{throw Error('getter executat')}})},
  ]) {
    const reg = new ExtensionRegistry(), invalid = copy(plugin)
    change(invalid)
    assert.throws(()=>reg.install(invalid), /Connector paramètric V2/)
    assert.equal(reg.list().length,0)
  }
})

test('rebutja taules grans, circuits, cables conflictius, tipus incompatibles i límits d’entrada', () => {
  for(const [mutate, pattern] of [
    [p => {p.components=Array.from({length:17},()=>p.components[0])}, /entre 1 i 16/],
    [p => {p.components[0].graph.nodes=Array.from({length:65},()=>({}))}, /entre 1 i 64/],
    [p => {p.components[0].graph.links=Array.from({length:129},()=>({}))}, /entre 0 i 128/],
    [p => {p.components[0].graph.links[3].from='radi'}, /cicle/],
    [p => {p.components[0].graph.links.push({...p.components[0].graph.links[0]})}, /un sol cable/],
    [p => {p.components[0].graph.links[0].from='centre'}, /tipus del cable/],
    [p => {p.components[0].graph.links[0].out=8}, /port de sortida/],
    [p => {p.components[0].graph.links.shift()}, /Falta connectar/],
    [p => {p.components[0].graph.links[0].from='zero'}, /alimentar alguna sortida/],
  ]) {
    const invalid = copy(plugin)
    mutate(invalid)
    assert.throws(()=>new ExtensionRegistry().install(invalid),pattern)
  }

  const tree = (path,items) => ({branches:[{path,items}]})
  assert.throws(()=>assertPortableInputTrees([tree([0],Array(portableLimits.inputValues+1).fill(1))]),/Massa valors/)
  assert.throws(()=>assertPortableInputTrees([tree(Array(portableLimits.pathDepth+1).fill(0),[1])]),/camí/)
  assert.throws(()=>assertPortableInputTrees([tree([0],[{kind:'point',p:[0,0,0]}])]),/nombres finits/)
})

test('els tipus i els pressupostos V2 s’apliquen també durant el càlcul de grafs antics', () => {
  const reg = new ExtensionRegistry()
  reg.install(plugin)
  const caller = copy(host)
  const node = caller.nodes.find(n=>n.id==='forat')
  node.params.repeatSource='inexistent'
  node.params.inputNames=['alterat']
  assert.equal(componentFor(node,reg).inputs.length,3)
  assert.deepEqual(circleOf(solveGraph(caller,reg)).args, [[12,20,0],3])
  const bad = copy(caller)
  bad.nodes.find(n=>n.id==='x').params.value = portableLimits.number+1
  assert.match(solveGraph(bad,reg).errors.get('forat'),/nombres finits/)
  const work = { left:3, consume(n) { this.left -= n; if(this.left < 0)throw Error('pressupost de prova') } }
  assert.match(solveGraph(caller,reg,{work}).errors.get('forat'),/pressupost/)
})

test('el V1 i el format de graf original es mantenen independents del format portable V2', () => {
  const reg = new ExtensionRegistry()
  reg.install(legacy)
  reg.install(plugin)
  assert.equal(reg.component('taller:doble').portableGraph,undefined)
  assert.equal(reg.commands().filter(c=>c.packageId==='taller').length,1)
  const bytes=new TextEncoder().encode('<Archive name="prova"/>')
  const graph={...copy(host), importedOriginal:retainGraphOriginal(bytes,'Prova.ghx','ghx')}
  const roundTrip=parseGraphJSON(stringifyGraph(graph))
  assert.deepEqual(recoverGraphOriginal(roundTrip).bytes,bytes)
  assert.deepEqual(roundTrip.links, graph.links)
})
