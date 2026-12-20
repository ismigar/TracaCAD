import test from 'node:test'
import assert from 'node:assert/strict'
import { CommandLine } from '../src/commands.js'
import { planes, V } from '../src/math.js'

const a=[0,0,0], b=[10,4,0], axis=[10,0,0], edge=[4,5,0]
const tool=(cmd,args,plane=planes.Top)=>{
  let paths
  const command=new CommandLine({},null,{guide:p=>{paths=p},axes:()=>plane})
  command.current={cmd,args,view:'Top'}
  return {move:p=>(command.preview(p),paths[0]),usesOrtho:()=>command.usesOrtho()}
}
const closed=(p,length)=>{
  assert.equal(p.length,length)
  assert.deepEqual(p[0],p.at(-1))
  assert.ok(p.flat().every(Number.isFinite))
}
test('rectangle follows the pointer, even with zero width until the pointer leaves the axis',()=>{
  const r=tool('Rectangle',[a])
  assert.equal(r.usesOrtho(),false)
  assert.deepEqual(r.move(axis),[a,axis])
  assert.deepEqual(r.move(b),[a,axis,b,[0,4,0],a])
  assert.deepEqual(r.move([2,8,0])[2],[2,8,0])
  const centred=tool('RectangleCenter',[a])
  assert.deepEqual(centred.move(b)[0],[-10,-4,0])
  const three=tool('RectangleThreePoint',[a,axis])
  assert.deepEqual(three.move(edge),[a,axis,[10,5,0],[0,5,0],a])
})
test('ellipses preview their own outline rather than a polyline',()=>{
  assert.deepEqual(tool('Ellipse',[a]).move(axis),[a,axis])
  assert.equal(tool('Ellipse',[a]).usesOrtho(),true)
  const e=tool('Ellipse',[a,axis])
  assert.equal(e.usesOrtho(),false)
  assert.deepEqual(e.move(axis),[a,axis])
  const p=e.move(edge)
  closed(p,65)
  assert.deepEqual(p[0],axis)
  assert.equal(p[16][1],5)
  assert.equal(e.move([4,8,0])[16][1],8)
  for(const [cmd,args] of [['EllipseCorner',[a]],['EllipseDiameter',[a,axis]],['EllipseFoci',[a,axis]]])
    closed(tool(cmd,args).move(edge),65)
})
test('circle and the three square variants also show live closed contours',()=>{
  assert.equal(tool('Circle',[a]).move(axis).length,65)
  for(const cmd of ['SquareInscribed','SquareCircumscribed','SquareByEdge']){
    const p=tool(cmd,[a]).move(axis)
    closed(p,5)
    assert.ok(Math.abs(V.dist(p[0],p[1])-V.dist(p[1],p[2]))<1e-10)
  }
})

import rhino from 'rhino3dm'
import { Model } from '../src/model.js'
import { commands } from '../src/commands.js'
import { exactDrawingPreview } from '../src/cad-drawing-preview.js'

test('actual geometry previews for arcs, circles, conics, solids and meshes never modify the live document',async()=>{
  const m=new Model(await rhino())
  try{
    const before=m.revision, samples=[
      ['Arc',[a,edge],axis],
      ['ArcCenter',[a,axis],edge],
      ['ArcStartEndPoint',[a,axis],edge],
      ['ArcStartEndRadius',[a,axis],edge],
      ['CircleDiameter',[a],b],
      ['CircleThreePoint',[a,axis],edge],
      ['CircleVertical',[a],b],
      ['CircleVerticalDiameter',[a],b],
      ['CircleDeformable',[a],b],
      ['RectangleRoundedArc',[a,b],[9,4,0]],
      ['RectangleRoundedConic',[a,b,1],[9.8,3.8,0]],
      ['ParabolaVertex',[a,axis],edge],
      ['LineBothSides',[a],b],
      ['Sphere',[a],b],
      ['SphereDiameter',[a],b],
      ['Cone',[a,5],[0,8,0]],
      ['Cylinder',[a,5],[0,8,0]],
      ['TruncatedCone',[a,5,8],[2,0,0]],
      ['Torus',[a,5],[2,0,0]],
      ['Tube',[a,5,3],[0,8,0]],
      ['Plane',[a],b],
      ['Box',[a,b],[0,8,0]],
      ['MeshPlane',[a],b],
      ['MeshSphere',[a],b],
      ['MeshCylinder',[a,5],[0,8,0]],
      ['SubDBox',[a,b],[0,8,0]],
      ['Curve',[a,edge],axis],
      ['Helix',[a,[0,0,10]],b],
      ['HelixVertical',[a,10],b],
      ['InterpCrv',[a,edge],axis],
      ['InterpolatedLine',[a],b]
    ]
    for(const [cmd,args,point] of samples) {
      const current={cmd,args,cfg:commands[cmd],sides:6}
      const paths=exactDrawingPreview(m,current,point,planes.Top,args.filter(Array.isArray).at(-1))
      assert.ok(paths?.some(p=>p.length>1),cmd)
      assert.ok(paths.flat(2).every(Number.isFinite),cmd)
      assert.equal(m.objects.count,0,cmd)
      assert.equal(m.revision,before,cmd)
    }
  }finally{m.dispose()}
})

