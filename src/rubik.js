// Rubik's cube model, no rendering. 27 cubies on a 3x3x3 grid.
// Each cubie: integer home-relative position p (x,y,z in -1..1) and an integer 3x3 rotation m (row-major, 9 numbers).
// A face turn rotates the cubies whose p[axis] equals the layer by a quarter turn about that axis.

// face -> axis (0 x, 1 y, 2 z), layer (-1 or +1), s: sign so that dir=1 is the clockwise quarter turn seen from that face.
export const FACE = {
  U: { a: 1, l: 1, s: -1 },
  D: { a: 1, l: -1, s: 1 },
  R: { a: 0, l: 1, s: -1 },
  L: { a: 0, l: -1, s: 1 },
  F: { a: 2, l: 1, s: -1 },
  B: { a: 2, l: -1, s: 1 },
}
export const FACES = Object.keys(FACE)

// Right-hand quarter turn about an axis, applied to a vector.
const quarter = (v, a) => {
  const [x, y, z] = v
  if (a === 0) return [x, -z, y]
  if (a === 1) return [z, y, -x]
  return [-y, x, z]
}
// Same turn as a 3x3 matrix applied to rot (row-major): rot' = M * rot.
const turnMatrix = (a) => {
  const cols = [quarter([1, 0, 0], a), quarter([0, 1, 0], a), quarter([0, 0, 1], a)]
  // rows of M are the images of the basis vectors, transposed
  return [
    cols[0][0], cols[1][0], cols[2][0],
    cols[0][1], cols[1][1], cols[2][1],
    cols[0][2], cols[1][2], cols[2][2],
  ]
}
const matMul = (A, B) => {
  const C = new Array(9).fill(0)
  for (let i = 0; i < 3; i++) for (let j = 0; j < 3; j++) for (let k = 0; k < 3; k++) C[i * 3 + j] += A[i * 3 + k] * B[k * 3 + j]
  return C
}
const matVec = (M, v) => [
  M[0] * v[0] + M[1] * v[1] + M[2] * v[2],
  M[3] * v[0] + M[4] * v[1] + M[5] * v[2],
  M[6] * v[0] + M[7] * v[1] + M[8] * v[2],
]
const TURN = [turnMatrix(0), turnMatrix(1), turnMatrix(2)]
const IDENT = [1, 0, 0, 0, 1, 0, 0, 0, 1]

export const createCube = () => {
  const cubies = []
  for (let x = -1; x <= 1; x++) for (let y = -1; y <= 1; y++) for (let z = -1; z <= 1; z++) {
    cubies.push({ home: [x, y, z], p: [x, y, z], m: IDENT.slice() })
  }
  return cubies
}

// Turn a face by dir (+1 default direction, -1 reverse). Quarter turns only.
export const turnFace = (cubies, face, dir = 1, only = null) => {
  const { a, l, s } = FACE[face]
  const turn = s * dir // +1 or -1
  const k = turn > 0 ? 1 : 3 // quarter turns in the positive direction
  const set = []
  cubies.forEach((c, i) => { if (c.p[a] === l) set.push(i) })
  for (const i of set) {
    const c = cubies[i]
    for (let r = 0; r < k; r++) {
      c.p = quarter(c.p, a)
      c.m = matMul(TURN[a], c.m)
    }
  }
  return set
}

export const isSolved = (cubies) => cubies.every((c) => c.p[0] === c.home[0] && c.p[1] === c.home[1] && c.p[2] === c.home[2] && c.m.every((v, i) => v === IDENT[i]))

// Random scramble: no two turns of the same face in a row.
export const randomMoves = (n) => {
  const out = []
  let last = null
  while (out.length < n) {
    const f = FACES[(Math.random() * FACES.length) | 0]
    if (f === last) continue
    out.push([f, Math.random() < 0.5 ? 1 : -1])
    last = f
  }
  return out
}

// Inverse of a move list: reverse order, each turn reversed.
export const inverseMoves = (moves) => moves.slice().reverse().map(([f, d]) => [f, -d])

// Sticker list: one entry per (cubie, outward normal) pair, with the colour index of that normal.
// Normal order: +x, -x, +y, -y, +z, -z -> colour index.
export const STICKER_COLOUR = { '+x': 0, '-x': 1, '+y': 2, '-y': 3, '+z': 4, '-z': 5 }
export const stickerList = (cubies) => {
  const out = []
  cubies.forEach((c, i) => {
    for (let a = 0; a < 3; a++) {
      if (c.home[a] === 0) continue
      const n = [0, 0, 0]
      n[a] = c.home[a]
      const key = (c.home[a] > 0 ? '+' : '-') + 'xyz'[a]
      out.push({ cubie: i, n, colour: STICKER_COLOUR[key] })
    }
  })
  return out
}

export { matVec, quarter }
