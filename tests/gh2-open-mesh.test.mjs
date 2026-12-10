import test from 'node:test'
import assert from 'node:assert/strict'
import { gh2MeshFixture, ids } from './helpers/gh2-mesh.mjs'
import { encodeGrasshopper2, parseGrasshopper2 } from '../src/gh2-files.js'
import { parseGraphJSON, stringifyGraph } from '../src/graph-json.js'
import { recoverGraphOriginal } from '../src/graph-original.js'
import { solveGraph, treeItems } from '../src/graph.js'

const outputs = (solution,key) => solution.results.get(ids[key]).map(treeItems)

test('GHZ: construeix una malla amb triangle i quadrilàter i en consulta la topologia',()=>{
  const bytes=gh2MeshFixture()
  const graph=parseGrasshopper2(bytes,'Malla-prova.ghz')
  assert.deepEqual(graph.warnings,[])
  const solution=solveGraph(graph)
  assert.deepEqual([...solution.errors],[])
  const [[mesh]]=outputs(solution,'mesh')
  assert.equal(mesh.op,'PolygonMesh')
  assert.deepEqual(mesh.args[0].faces,[[0,1,2,3],[1,4,2]])
  assert.deepEqual(outputs(solution,'counts'),[[5],[2],[6]])
  assert.deepEqual(outputs(solution,'indices'),[[0],[1],[2],[3]])
  assert.deepEqual(outputs(solution,'select')[1],[{kind:'vector',v:[0,0,1]}])
  assert.deepEqual(encodeGrasshopper2(graph),bytes)
  assert.deepEqual(recoverGraphOriginal(graph).bytes,bytes)
  const triangle = solveGraph(parseGrasshopper2(gh2MeshFixture({triangle:true}),'Triangle.ghz'))
  assert.deepEqual(outputs(triangle,'indices'),[[1],[4],[2],[2]])
})

test('GHZ: no crea malla amb índexs inexistents; conserva caixes i cables desconeguts',()=>{
  const invalid=solveGraph(parseGrasshopper2(gh2MeshFixture({badFacet:true}),'Invàlid.ghz'))
  assert.match(invalid.errors.get(ids.mesh),/fora dels vèrtexs/)
  for(const [options,key] of [[{badPort:true},'mesh'],[{unknown:true},'unknown']]){
    const bytes=gh2MeshFixture(options), graph=parseGrasshopper2(bytes,'Variant.ghz')
    assert.equal(graph.nodes.find(n=>n.id===ids[key]).type,'unsupported')
    assert.ok(graph.links.some(l=>l.to===ids[key]))
    assert.deepEqual(recoverGraphOriginal(graph).bytes,bytes)
    assert.deepEqual(encodeGrasshopper2(graph),bytes)
  }
})

test('la malla pròpia conserva colors i normals per vèrtex i rebutja cardinalitats i facetes degenerades',()=>{
  const points=[[0,0,0],[1,0,0],[1,1,0]].map(p=>({kind:'point',p}))
  const normals=points.map(()=>({kind:'vector',v:[0,0,1]}))
  const colours=points.map((_,i)=>({kind:'colour',r:15*i,g:100,b:180,a:255}))
  const facets=[{kind:'gh2MeshFacet',indices:[0,1,2]}]
  const branch=items=>({branches:[{path:[0],items}]})
  const make=(vertices=points,colors=colours)=>solveGraph({
    name:'Atributs de prova',links:[],nodes:[{id:'m',type:'gh2ConstructMesh',x:0,y:0,
      params:{defaults:[vertices,facets,normals,colors].map(branch)}}],
  })
  const result=make()
  assert.deepEqual([...result.errors],[])
  const [mesh]=treeItems(result.results.get('m')[0])
  assert.deepEqual(mesh.args[0].normals,normals.map(v=>v.v))
  assert.deepEqual(mesh.args[0].colours,colours)
  assert.match(make(points,colours.slice(1)).errors.get('m'),/no coincideix/)
  assert.match(make([points[0],points[0],points[2]]).errors.get('m'),/degenerada/)
})

test('GHZ: extreu un vèrtex, els seus coincidents i les facetes a cada costat d’una costura',()=>{
  const bytes=gh2MeshFixture({vertexQueries:true,coincident:true})
  const graph=parseGrasshopper2(bytes,'Costura.ghz')
  assert.deepEqual(graph.warnings,[])
  const reopened=parseGraphJSON(stringifyGraph(graph))
  const solution=solveGraph(reopened)
  assert.deepEqual([...solution.errors],[])
  assert.deepEqual(outputs(solution,'vertex'),[[{kind:'point',p:[0,0,0]}],[],[]])
  assert.deepEqual(outputs(solution,'roommates'),[[4],[1]])
  assert.deepEqual(outputs(solution,'vertexFacets'),[[0],[1]])
  assert.deepEqual(recoverGraphOriginal(reopened).bytes,bytes)
  assert.deepEqual(encodeGrasshopper2(reopened),bytes)

  const regular=solveGraph(parseGrasshopper2(gh2MeshFixture({vertexQueries:true}),'Sense costura.ghz'))
  assert.deepEqual(outputs(regular,'roommates'),[[],[0]])
  assert.deepEqual(outputs(regular,'vertexFacets'),[[0],[]])
})
test('conserva els cables quan canvia la signatura documentada d’un component de vèrtex',()=>{
  const bytes=gh2MeshFixture({vertexQueries:true,badVertexPort:true})
  const graph=parseGrasshopper2(bytes,'Signatura diferent.ghz')
  assert.equal(graph.nodes.find(n=>n.id===ids.vertex).type,'unsupported')
  assert.ok(graph.links.some(l=>l.to===ids.vertex))
  assert.deepEqual(recoverGraphOriginal(graph).bytes,bytes)
})
test('consulta un atribut desat per vèrtex, controla índexs i conserva la branca dels coincidents',()=>{
  const data={vertices:[[0,0,0],[1,0,0],[0,1,0],[0,0,0]],faces:[[0,1,2],[3,2,1]],
    normals:[[0,0,1],[0,0,1],[0,0,1],[0,0,-1]],
    colours:[0,1,2,3].map(r=>({kind:'colour',r,g:20,b:30,a:255}))}
  const mesh={kind:'shape',op:'PolygonMesh',args:[data]}
  const run=(type, index, mode=0)=>solveGraph({links:[],nodes:[
    {id:'q',type,x:0,y:0,params:{defaults:[mesh,index],gh2Indexing:{1:mode}}},
  ]})
  const vertex=run('gh2MeshVertex',-1,2)
  assert.deepEqual(vertex.results.get('q').map(treeItems),
    [[{kind:'point',p:[0,0,0]}],[{kind:'vector',v:[0,0,-1]}],[data.colours[3]]])
  assert.match(run('gh2MeshVertex',4).errors.get('q'),/fora dels vèrtexs/)
  assert.match(run('gh2VertexFacets',0,4).errors.get('q'),/Mode/)
  const lists=run('gh2VertexRoommates',{branches:[{path:[2,5],items:[0,2,3]}]})
  assert.deepEqual(lists.results.get('q')[0].branches,[
    {path:[2,5,0],items:[3]},{path:[2,5,1],items:[]},{path:[2,5,2],items:[0]},
  ])
})
