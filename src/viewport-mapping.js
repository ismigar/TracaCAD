import {BufferAttribute, Matrix3, Matrix4, Triangle, Vector3} from 'three'
import {getKernel} from './interop-3dm9.js'
import {documentBytesArchive} from './cad-native17.js'
import {usesProjection, worldUVFrame} from './render-scene.js'
import {resolveNativeTextures, textureMappingChannels} from './render-textures.js'
import {closestTriangle, rayHits, triangleTree} from './cad-spatial-query.js'
import {owned} from './model.js'
import {curvedMappingUV,customPrimitiveProjection} from './native-texture-mapping.js'

const matrix = xform => new Matrix4().set(...Array.from({length:16},(_,i)=>xform['M'+(i>>2)+(i%4)]))
const attribute = number => 'tracaChannel'+number

function planeProjector(kernel,mapping,inverse) {
  // Closest-point planar projection, including the mapping's UVW transform, is affine.
  const values=[[0,0,0],[1,0,0],[0,1,0],[0,0,1]].map(coordinates=>{
    const p=new Vector3(...coordinates).applyMatrix4(inverse)
    const [side,uv]=mapping.evaluate(new kernel.Point3d(p.x,p.y,p.z),new kernel.Vector3d(0,0,1))
    return side ? [uv.X,uv.Y] : null
  })
  if (values.some(value=>!value || !value.every(Number.isFinite))) return null
  const [origin,...basis]=values
  return p=>origin.map((value,i)=>value+basis.reduce((sum,b,j)=>sum+p[j]*(b[i]-value),0))
}

function meshProjector(source,local,uvw,normalTransform) {
  const point=new Vector3(), weights=new Vector3(), result=new Vector3(), direction=new Vector3()
  function rayHit(origin,normal) {
    const vector=direction.fromArray(normal).applyMatrix3(normalTransform).normalize()
    if (!vector.lengthSq()) return null
    // Rhino uses the first face in the mesh intersection result rather than the nearest face.
    let hits=rayHits(source.tree,origin,vector.toArray())
    if (!hits.length) hits=rayHits(source.tree,origin,vector.negate().toArray())
    return hits.reduce((first,hit)=>!first || hit.face<first.face ? hit : first,null)
  }
  return (coordinates,normal)=>{
    point.fromArray(coordinates).applyMatrix4(local)
    const origin=point.toArray()
    const nearest=(normalTransform && normal && rayHit(origin,normal)) || closestTriangle(source.tree,origin)
    if (!nearest) return null
    const face=nearest.triangle
    face.three ??= new Triangle(...face.p.map(p=>new Vector3(...p)))
    face.three.getBarycoord(point.fromArray(nearest.p),weights)
    const blend=axis=>face.ids.reduce((value,id,i)=>value+weights.getComponent(i)*source.uv[id][axis],0)
    result.set(blend(0),blend(1),0).applyMatrix4(uvw)
    return [result.x,result.y]
  }
}

function mappingMesh(source) {
  const position=source.vertices.flat(), points=source.vertices.map(p=>new Vector3(...p)), index=[], triangleFaces=[]
  for (const [faceIndex,face] of source.faces.entries()) {
    const [a,b,c,d]=face
    if (face.length===3) index.push(a,b,c)
    else if (points[a].distanceToSquared(points[c])<=points[b].distanceToSquared(points[d])) index.push(a,b,c,a,c,d)
    else index.push(a,b,d,b,c,d)
    triangleFaces.push(faceIndex)
    if (face.length===4) triangleFaces.push(faceIndex)
  }
  return {tree:triangleTree({meshes:[{position,index,triangleFaces}]}),uv:source.uv}
}

function makePerCorner(geometry) {
  if (!geometry.index) return
  const expanded=geometry.toNonIndexed()
  geometry.dispose()
  geometry.setIndex(null)
  for (const [name,value] of Object.entries(expanded.attributes)) geometry.setAttribute(name,value)
}

export function viewportMapping(redraw, bridge=request=>globalThis.webkit?.messageHandlers?.geometryKernel?.postMessage(request)) {
  let state={objects:new Map(), sources:new Map()}, loaded, loading
  function reset() {
    if (state.table) state.archive.delete.call(state.table)
    state.archive?.delete()
    state={objects:new Map(), sources:new Map()}
  }
  function ensureKernel(model) {
    const kernel=model.subdKernel || loaded
    if (kernel || loaded===null) return kernel || null
    loading ??= getKernel().then(value=>{loaded=value},()=>{loaded=null}).then(redraw)
    return undefined
  }
  function sourceFor(id) {
    if (!state.sources.has(id)) {
      const owner=state
      state.sources.set(id,{})
      Promise.resolve().then(()=>bridge({operation:'read-custom-meshes',ids:[id],geometry:owner.payload ??= documentBytesArchive(owner.bytes)}))
        .then(sources=>sources?.[0] ? mappingMesh(sources[0]) : null)
        .then(source=>{if (state===owner) {owner.sources.set(id,{source});redraw()}},
          ()=>{if (state===owner) {owner.sources.set(id,{source:null});redraw()}})
    }
    return state.sources.get(id).source
  }
  function describe(model,finish,id) {
    const maps=new Map(), frames={}
    if (!id || !Object.keys(finish.textures || {}).length) return {textures:finish.textures,maps,frames}
    const kernel=ensureKernel(model)
    if (kernel===undefined) return null
    if (!kernel) return {textures:finish.textures,maps,frames}
    const cached=state.objects.get(id)
    if (cached?.finish===finish) return cached.result
    state.archive ??= kernel.File3dm.fromByteArray(state.bytes ??= model.bytes())
    if (!state.archive) return {textures:finish.textures,maps,frames}
    state.table ??= state.archive.objects
    const object=state.table.findId(id)
    const textures=resolveNativeTextures(kernel,state.archive,finish)
    const result={textures,maps,frames}
    if (object) {
      try {
        const specs=Object.values(textures)
        for (const mode of ['world','world-box']) {
          if (specs.some(spec=>usesProjection(spec,mode))) frames[mode]=worldUVFrame(kernel,object,mode==='world-box')
        }
        for (const number of textureMappingChannels(textures).keys()) {
          const [mapping,transform]=object.getTextureMapping(number)
          if (!mapping) continue
          try {
            const type=mapping.mappingType.value, projection=mapping.projection.value, uvw=matrix(mapping.uvwTransform)
            const inverse=matrix(transform)
            if (!inverse.determinant()) continue
            inverse.invert()
            if (type===2 && projection!==2) {
              const evaluate=planeProjector(kernel,mapping,inverse)
              if (evaluate) maps.set(number,{evaluate})
            }
            if ([3,4,5].includes(type)) maps.set(number,{curved:true})
            const custom=customPrimitiveProjection(type,projection)
            if (custom) {
              const normalTransform=custom==='ray'
                ? new Matrix3().setFromMatrix4(matrix(mapping.normalTransform)).multiply(new Matrix3().getNormalMatrix(inverse))
                : null
              maps.set(number,{mesh:mapping.id,local:matrix(mapping.primitiveTransform).multiply(inverse),uvw,normalTransform})
            }
          } finally {mapping.delete()}
        }
      } finally {object.delete()}
    }
    state.objects.set(id,{finish,result})
    return result
  }
  function cornerUV(model,id,number,geometry) {
    const kernel=model.subdKernel || loaded
    return owned(keep=>{
      const object=keep(state.table.findId(id))
      if (!object) return null
      const [mapping,transform]=object.getTextureMapping(number)
      const original=geometry.userData.mappingTopology && keep(object.geometry)
      return mapping && curvedMappingUV(kernel,keep(mapping),transform,geometry,original instanceof kernel.Mesh ? original : null)
    })
  }
  function apply(model,finish,id,geometry) {
    const description=describe(model,finish,id)
    if (!description) return null
    const channels=new Set()
    for (const [number,mapping] of description.maps) {
      if (!geometry) continue
      const name=attribute(number)
      if (!geometry.hasAttribute(name)) {
        if (mapping.curved) {
          const values=cornerUV(model,id,number,geometry)
          if (!values) continue
          makePerCorner(geometry)
          geometry.setAttribute(name,new BufferAttribute(values,2))
          channels.add(number)
          continue
        }
        let evaluate=mapping.evaluate
        if (mapping.mesh) {
          const source=sourceFor(mapping.mesh)
          if (source===undefined) return null
          if (!source) continue
          evaluate=meshProjector(source,mapping.local,mapping.uvw,mapping.normalTransform)
        }
        const positions=geometry.getAttribute('position')
        const normals=mapping.normalTransform && (geometry.getAttribute('tracaMappingNormal') || geometry.getAttribute('normal'))
        const values=new Float32Array(2*positions.count)
        let valid=true
        for (let i=0;i<positions.count;i++) {
          const next=evaluate([positions.getX(i),positions.getY(i),positions.getZ(i)],
            normals ? [normals.getX(i),normals.getY(i),normals.getZ(i)] : null)
          if (!next || !Number.isFinite(next[0]) || !Number.isFinite(next[1])) {valid=false;break}
          values.set(next.slice(0,2),2*i)
        }
        if (!valid) continue
        geometry.setAttribute(name,new BufferAttribute(values,2))
      }
      channels.add(number)
    }
    return {...description,channels}
  }
  return {apply,reset}
}
