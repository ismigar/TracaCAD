// Array.Sort(keys, indices) in the .NET 10 host is unstable for larger partitions.
// The order of equal keys is visible on every associated Grasshopper output.
// https://github.com/dotnet/runtime/blob/v10.0.0/src/libraries/System.Private.CoreLib/src/System/Collections/Generic/ArraySortHelper.cs
export function numericIndexOrder(keys) {
  const index = keys.map((_, i) => i)
  const swap = (i, j) => {
    const v = index[i]
    index[i] = index[j]
    index[j] = v
  }
  const compareSwap = (i, j) => {
    if (keys[index[i]] > keys[index[j]]) swap(i, j)
  }
  function heap(start, count) {
    function sink(root, end) {
      const value = index[start + root]
      while (root * 2 + 1 < end) {
        let child = root * 2 + 1
        if (child + 1 < end && keys[index[start + child]] < keys[index[start + child + 1]]) child++
        if (keys[value] >= keys[index[start + child]]) break
        index[start + root] = index[start + child]
        root = child
      }
      index[start + root] = value
    }
    for (let i = Math.floor(count / 2) - 1; i >= 0; i--) sink(i, count)
    for (let end = count - 1; end > 0; end--) {
      swap(start, start + end)
      sink(0, end)
    }
  }
  function sort(lo, hi, depth) {
    while (hi - lo >= 16) {
      if (depth-- === 0) {
        heap(lo, hi - lo + 1)
        return
      }
      const mid = lo + Math.floor((hi - lo) / 2)
      compareSwap(lo, mid)
      compareSwap(lo, hi)
      compareSwap(mid, hi)
      const pivot = keys[index[mid]]
      swap(mid, hi - 1)
      let a = lo,
        b = hi - 1
      while (a < b) {
        do {
          a++
        } while (keys[index[a]] < pivot)
        do {
          b--
        } while (keys[index[b]] > pivot)
        if (a >= b) break
        swap(a, b)
      }
      swap(a, hi - 1)
      sort(a + 1, hi, depth)
      hi = a - 1
    }
    if (hi - lo === 2) {
      compareSwap(lo, lo + 1)
      compareSwap(lo, hi)
      compareSwap(lo + 1, hi)
      return
    }
    for (let i = lo + 1; i <= hi; i++) {
      const value = index[i]
      let pos = i
      while (pos > lo && keys[value] < keys[index[pos - 1]]) {
        index[pos] = index[pos - 1]
        pos--
      }
      index[pos] = value
    }
  }
  if (keys.length > 1) sort(0, keys.length - 1, 2 * (1 + Math.floor(Math.log2(keys.length))))
  return index
}
