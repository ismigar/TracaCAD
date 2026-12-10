import { child, children, encodeRoot, field, item, pack, parseRoot, unpack } from '../../src/gh2-archive.js'
import { encodeGrasshopper2 } from '../../src/gh2-files.js'

const makeId = (n) => '7d515fc1-3cc2-4aff-83e4-' + String(n).padStart(12, '0')
const keys = ['zero','one','two','three','four','p0','p1','p2','p3','p4','triangle','quad','mesh','counts','select','indices','unknown','vertex','roommates','vertexFacets','queryIndex']
export const ids = Object.fromEntries(keys.map((key,i) => [key,makeId(i+1)]))
const specs = {
  triangle: ['00000000-b225-4ed6-9ad0-cb2b5ce95b54', [['First Index'],['Second Index'],['Third Index'],['Fourth Index']], [['Facet']]],
  quad: ['00000000-b225-4ed6-9ad0-cb2b5ce95b54', [['First Index'],['Second Index'],['Third Index'],['Fourth Index']], [['Facet']]],
  mesh: ['00000000-36c5-48d6-8c50-9f204a0da577', [['Vertices',1],['Facets',1],['Normals',1],['Colours',1]], [['Mesh']]],
  counts: ['00000000-9061-4517-ae25-d44891f88351', [['Mesh']], [['Vertex Count'],['Facet Count'],['Edge Count']]],
  select: ['00000000-1d6f-45d3-b7d4-ee4e25f83f6e', [['Mesh'],['Facet Index']], [['Facet'],['Facet Normal']]],
  indices: ['00000000-ae75-4caf-bbb3-dd6763f96f2a', [['Facet']], [['First Index'],['Second Index'],['Third Index'],['Fourth Index']]],
  vertex: ['00000000-b8c0-4cd2-87cf-d21e27937897', [['Mesh'],['Vertex Index']], [['Vertex Point'],['Vertex Normal'],['Vertex Colour']]],
  roommates: ['00000000-6d2b-410d-a583-a0e93be0ddba', [['Mesh'],['Vertex Index']], [['Roommate Indices',1],['Roommate Count']]],
  vertexFacets: ['00000000-8dbc-42a8-98ac-d9a2c4ba1eb2', [['Mesh'],['Vertex Index']], [['Direct Facets',1],['Indirect Facets',1]]],
  unknown: [makeId(999), [['Mesh']], [['Mesh']]],
}

export function gh2MeshFixture({badFacet=false,badPort=false,unknown=false,triangle=false,vertexQueries=false,badVertexPort=false,coincident=false}={}) {
  const vertexKeys=['vertex','roommates','vertexFacets']
  const keysIn = keys.filter(key=>(key!=='unknown'||unknown) && (!vertexKeys.includes(key)&&key!=='queryIndex'||vertexQueries))
  const coordinates = [[0,0,0],[1,0,0],[1,1,0],[0,1,0],[2,1,0]]
  if(coincident) coordinates[4]=[...coordinates[0]]
  const {entries} = unpack(encodeGrasshopper2({ name:'Malla-prova', links:[], nodes:keysIn.map((key,i)=>({
    id:ids[key], x:100+(i%5)*170, y:100+Math.floor(i/5)*110,
    type:i<5||key==='queryIndex'?'integer':i<10?'pointParam':'pointXYZ',
    params:key==='queryIndex'?{value:0}:i<5?{value:i}:i<10?{defaults:[{kind:'point',p:coordinates[i-5]}]}:{},
  })) }))
  const root = parseRoot(entries['Document.root'])
  const byId = new Map(children(child(root,'Objects'),'blob').map(b => [item(child(b,'obj'),'id'), b]))
  const set = (record,key,type,value) => {
    record.items = record.items.filter(v => v.name !== key)
    record.items.push(field(key,type,value))
  }
  const input = new Map(), output = new Map()
  let next = 100
  for (const key of keysIn) {
    const blob = byId.get(ids[key]), obj = child(blob,'obj')
    const spec = specs[key]
    if (!spec) {output.set(key,[obj]); continue}
    const [identifier, ins, outs] = spec
    set(blob,'name',16384,`Synthetic.Mesh.${key}`)
    set(obj,'__ioid',128,identifier)
    const side = (name, spec) => {
      const group = child(child(obj,'Parameters'),name)
      const seed = children(group,'i')[0]
      group.children = spec.map(([label,access=0],i) => {
        const port = { ...structuredClone(seed), index:i }
        const labelOnDisk = badVertexPort && key === 'vertex' && name === 'out' && i === 1
          ? 'Unexpected Normal' : label
        set(child(port,'Nomen'),'Name',16384,labelOnDisk)
        set(port,'Access',4,badPort && key==='mesh'&&i===0?0:access)
        set(port,'id',128,makeId(++next))
        if(name==='in' && (['quad','triangle'].includes(key) && i===3 || key==='mesh'&&i>=2))
          set(port,'Requirement',4,2)
        port.children = port.children.filter(p => p.name !== 'PersistentData')
        return port
      })
      set(group,'n',4,spec.length)
      return group.children
    }
    input.set(key,side('in',ins))
    output.set(key,side('out',outs))
  }
  const connect = (a,b,i) => {
    const out=output.get(a)[0], into=input.get(b)[i??0]
    const group = child(into,'Inputs')
    set(group,'Ids',-128,[...(item(group,'Ids')??[]),item(out,'id')])
    const reverse = child(out,'Outputs')
    set(reverse,'Ids',-128,[...(item(reverse,'Ids')??[]),item(into,'id')])
  }
  ;['one','four','two'].forEach((key,i)=>connect(key,'triangle',i))
  ;['zero','one','two',badFacet?'four':'three'].forEach((key,i)=>connect(key,'quad',i))
  for(let i=0;i<5;i++) if (!badFacet || i!==4) connect('p'+i,'mesh',0)
  connect('quad','mesh',1)
  if(!badFacet)connect('triangle','mesh',1)
  connect('mesh','counts')
  connect('mesh','select')
  connect(triangle?'one':'zero','select',1)
  connect('select','indices')
  if(unknown)connect('mesh','unknown')
  if(vertexQueries) for(const key of vertexKeys) {
    connect('mesh',key)
    connect('queryIndex',key,1)
  }
  entries['Document.root']=encodeRoot(root)
  return pack(entries)
}
