export function resolveGH2Index(index, length, mode = 0) {
  if (!Number.isSafeInteger(index) || !Number.isSafeInteger(length) || length < 1) return null
  if (index >= 0 && index < length) return index
  if (mode === 1) return Math.max(0, Math.min(index, length-1))
  if (mode === 2) return ((index % length) + length) % length
  if (mode === 3) {
    if (length === 1) return 0
    const span = length-1, phase = Math.abs(index) % (2*span)
    return span - Math.abs(phase-span)
  }
  return null
}
