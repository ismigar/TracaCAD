import { V } from './math.js'
function mean(points) {
  return points.reduce((v, p) => V.add(v, V.mul(p, 1 / points.length)), [0, 0, 0])
}
// Diagonalise a symmetric 3x3 covariance matrix with Jacobi rotations. Eigenvalues
// select the best least-squares line or plane for an arbitrary orientation.
export function principal(points) {
  const center = mean(points),
    rel = points.map((p) => V.sub(p, center)),
    a = Array.from({ length: 3 }, (_, i) => [0, 1, 2].map((j) => rel.reduce((s, p) => s + p[i] * p[j], 0))),
    basis = [
      [1, 0, 0],
      [0, 1, 0],
      [0, 0, 1],
    ]
  for (let k = 0; k < 32; k++) {
    let [i, j] = [
      [0, 1],
      [0, 2],
      [1, 2],
    ].sort(([i, j], [u, v]) => Math.abs(a[u][v]) - Math.abs(a[i][j]))[0]
    if (Math.abs(a[i][j]) < 1e-14 * Math.max(1, ...a.map((v, n) => Math.abs(v[n])))) break
    const t = 0.5 * Math.atan2(2 * a[i][j], a[j][j] - a[i][i]),
      c = Math.cos(t),
      s = Math.sin(t)
    for (let n = 0; n < 3; n++) {
      const x = a[n][i],
        y = a[n][j]
      a[n][i] = c * x - s * y
      a[n][j] = s * x + c * y
      const u = basis[i][n],
        v = basis[j][n]
      basis[i][n] = c * u - s * v
      basis[j][n] = s * u + c * v
    }
    for (let n = 0; n < 3; n++) {
      const x = a[i][n],
        y = a[j][n]
      a[i][n] = c * x - s * y
      a[j][n] = s * x + c * y
    }
  }
  const ids = [0, 1, 2].sort((i, j) => a[j][j] - a[i][i])
  return { center, rel, dirs: ids.map((i) => basis[i]), eigen: ids.map((i) => a[i][i]) }
}
