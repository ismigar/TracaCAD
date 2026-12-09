import { V } from './math.js'
import { scalarAt } from './gh2-fields.js'
import { owned } from './model.js'
const tau = 2 * Math.PI
const xy = { origin: [0, 0, 0], x: [1, 0, 0], y: [0, 1, 0], n: [0, 0, 1] }
export function noisyTorus(circle, radius, wave, amplitude, kernel) {
  const [center, major] = circle.args, pl = circle.plane || xy
  if (!kernel || !Number.isFinite(wave) || wave<=0 || !Number.isFinite(amplitude))
    throw Error('Cal una longitud d’ona positiva i una amplitud finita per al tor.')
  const minor = Math.min(major,radius)
  const nu = Math.max(32,Math.floor(2*tau*(major+radius)/wave)), nv = Math.max(12,Math.floor(2*tau*radius/wave))
  if ((nu+5)*(nv+5)>250000) throw Error('La longitud d’ona exigeix massa punts de control del tor.')
  // At an integer knot a quintic cardinal spline has the five weights 1,26,66,26,1 over 120.
  // Their Fourier response gives the radius of the periodic control polygon interpolating the circle.
  const radiusScale = n => 120/(66+52*Math.cos(tau/n)+2*Math.cos(2*tau/n))
  const ru = radiusScale(nu), rv = minor*radiusScale(nv)
  const field = {kind:'gh2Field',type:'simplexScalar',min:-amplitude,max:amplitude,weights:[1],scales:[1/wave]}
  return owned(keep => {
    const s = keep(kernel.NurbsSurface.create(3,false,6,6,nu+5,nv+5)), cvs = keep(s.points())
    for (const knots of [keep(s.knotsU()),keep(s.knotsV())])
      for (let i=0;i<knots.count;i++) knots.set(i,i-4)
    const positions=[], displaced=[]
    for(let i=0;i<nu;i++){
      const a=tau*(i-2)/nu, radial=V.add(V.mul(pl.x,Math.cos(a)),V.mul(pl.y,Math.sin(a)))
      for(let j=0;j<nv;j++){
        const b=tau*(j-2)/nv
        positions.push(V.add(center,V.add(V.mul(radial,ru*(major+rv*Math.cos(b))),V.mul(pl.n,rv*Math.sin(b)))))
      }
    }
    const set = pts => {
      for(let i=0;i<nu+5;i++)for(let j=0;j<nv+5;j++)cvs.set(i,j,[...pts[(i%nu)*nv+j%nv],1])
    }
    set(positions)
    for(let i=0;i<nu;i++)for(let j=0;j<nv;j++){
      const pt=positions[i*nv+j], amount=Math.max(-radius,Math.min(Math.abs(amplitude),scalarAt(field,pt)))
      displaced.push(V.add(pt,V.mul(s.normalAt(i-2,j-2),amount)))
    }
    set(displaced)
    if(!s.isValid)throw Error('El tor amb soroll ha generat una superfície NURBS invàlida.')
    return {kind:'shape',op:'Native',args:[s.encode()]}
  })
}
export function torusGrid(circle, field, along, around, shift) {
  if (circle?.op !== 'Circle' || !Number.isInteger(shift))
    throw Error('Cal un cercle i un desfasament enter.')
  along = Math.max(3, Math.round(along))
  around = Math.max(3, Math.round(around))
  if (!Number.isFinite(along * around) || along * around > 250000)
    throw Error('Nombre de divisions del tor no vàlid.')
  const pl = circle.plane ?? xy,
    [origin, major] = circle.args,
    vertices = [],
    faces = [],
    normals = []
  const wrap = (j) => ((j % around) + around) % around
  for (let i = 0; i < along; i++) {
    const theta = (tau * i) / along,
      radial = V.add(V.mul(pl.x, Math.cos(theta)), V.mul(pl.y, Math.sin(theta)))
    const centre = V.add(origin, V.mul(radial, major)),
      r = scalarAt(field, centre)
    if (!(r > 0)) throw Error('El radi del tub ha de ser positiu.')
    for (let j = 0; j < around; j++) {
      const phi = (tau * j) / around + (theta * shift) / around,
        n = V.add(V.mul(radial, Math.cos(phi)), V.mul(pl.n, Math.sin(phi)))
      vertices.push(V.add(centre, V.mul(n, r)))
      normals.push(n)
      const next = (i + 1) % along,
        off = next === 0 ? shift : 0
      faces.push([
        i * around + j,
        next * around + wrap(j + off),
        next * around + wrap(j + off + 1),
        i * around + wrap(j + 1),
      ])
    }
  }
  return { vertices, faces, normals }
}
