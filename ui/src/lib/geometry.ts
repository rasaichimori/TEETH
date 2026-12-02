export type Point = [number, number]

const f1 = (n: number) => n.toFixed(1)

export const polar = (c: number, r: number, degrees: number): Point => {
  const t = (degrees * Math.PI) / 180
  return [c + r * Math.sin(t), c - r * Math.cos(t)]
}

/** Clockwise arc from a0 to a1 degrees, 0 at twelve o'clock. */
export const arc = (cx: number, cy: number, r: number, a0: number, a1: number) => {
  const pt = (a: number) => {
    const p = polar(cx, r, a)
    return p[0].toFixed(2) + " " + (p[1] - cx + cy).toFixed(2)
  }
  if (a1 - a0 < 0.5) return "M" + pt(a0)
  return "M" + pt(a0) + " A" + r + " " + r + " 0 " + (a1 - a0 > 180 ? 1 : 0) + " 1 " + pt(a1)
}

/** Orthogonal polyline with its corners rounded to at most 4px. */
export const roundedPath = (points: Point[]) => {
  let d = "M" + f1(points[0][0]) + " " + f1(points[0][1])
  for (let i = 1; i < points.length - 1; i++) {
    const [a, b, c] = [points[i - 1], points[i], points[i + 1]]
    const l1 = Math.hypot(b[0] - a[0], b[1] - a[1])
    const l2 = Math.hypot(c[0] - b[0], c[1] - b[1])
    if (l1 < 0.01 || l2 < 0.01) continue
    const r = Math.min(4, l1 / 2, l2 / 2)
    const [ux, uy] = [(b[0] - a[0]) / l1, (b[1] - a[1]) / l1]
    const [vx, vy] = [(c[0] - b[0]) / l2, (c[1] - b[1]) / l2]
    d += " L" + f1(b[0] - ux * r) + " " + f1(b[1] - uy * r)
    d += " Q" + f1(b[0]) + " " + f1(b[1]) + " " + f1(b[0] + vx * r) + " " + f1(b[1] + vy * r)
  }
  const end = points[points.length - 1]
  return d + " L" + f1(end[0]) + " " + f1(end[1])
}

/** Snaps to the middle of a device pixel so 1px strokes stay crisp. */
export const half = (n: number) => Math.round(n - 0.5) + 0.5
