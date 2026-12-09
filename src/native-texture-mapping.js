import {owned} from './model.js'

export function customPrimitiveProjection(type,projection) {
  if (![6,7,8].includes(type) || ![1,2].includes(projection)) return null
  // Rhino evaluates custom surfaces and Breps by closest point even with the ray flag set.
  return type===6 && projection===2 ? 'ray' : 'closest'
}

const cornersOf = ({A,B,C,D}) => [A,B,C,D]

function seamUV(mesh,mapping,transform,sourceFaces,sourceCorners) {
  return owned(keep=>{
    const faces=keep(mesh.faces), originalCount=faces.count
    const selectors=new Array(sourceFaces.length)
    for (let triangle=0;triangle<sourceFaces.length;triangle++) {
      const original=sourceFaces[triangle]
      if (original>=originalCount) return null
      const vertices=cornersOf(faces.get(original))
      selectors[triangle]=[0,1,2].map(corner=>vertices.indexOf(sourceCorners[3*triangle+corner]))
      if (selectors[triangle].includes(-1)) return null
    }
    // The mapping API inverts the transform recorded on the object's channel.
    // Seam checking duplicates vertices in this temporary mesh and preserves face order.
    mesh.setTextureCoordinates(mapping,transform,false,true)
    const uv=keep(mesh.textureCoordinates), vertices=keep(mesh.vertices)
    if (faces.count!==originalCount || uv.count!==vertices.count) return null
    const packed=uv.toFloatArray(), values=new Float32Array(2*sourceCorners.length)
    for (let triangle=0;triangle<sourceFaces.length;triangle++) {
      const corners=cornersOf(faces.get(sourceFaces[triangle]))
      for (let corner=0;corner<3;corner++) {
        const index=corners[selectors[triangle][corner]], u=packed[2*index], v=packed[2*index+1]
        if (!Number.isFinite(u) || !Number.isFinite(v)) return null
        values[6*triangle+2*corner]=u
        values[6*triangle+2*corner+1]=v
      }
    }
    return values
  })
}

export function curvedMappingUV(kernel, mapping, transform, geometry, nativeMesh) {
  return owned(keep=>{
    const positions=geometry.getAttribute('position'), directions=geometry.getAttribute('normal'), indices=geometry.index
    const corners=indices?.count ?? positions.count
    if (!corners || corners%3) return null
    const topology=geometry.userData.mappingTopology
    if (nativeMesh && topology?.indices.length===corners && topology.faces.length*3===corners) {
      const values=seamUV(keep(nativeMesh.duplicate()),mapping,transform,topology.faces,topology.indices)
      if (values) return values
    }
    const mesh=keep(new kernel.Mesh()), vertices=keep(mesh.vertices), faces=keep(mesh.faces), normals=keep(mesh.normals)
    vertices.capacity=positions.count
    faces.capacity=corners/3
    for (let i=0;i<positions.count;i++) {
      vertices.add(positions.getX(i),positions.getY(i),positions.getZ(i))
      if (directions) normals.add(directions.getX(i),directions.getY(i),directions.getZ(i))
    }
    const sourceCorners=indices?.array ?? Uint32Array.from({length:corners},(_,i)=>i)
    for (let i=0;i<corners;i+=3) faces.addFace(sourceCorners[i],sourceCorners[i+1],sourceCorners[i+2])
    if (!directions) normals.computeNormals()
    return seamUV(mesh,mapping,transform,Uint32Array.from({length:faces.count},(_,i)=>i),sourceCorners)
  })
}

