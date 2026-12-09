import test from 'node:test'
import assert from 'node:assert/strict'
import { child, children, encodeRoot, field, item, pack, parseRoot, unpack } from '../src/gh2-archive.js'
import { encodeGrasshopper2, parseGrasshopper2 } from '../src/gh2-files.js'
import { recoverGraphOriginal } from '../src/graph-original.js'
import { solveGraph, treeItems } from '../src/graph.js'

const ids = Object.fromEntries(['a','b','c','cut','first','filter','reverse','pick','point'].map((key,i) =>
  [key, 'ab998500-2609-4c51-942a-10000000000' + (i + 1)]))
const link = (a, b, input = 0) => ({from: ids[a], out: 0, to: ids[b], input})
const typeIds = {
  filter: '00000000-1790-4c5e-b073-86e3c88b37c9',
  reverse: '00000000-ef5a-4d61-b822-84bfbe046f5b',
  pick: '00000000-93db-4e9b-b58d-69a782fba1fd',
}

function fixture({ cut = 1, mode = 0, wrong = '' } = {}) {
  const links = [link('a','filter'), link('b','filter'), link('c','filter'), link('cut','filter',1),
    link('filter','reverse'), link('reverse','pick'), link('first','pick',1), link('pick','point')]
  const node = (key,type,params) => ({ id: ids[key], type, x: 10, y: 10, params })
  const {entries} = unpack(encodeGrasshopper2({ name:'Punts d’una peça', links, nodes:[
    node('a','number',{value:12}), node('b','number',{value:25}), node('c','number',{value:38}),
    node('cut','integer',{value:cut}), node('first','integer',{value:0}),
    node('filter','line',{}), node('reverse','line',{}), node('pick','line',{}), node('point','pointXYZ',{}),
  ] }))
  const root = parseRoot(entries['Document.root'])
  const byId = new Map(children(child(root,'Objects'),'blob').map(b => [item(child(b,'obj'),'id'), b]))
  const set = (record,key,type,value) => {
    record.items = record.items.filter(v => v.name !== key)
    record.items.push(field(key,type,value))
  }
  const rewrite = (key, ins, outs) => {
    const blob = byId.get(ids[key]), obj = child(blob,'obj')
    // Synthetic archive; only the public identifiers, labels and access are modelled.
    set(blob,'name',16384,`ExampleDocument.Data.${key}`)
    set(obj,'__ioid',128,wrong === 'identity' && key === 'pick' ? ids.pick : typeIds[key])
    const side = (name, spec) => {
      const group = child(child(obj,'Parameters'),name)
      const current = children(group,'i')
      if (spec.length > current.length) group.children.push({
        ...structuredClone(current[0]), index:1,
      })
      const ports = children(group,'i')
      group.children = group.children.filter(p => p.name !== 'i' || p.index < spec.length)
      set(group,'n',4,spec.length)
      return spec.map(([label,access],i) => {
        const port = ports[i]
        set(child(port,'Nomen'),'Name',16384,label)
        set(port,'Access',4,access)
        port.children = port.children.filter(p => p.name !== 'PersistentData')
        if (name === 'out' && i === 1) {
          set(port,'id',128,'ab998500-2609-4c51-942a-200000000001')
          set(child(port,'Outputs'),'Ids',-128,[])
        }
        return port
      })
    }
    const inputs = side('in',ins)
    side('out',outs)
    if (key === 'filter') {
      set(inputs[1],'IsIndex',1,true)
      set(inputs[1],'Indexing',4,mode)
    }
    if (wrong === 'access' && key === 'pick') set(inputs[0],'Access',4,0)
  }
  rewrite('filter',[['List',1],['Indices',1]],[['Culled List',1],['Culling Pattern',1]])
  rewrite('reverse',[['List',1]],[['Result',1]])
  rewrite('pick',[['List',1],['Index',0]],[['Item',0]])
  entries['Document.root'] = encodeRoot(root)
  return { bytes: pack(entries), links }
}
test('GHZ: filtra, inverteix i selecciona un element que mou un punt de la peça', () => {
  const {bytes,links} = fixture()
  const graph = parseGrasshopper2(bytes,'Punts.ghz')
  assert.deepEqual(graph.links,links)
  const result = solveGraph(graph)
  assert.deepEqual([...result.errors],[])
  const value = (key,port=0) => treeItems(result.results.get(ids[key])[port])
  assert.deepEqual(value('filter'),[12,38])
  assert.deepEqual(value('filter',1),[false,true,false])
  assert.deepEqual(value('reverse'),[38,12])
  assert.deepEqual(value('point'),[{kind:'point',p:[38,0,0]}])
  assert.deepEqual(recoverGraphOriginal(graph).bytes,bytes)
  assert.deepEqual(encodeGrasshopper2(graph),bytes)
})
test('GHZ: els modes explícits es respecten; els índexs invàlids no canvien la peça', () => {
  const loop = parseGrasshopper2(fixture({cut:-1,mode:2}).bytes,'Cíclic.ghz')
  const computed = solveGraph(loop)
  assert.deepEqual([...computed.errors],[])
  assert.deepEqual(treeItems(computed.results.get(ids.point)[0]),[{kind:'point',p:[25,0,0]}])
  const strict = parseGrasshopper2(fixture({cut:-1}).bytes,'Estricte.ghz')
  const failed = solveGraph(strict)
  assert.match(failed.errors.get(ids.filter),/fora de la llista/)
  assert.deepEqual(treeItems(failed.results.get(ids.point)?.[0]),[])
})
test('GHZ: els modes, les identitats i els ports desconeguts es conserven sense calcular', () => {
  for (const [options,key,warning] of [
    [{mode:19},'filter','indexació'],
    [{wrong:'access'},'pick','signatura'],
    [{wrong:'identity'},'pick','sense executor'],
  ]) {
    const {bytes,links} = fixture(options)
    const graph = parseGrasshopper2(bytes,'Variant.ghz')
    assert.equal(graph.nodes.find(n=>n.id===ids[key]).type,'unsupported')
    assert.ok(graph.warnings.some(w=>w.includes(warning)))
    assert.deepEqual(graph.links,links)
    assert.deepEqual(recoverGraphOriginal(graph).bytes,bytes)
  }
})
