/**
 * Pure JavaScript QR Code generator (Byte mode, Error Correction Level M, Versions 1-6).
 * Zero external dependencies — produces standards-compliant ISO/IEC 18004 QR matrices
 * scannable by standard smartphone cameras.
 */

// GF(256) exp/log tables with primitive polynomial 0x11d (285)
const GF_EXP = new Uint8Array(512)
const GF_LOG = new Uint8Array(256)

let x = 1
for (let i = 0; i < 255; i += 1) {
  GF_EXP[i] = x
  GF_LOG[x] = i
  x <<= 1
  if (x & 0x100) x ^= 0x11d
}
for (let i = 255; i < 512; i += 1) {
  GF_EXP[i] = GF_EXP[i - 255]
}

function gfMul(a, b) {
  if (a === 0 || b === 0) return 0
  return GF_EXP[GF_LOG[a] + GF_LOG[b]]
}

function rsGeneratorPoly(degree) {
  let poly = [1]
  for (let i = 0; i < degree; i += 1) {
    const next = new Array(poly.length + 1).fill(0)
    const root = GF_EXP[i]
    for (let j = 0; j < poly.length; j += 1) {
      next[j] ^= poly[j]
      next[j + 1] ^= gfMul(poly[j], root)
    }
    poly = next
  }
  return poly
}

function rsComputeEcc(data, eccLen) {
  const gen = rsGeneratorPoly(eccLen)
  const remainder = new Array(eccLen).fill(0)

  for (const byte of data) {
    const factor = byte ^ remainder[0]
    remainder.shift()
    remainder.push(0)
    if (factor !== 0) {
      for (let i = 0; i < eccLen; i += 1) {
        remainder[i] ^= gfMul(gen[i + 1], factor)
      }
    }
  }
  return remainder
}

// Capacity table for Error Correction Level M (Versions 1..6)
// [version, size, totalDataBytes, eccPerBlock, numBlocksGroup1, dataPerBlockG1, numBlocksGroup2, dataPerBlockG2, alignmentCenters]
const VERSION_SPECS = [
  { version: 1, size: 21, totalData: 16, eccPerBlock: 10, g1Blocks: 1, g1Data: 16, g2Blocks: 0, g2Data: 0, align: [] },
  { version: 2, size: 25, totalData: 28, eccPerBlock: 16, g1Blocks: 1, g1Data: 28, g2Blocks: 0, g2Data: 0, align: [6, 18] },
  { version: 3, size: 29, totalData: 44, eccPerBlock: 26, g1Blocks: 1, g1Data: 44, g2Blocks: 0, g2Data: 0, align: [6, 22] },
  { version: 4, size: 33, totalData: 64, eccPerBlock: 18, g1Blocks: 2, g1Data: 32, g2Blocks: 0, g2Data: 0, align: [6, 26] },
  { version: 5, size: 37, totalData: 86, eccPerBlock: 24, g1Blocks: 2, g1Data: 43, g2Blocks: 0, g2Data: 0, align: [6, 30] },
  { version: 6, size: 41, totalData: 108, eccPerBlock: 16, g1Blocks: 4, g1Data: 27, g2Blocks: 0, g2Data: 0, align: [6, 34] }
]

// Format bits for EC Level M (00) + mask 0..7, BCH(15,5) + mask 0x5412
const FORMAT_INFO_M = [
  0x5412, 0x5125, 0x5e7c, 0x5b4b, 0x45f9, 0x40ce, 0x4f97, 0x4aa0
]

function encodeUtf8Bytes(str) {
  if (typeof TextEncoder !== 'undefined') {
    return Array.from(new TextEncoder().encode(String(str)))
  }
  const bytes = []
  const text = String(str)
  for (let i = 0; i < text.length; i += 1) {
    bytes.push(text.charCodeAt(i) & 0xff)
  }
  return bytes
}

function selectSpec(byteLength) {
  // Byte mode header: 4 bits mode + 8 bits length = 12 bits (+4 terminator = 2 bytes overhead)
  for (const spec of VERSION_SPECS) {
    if (byteLength + 2 <= spec.totalData) {
      return spec
    }
  }
  return VERSION_SPECS[VERSION_SPECS.length - 1]
}

function buildCodewords(text, spec) {
  let bytes = encodeUtf8Bytes(text)
  const maxBytes = spec.totalData - 2
  if (bytes.length > maxBytes) {
    bytes = bytes.slice(0, maxBytes)
  }

  const bits = []
  const pushBits = (val, len) => {
    for (let i = len - 1; i >= 0; i -= 1) {
      bits.push((val >> i) & 1)
    }
  }

  // Byte mode indicator (0100) + 8-bit character count (versions 1-9)
  pushBits(0b0100, 4)
  pushBits(bytes.length, 8)
  for (const b of bytes) pushBits(b, 8)

  const maxBits = spec.totalData * 8
  const terminatorLen = Math.min(4, maxBits - bits.length)
  for (let i = 0; i < terminatorLen; i += 1) bits.push(0)
  while (bits.length % 8 !== 0) bits.push(0)

  const data = []
  for (let i = 0; i < bits.length; i += 8) {
    let byte = 0
    for (let j = 0; j < 8; j += 1) byte = (byte << 1) | bits[i + j]
    data.push(byte)
  }

  const padBytes = [0xec, 0x11]
  let padIdx = 0
  while (data.length < spec.totalData) {
    data.push(padBytes[padIdx % 2])
    padIdx += 1
  }

  // Split into blocks & compute Reed-Solomon ECC
  const dataBlocks = []
  const eccBlocks = []
  let offset = 0
  for (let i = 0; i < spec.g1Blocks; i += 1) {
    const block = data.slice(offset, offset + spec.g1Data)
    dataBlocks.push(block)
    eccBlocks.push(rsComputeEcc(block, spec.eccPerBlock))
    offset += spec.g1Data
  }
  for (let i = 0; i < spec.g2Blocks; i += 1) {
    const block = data.slice(offset, offset + spec.g2Data)
    dataBlocks.push(block)
    eccBlocks.push(rsComputeEcc(block, spec.eccPerBlock))
    offset += spec.g2Data
  }

  // Interleave data then ECC bytes
  const result = []
  const maxDataLen = Math.max(...dataBlocks.map((b) => b.length))
  for (let i = 0; i < maxDataLen; i += 1) {
    for (const block of dataBlocks) {
      if (i < block.length) result.push(block[i])
    }
  }
  for (let i = 0; i < spec.eccPerBlock; i += 1) {
    for (const block of eccBlocks) {
      result.push(block[i])
    }
  }

  return result
}

function createEmptyMatrix(size) {
  const modules = Array.from({ length: size }, () => new Array(size).fill(false))
  const reserved = Array.from({ length: size }, () => new Array(size).fill(false))
  return { modules, reserved }
}

function setModule(modules, reserved, row, col, val, lock = true) {
  if (row < 0 || col < 0 || row >= modules.length || col >= modules.length) return
  modules[row][col] = Boolean(val)
  if (lock) reserved[row][col] = true
}

function placeFinderPattern(modules, reserved, top, left) {
  for (let r = -1; r <= 7; r += 1) {
    for (let c = -1; c <= 7; c += 1) {
      const rr = top + r
      const cc = left + c
      if (rr < 0 || cc < 0 || rr >= modules.length || cc >= modules.length) continue
      const inOuter = r >= 0 && r <= 6 && c >= 0 && c <= 6
      const isBorder = r === 0 || r === 6 || c === 0 || c === 6
      const isCenter = r >= 2 && r <= 4 && c >= 2 && c <= 4
      setModule(modules, reserved, rr, cc, inOuter && (isBorder || isCenter), true)
    }
  }
}

function placeAlignmentPattern(modules, reserved, centerR, centerC) {
  for (let r = -2; r <= 2; r += 1) {
    for (let c = -2; c <= 2; c += 1) {
      const dist = Math.max(Math.abs(r), Math.abs(c))
      setModule(modules, reserved, centerR + r, centerC + c, dist !== 1, true)
    }
  }
}

function placeFormatBits(modules, reserved, mask) {
  const size = modules.length
  const bits = FORMAT_INFO_M[mask]

  for (let i = 0; i < 15; i += 1) {
    const bit = ((bits >> i) & 1) === 1
    // Vertical strip (top-left + bottom-left)
    if (i < 6) setModule(modules, reserved, i, 8, bit, true)
    else if (i < 8) setModule(modules, reserved, i + 1, 8, bit, true)
    else setModule(modules, reserved, size - 15 + i, 8, bit, true)

    // Horizontal strip (top-right + top-left)
    if (i < 8) setModule(modules, reserved, 8, size - i - 1, bit, true)
    else if (i < 9) setModule(modules, reserved, 8, 15 - i, bit, true)
    else setModule(modules, reserved, 8, 15 - i - 1, bit, true)
  }
}

function buildBaseMatrix(spec) {
  const { size, align } = spec
  const { modules, reserved } = createEmptyMatrix(size)

  // Finder patterns
  placeFinderPattern(modules, reserved, 0, 0)
  placeFinderPattern(modules, reserved, 0, size - 7)
  placeFinderPattern(modules, reserved, size - 7, 0)

  // Timing patterns
  for (let i = 8; i < size - 8; i += 1) {
    setModule(modules, reserved, 6, i, i % 2 === 0, true)
    setModule(modules, reserved, i, 6, i % 2 === 0, true)
  }

  // Alignment patterns (skip corners occupied by finders)
  for (const r of align) {
    for (const c of align) {
      if (reserved[r][c]) continue
      placeAlignmentPattern(modules, reserved, r, c)
    }
  }

  // Dark module
  setModule(modules, reserved, size - 8, 8, true, true)

  // Reserve format info strips
  for (let i = 0; i < 9; i += 1) {
    if (i !== 6) {
      reserved[8][i] = true
      reserved[i][8] = true
    }
  }
  for (let i = 0; i < 8; i += 1) {
    reserved[8][size - 1 - i] = true
    reserved[size - 1 - i][8] = true
  }

  return { modules, reserved }
}

function maskCondition(mask, r, c) {
  switch (mask) {
    case 0: return (r + c) % 2 === 0
    case 1: return r % 2 === 0
    case 2: return c % 3 === 0
    case 3: return (r + c) % 3 === 0
    case 4: return (Math.floor(r / 2) + Math.floor(c / 3)) % 2 === 0
    case 5: return ((r * c) % 2) + ((r * c) % 3) === 0
    case 6: return (((r * c) % 2) + ((r * c) % 3)) % 2 === 0
    case 7: return (((r + c) % 2) + ((r * c) % 3)) % 2 === 0
    default: return false
  }
}

function placeDataBits(modules, reserved, codewords, mask) {
  const size = modules.length
  const totalBits = codewords.length * 8
  let bitIdx = 0
  let up = true

  for (let right = size - 1; right >= 1; right -= 2) {
    if (right === 6) right = 5
    for (let vert = 0; vert < size; vert += 1) {
      const r = up ? size - 1 - vert : vert
      for (let j = 0; j < 2; j += 1) {
        const c = right - j
        if (reserved[r][c]) continue
        let dark = false
        if (bitIdx < totalBits) {
          const byte = codewords[bitIdx >> 3]
          dark = ((byte >> (7 - (bitIdx & 7))) & 1) === 1
          bitIdx += 1
        }
        if (maskCondition(mask, r, c)) dark = !dark
        modules[r][c] = dark
      }
    }
    up = !up
  }
}

function scorePenalty(modules) {
  const size = modules.length
  let score = 0

  // Runs of same color in rows and columns
  for (let r = 0; r < size; r += 1) {
    let runLen = 1
    for (let c = 1; c < size; c += 1) {
      if (modules[r][c] === modules[r][c - 1]) {
        runLen += 1
      } else {
        if (runLen >= 5) score += 3 + (runLen - 5)
        runLen = 1
      }
    }
    if (runLen >= 5) score += 3 + (runLen - 5)
  }

  for (let c = 0; c < size; c += 1) {
    let runLen = 1
    for (let r = 1; r < size; r += 1) {
      if (modules[r][c] === modules[r - 1][c]) {
        runLen += 1
      } else {
        if (runLen >= 5) score += 3 + (runLen - 5)
        runLen = 1
      }
    }
    if (runLen >= 5) score += 3 + (runLen - 5)
  }

  // 2x2 blocks
  for (let r = 0; r < size - 1; r += 1) {
    for (let c = 0; c < size - 1; c += 1) {
      const v = modules[r][c]
      if (
        v === modules[r][c + 1] &&
        v === modules[r + 1][c] &&
        v === modules[r + 1][c + 1]
      ) {
        score += 3
      }
    }
  }

  return score
}

/**
 * Generates a QR Code matrix `{ version, size, modules }` for the given payload string.
 */
export function generateQrMatrix(text) {
  const payload = String(text ?? '')
  const bytesLen = encodeUtf8Bytes(payload).length
  const spec = selectSpec(bytesLen)
  const codewords = buildCodewords(payload, spec)

  let bestMask = 0
  let bestScore = Infinity
  let bestModules = null

  for (let mask = 0; mask < 8; mask += 1) {
    const { modules, reserved } = buildBaseMatrix(spec)
    placeFormatBits(modules, reserved, mask)
    placeDataBits(modules, reserved, codewords, mask)
    const penalty = scorePenalty(modules)
    if (penalty < bestScore) {
      bestScore = penalty
      bestMask = mask
      bestModules = modules
    }
  }

  return {
    version: spec.version,
    size: spec.size,
    mask: bestMask,
    modules: bestModules
  }
}

/**
 * Builds compact payload string encoded into each reservation QR ticket.
 */
export function buildReservationQrPayload(booking) {
  if (!booking?.bookingId) return ''
  return `PSF|${booking.bookingId}|${booking.locationId}|${booking.slotId || 'AUTO'}|${booking.vehicleNumber || ''}`
}
