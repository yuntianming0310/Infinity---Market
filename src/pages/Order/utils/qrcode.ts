// Minimal standards-compliant ISO/IEC 18004 QR Code encoder (Byte mode, ECC Level L, Versions 1–14).
// Renders locally to SVG without any third-party image requests.

const GF_EXP = new Uint8Array(512)
const GF_LOG = new Uint8Array(256)
{
  let x = 1
  for (let i = 0; i < 255; i++) {
    GF_EXP[i] = x
    GF_LOG[x] = i
    x <<= 1
    if (x & 0x100) x ^= 0x11d
  }
  for (let i = 255; i < 512; i++) GF_EXP[i] = GF_EXP[i - 255]
}

function gfMul(a: number, b: number): number {
  if (a === 0 || b === 0) return 0
  return GF_EXP[GF_LOG[a] + GF_LOG[b]]
}

function rsGenerator(degree: number): Uint8Array {
  let poly = new Uint8Array([1])
  for (let i = 0; i < degree; i++) {
    const next = new Uint8Array(poly.length + 1)
    const factor = GF_EXP[i]
    for (let j = 0; j < poly.length; j++) {
      next[j] ^= poly[j]
      next[j + 1] ^= gfMul(poly[j], factor)
    }
    poly = next
  }
  return poly
}

function rsCompute(data: Uint8Array, ecLen: number): Uint8Array {
  const gen = rsGenerator(ecLen)
  const res = new Uint8Array(ecLen)
  for (const byte of data) {
    const factor = byte ^ res[0]
    res.copyWithin(0, 1)
    res[ecLen - 1] = 0
    for (let j = 0; j < ecLen; j++) {
      res[j] ^= gfMul(gen[j + 1], factor)
    }
  }
  return res
}

interface VersionSpec {
  version: number
  dataCodewords: number
  ecPerBlock: number
  g1Blocks: number
  g1Data: number
  g2Blocks: number
  g2Data: number
  align: number[]
}

const VERSIONS: VersionSpec[] = [
  { version: 1, dataCodewords: 19, ecPerBlock: 7, g1Blocks: 1, g1Data: 19, g2Blocks: 0, g2Data: 0, align: [] },
  { version: 2, dataCodewords: 34, ecPerBlock: 10, g1Blocks: 1, g1Data: 34, g2Blocks: 0, g2Data: 0, align: [6, 18] },
  { version: 3, dataCodewords: 55, ecPerBlock: 15, g1Blocks: 1, g1Data: 55, g2Blocks: 0, g2Data: 0, align: [6, 22] },
  { version: 4, dataCodewords: 80, ecPerBlock: 20, g1Blocks: 1, g1Data: 80, g2Blocks: 0, g2Data: 0, align: [6, 26] },
  { version: 5, dataCodewords: 108, ecPerBlock: 26, g1Blocks: 1, g1Data: 108, g2Blocks: 0, g2Data: 0, align: [6, 30] },
  { version: 6, dataCodewords: 136, ecPerBlock: 18, g1Blocks: 2, g1Data: 68, g2Blocks: 0, g2Data: 0, align: [6, 34] },
  { version: 7, dataCodewords: 156, ecPerBlock: 20, g1Blocks: 2, g1Data: 78, g2Blocks: 0, g2Data: 0, align: [6, 22, 38] },
  { version: 8, dataCodewords: 194, ecPerBlock: 24, g1Blocks: 2, g1Data: 97, g2Blocks: 0, g2Data: 0, align: [6, 24, 42] },
  { version: 9, dataCodewords: 232, ecPerBlock: 30, g1Blocks: 2, g1Data: 116, g2Blocks: 0, g2Data: 0, align: [6, 26, 46] },
  { version: 10, dataCodewords: 274, ecPerBlock: 18, g1Blocks: 2, g1Data: 68, g2Blocks: 2, g2Data: 69, align: [6, 28, 50] },
  { version: 11, dataCodewords: 324, ecPerBlock: 20, g1Blocks: 4, g1Data: 81, g2Blocks: 0, g2Data: 0, align: [6, 30, 54] },
  { version: 12, dataCodewords: 370, ecPerBlock: 24, g1Blocks: 2, g1Data: 92, g2Blocks: 2, g2Data: 93, align: [6, 32, 58] },
  { version: 13, dataCodewords: 428, ecPerBlock: 26, g1Blocks: 4, g1Data: 107, g2Blocks: 0, g2Data: 0, align: [6, 34, 62] },
  { version: 14, dataCodewords: 461, ecPerBlock: 30, g1Blocks: 3, g1Data: 115, g2Blocks: 1, g2Data: 116, align: [6, 26, 46, 66] },
]

function bchFormat(mask: number): number {
  const data = (0b01 << 3) | mask // ECC Level L = 01
  let rem = data << 10
  for (let i = 14; i >= 10; i--) {
    if ((rem >> i) & 1) rem ^= 0x537 << (i - 10)
  }
  return ((data << 10) | rem) ^ 0x5412
}

function bchVersion(version: number): number {
  let rem = version << 12
  for (let i = 17; i >= 12; i--) {
    if ((rem >> i) & 1) rem ^= 0x1f25 << (i - 12)
  }
  return (version << 12) | rem
}

export function encodeQrMatrix(text: string): boolean[][] {
  const bytes = new TextEncoder().encode(text)
  const spec = VERSIONS.find(v => {
    const countBits = v.version <= 9 ? 8 : 16
    return 4 + countBits + bytes.length * 8 <= v.dataCodewords * 8
  })
  if (!spec) {
    throw new Error('QR payload exceeds supported length')
  }

  // Build data bits: mode 0100 (4b) + length (8b for v1-9, 16b for v10-14) + payload + terminator + padding
  const countBits = spec.version <= 9 ? 8 : 16
  const bits: number[] = []
  const pushBits = (val: number, len: number) => {
    for (let i = len - 1; i >= 0; i--) bits.push((val >> i) & 1)
  }
  pushBits(0b0100, 4)
  pushBits(bytes.length, countBits)
  for (const b of bytes) pushBits(b, 8)
  const maxBits = spec.dataCodewords * 8
  pushBits(0, Math.min(4, maxBits - bits.length))
  while (bits.length % 8 !== 0) bits.push(0)

  const data = new Uint8Array(spec.dataCodewords)
  const byteLen = bits.length / 8
  for (let i = 0; i < byteLen; i++) {
    let val = 0
    for (let b = 0; b < 8; b++) val = (val << 1) | bits[i * 8 + b]
    data[i] = val
  }
  for (let i = byteLen; i < spec.dataCodewords; i++) {
    data[i] = (i - byteLen) % 2 === 0 ? 0xec : 0x11
  }

  // Split into Group 1 and Group 2 blocks, compute Reed-Solomon ECC, and interleave
  const dataBlocks: Uint8Array[] = []
  const ecBlocks: Uint8Array[] = []
  let offset = 0
  for (let b = 0; b < spec.g1Blocks; b++) {
    const slice = data.subarray(offset, offset + spec.g1Data)
    offset += spec.g1Data
    dataBlocks.push(slice)
    ecBlocks.push(rsCompute(slice, spec.ecPerBlock))
  }
  for (let b = 0; b < spec.g2Blocks; b++) {
    const slice = data.subarray(offset, offset + spec.g2Data)
    offset += spec.g2Data
    dataBlocks.push(slice)
    ecBlocks.push(rsCompute(slice, spec.ecPerBlock))
  }
  const totalBlocks = dataBlocks.length
  const maxBlockData = Math.max(spec.g1Data, spec.g2Data)
  const codewords: number[] = []
  for (let i = 0; i < maxBlockData; i++) {
    for (let b = 0; b < totalBlocks; b++) {
      if (i < dataBlocks[b].length) codewords.push(dataBlocks[b][i])
    }
  }
  for (let i = 0; i < spec.ecPerBlock; i++) {
    for (let b = 0; b < totalBlocks; b++) codewords.push(ecBlocks[b][i])
  }

  const size = spec.version * 4 + 17
  const modules = Array.from({ length: size }, () => Array<boolean>(size).fill(false))
  const isFunction = Array.from({ length: size }, () => Array<boolean>(size).fill(false))

  const setFn = (r: number, c: number, dark: boolean) => {
    if (r < 0 || c < 0 || r >= size || c >= size) return
    modules[r][c] = dark
    isFunction[r][c] = true
  }

  // Finder patterns + separators
  const drawFinder = (row: number, col: number) => {
    for (let dr = -1; dr <= 7; dr++) {
      for (let dc = -1; dc <= 7; dc++) {
        const dark =
          dr >= 0 &&
          dr <= 6 &&
          dc >= 0 &&
          dc <= 6 &&
          (dr === 0 ||
            dr === 6 ||
            dc === 0 ||
            dc === 6 ||
            (dr >= 2 && dr <= 4 && dc >= 2 && dc <= 4))
        setFn(row + dr, col + dc, dark)
      }
    }
  }
  drawFinder(0, 0)
  drawFinder(0, size - 7)
  drawFinder(size - 7, 0)

  // Timing patterns
  for (let i = 8; i < size - 8; i++) {
    setFn(6, i, i % 2 === 0)
    setFn(i, 6, i % 2 === 0)
  }

  // Alignment patterns (skip only the three finder corners; allow alignment over timing)
  for (const r of spec.align) {
    for (const c of spec.align) {
      if ((r === 6 && (c === 6 || c === size - 7)) || (r === size - 7 && c === 6)) {
        continue
      }
      for (let dr = -2; dr <= 2; dr++) {
        for (let dc = -2; dc <= 2; dc++) {
          const dist = Math.max(Math.abs(dr), Math.abs(dc))
          setFn(r + dr, c + dc, dist !== 1)
        }
      }
    }
  }

  // Reserve format info & dark module
  for (let i = 0; i < 9; i++) {
    if (i !== 6) {
      isFunction[8][i] = true
      isFunction[i][8] = true
    }
  }
  for (let i = 0; i < 8; i++) {
    isFunction[8][size - 1 - i] = true
    isFunction[size - 1 - i][8] = true
  }
  setFn(size - 8, 8, true)

  // Version info for Version >= 7
  if (spec.version >= 7) {
    const vBits = bchVersion(spec.version)
    for (let i = 0; i < 18; i++) {
      const dark = ((vBits >> i) & 1) === 1
      const a = Math.floor(i / 3)
      const b = size - 11 + (i % 3)
      setFn(a, b, dark)
      setFn(b, a, dark)
    }
  }

  // Place data bits in upward/downward 2-column zig-zag with mask 0 ((r + c) % 2 === 0)
  const mask = 0
  let bitIdx = 0
  const totalDataBits = codewords.length * 8
  for (let right = size - 1; right >= 1; right -= 2) {
    if (right === 6) right = 5
    const upward = (((size - 1 - right) >> 1) & 1) === 0
    for (let step = 0; step < size; step++) {
      const r = upward ? size - 1 - step : step
      for (let colOffset = 0; colOffset < 2; colOffset++) {
        const c = right - colOffset
        if (isFunction[r][c]) continue
        let dark = false
        if (bitIdx < totalDataBits) {
          const cw = codewords[bitIdx >> 3]
          dark = ((cw >> (7 - (bitIdx & 7))) & 1) === 1
          bitIdx++
        }
        if ((r + c) % 2 === 0) dark = !dark
        modules[r][c] = dark
      }
    }
  }

  // Write format info bits
  const fmt = bchFormat(mask)
  for (let i = 0; i <= 5; i++) setFn(8, i, ((fmt >> (14 - i)) & 1) === 1)
  setFn(8, 7, ((fmt >> 8) & 1) === 1)
  setFn(8, 8, ((fmt >> 7) & 1) === 1)
  setFn(7, 8, ((fmt >> 6) & 1) === 1)
  for (let i = 9; i < 15; i++) setFn(14 - i, 8, ((fmt >> (14 - i)) & 1) === 1)

  for (let i = 0; i < 8; i++) setFn(8, size - 1 - i, ((fmt >> i) & 1) === 1)
  for (let i = 8; i < 15; i++) setFn(size - 15 + i, 8, ((fmt >> i) & 1) === 1)

  return modules
}
