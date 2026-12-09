import { V } from './math.js'
import { at, xyz } from './graph-gh2-geometry.js'
import { functionAt } from './gh2-functions.js'
import { gradientAt } from './graph-gh2-colour.js'
import { meshShape } from './gh2-mesh-data.js'

// Choose approximately square cells, maintaining the original tie order when both axes match.
export function densityCellCounts(width, height, target) {
  if (!Number.isSafeInteger(target) || target < 1 || target > 150000)
    throw Error('El nombre de cel·les de densitat és invàlid.')
  let x = Math.ceil(width),
    y = Math.ceil(height)
  if (target === 1) return [1, 1]
  if (x + y > 300000) throw Error('El domini de densitat té dimensions massa grans.')
  for (let pass = 0; pass < 300000; pass++) {
    const old = [x, y],
      delta = x * y - target
    if (!delta) return old
    if (delta < 0) {
      if (width / x > height / y) x++
      else y++
    } else if (x === 1) y--
    else if (y === 1 || width / x < height / y) x--
    else y--
    if (Math.abs(x * y - target) > Math.abs(delta)) return old
    if (Math.abs(x * y - target) === Math.abs(delta) && delta * (x * y - target) < 0) return [x, y]
  }
  throw Error('La resolució de la graella de densitat no convergeix.')
}
export function densityMesh([points, rectangle, nx, ny, gradient, f], params = {}) {
  if (rectangle?.gh2Type !== 'rectangle') throw Error('Cal un rectangle per delimitar la densitat.')
  const pl = rectangle.plane,
    x0 = Math.min(rectangle.x.min, rectangle.x.max),
    y0 = Math.min(rectangle.y.min, rectangle.y.max),
    width = Math.abs(rectangle.x.max - rectangle.x.min),
    height = Math.abs(rectangle.y.max - rectangle.y.min)
  if (Math.min(width, height) < 1e-12) throw Error('El rectangle de densitat té una dimensió nul·la.')
  if (ny == null) [nx, ny] = densityCellCounts(width, height, Math.abs(nx))
  else {
    nx = Math.max(1, Math.abs(nx))
    ny = Math.max(1, Math.abs(ny))
  }
  if (!Number.isSafeInteger(nx * ny) || nx * ny > 150000)
    throw Error('Massa cel·les per representar la densitat.')
  const counts = new Uint32Array(nx * ny),
    dx = width / nx,
    dy = height / ny,
    style = gradient ? (params.histogramStyle ?? 2) : 1
  if (![1, 2].includes(style))
    throw Error(
      'Pendent d’interpolació cromàtica de les parets de l’histograma GH2, estil ' + style + '.',
    )
  let peak = 0
  for (const p of points) {
    if (p == null) continue
    const q = V.sub(xyz(p), pl.origin),
      x = Math.floor((V.dot(q, pl.x) - x0) / dx),
      y = Math.floor((V.dot(q, pl.y) - y0) / dy)
    if (x >= 0 && x < nx && y >= 0 && y < ny) peak = Math.max(peak, ++counts[x * ny + y])
  }
  const heights = Float64Array.from(counts, (n) => (f == null ? n : functionAt(f, n)))
  let grad
  if (style === 2) {
    const domain = gradient.domain.map((d, i) =>
      gradient.autoBounds?.[i] || !Number.isFinite(d) ? (i ? peak : Math.min(1, peak)) : d,
    )
    grad = { ...gradient, domain }
  }
  return [histogramGeometry(pl,x0,y0,dx,dy,nx,ny,heights,counts,grad)]
}
export function histogramGeometry(pl,x0,y0,dx,dy,nx,ny,heights,counts,grad) {
  const vertices=[],faces=[],colours=[]
  const heightAt = (x, y) => (x < 0 || x >= nx || y < 0 || y >= ny ? NaN : heights[x * ny + y])
  for (let x = 0; x < nx; x++)
    for (let y = 0; y < ny; y++) {
      const h = heightAt(x, y)
      if (!Number.isFinite(h)) continue
      const corners = [
          [x, y],
          [x + 1, y],
          [x + 1, y + 1],
          [x, y + 1],
        ],
        neighbours = [
          [x, y - 1],
          [x + 1, y],
          [x, y + 1],
          [x - 1, y],
        ],
        n = counts[x * ny + y]
      const color =
        grad &&
        (grad.domain[0] === grad.domain[1]
          ? gradientAt({ ...grad, domain: [0, 1] }, 0.5)
          : gradientAt(grad, n))
      const quad = (indices, z) => {
        const first = vertices.length
        indices.forEach((v, i) => {
          const [a, b] = corners[v]
          vertices.push(at(pl, x0 + a * dx, y0 + b * dy, z[i]))
          if (color) colours.push(color)
        })
        faces.push([first, first + 1, first + 2, first + 3])
      }
      const top = Math.max(0, h),
        bottom = Math.min(0, h)
      quad([0, 1, 2, 3], [top, top, top, top])
      if (Math.abs(h) <= 1e-6) continue
      quad([3, 2, 1, 0], [bottom, bottom, bottom, bottom])
      neighbours.forEach(([a, b], i) => {
        const other = heightAt(a, b)
        if (Number.isFinite(other) && (h > 0 ? other >= h : other <= h)) return
        const side = Number.isFinite(other) ? (h > 0 ? Math.max(0, other) : Math.min(0, other)) : 0,
          j = (i + 1) % 4
        quad([i, j, j, i], [side, side, h, h])
      })
    }
  return meshShape({ vertices, faces, ...(colours.length ? { colours } : {}) })
}
