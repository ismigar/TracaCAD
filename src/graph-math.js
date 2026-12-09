// Numeric expressions in GH files are data. Parse the arithmetic grammar without running scripts.
const operators = {
  '||': 1,
  '&&': 2,
  '==': 3,
  '!=': 3,
  '>': 4,
  '<': 4,
  '>=': 4,
  '<=': 4,
  '+': 5,
  '-': 5,
  '*': 6,
  '/': 6,
  '%': 6,
  '^': 7,
}
const functions = {
  sin: Math.sin,
  cos: Math.cos,
  tan: Math.tan,
  asin: Math.asin,
  acos: Math.acos,
  atan: Math.atan,
  atan2: Math.atan2,
  abs: Math.abs,
  sign: Math.sign,
  sqrt: Math.sqrt,
  round: (value, digits = 0) => {
    if (!Number.isInteger(digits) || digits < 0 || digits > 15)
      throw Error('La precisió de Round ha de ser un enter entre 0 i 15.')
    if (Math.abs(value) >= 1e16) return value
    const factor = 10 ** digits, scaled = value * factor, lower = Math.floor(scaled)
    return (scaled - lower === 0.5 ? (lower % 2 === 0 ? lower : lower + 1) : Math.round(scaled)) / factor
  },
  floor: Math.floor,
  ceil: Math.ceil,
  ceiling: Math.ceil,
  exp: Math.exp,
  log: Math.log,
  ln: Math.log,
  log10: Math.log10,
  min: Math.min,
  max: Math.max,
  pow: Math.pow,
  if: (c, a, b) => (c ? a : b),
}
const apply = (op, a, b) =>
  ({
    '+': () => a + b,
    '-': () => a - b,
    '*': () => a * b,
    '/': () => a / b,
    '%': () => a % b,
    '^': () => a ** b,
    '<': () => +(a < b),
    '>': () => +(a > b),
    '<=': () => +(a <= b),
    '>=': () => +(a >= b),
    '==': () => +(a === b),
    '!=': () => +(a !== b),
    '&&': () => +(Boolean(a) && Boolean(b)),
    '||': () => +(Boolean(a) || Boolean(b)),
  })[op]()
export function arithmetic(raw, variables = {}) {
  const text = String(raw).trim().replace(/\bMath\.([a-z_][a-z_0-9]*)\b/gi,(full,name)=>{
    const key=name.toLowerCase()
    return Object.hasOwn(functions,key) || key==='pi' || key==='e' ? key : full
  })
  if (!text || text.length > 4096) throw Error('Expressió buida o massa llarga.')
  const token =
    /\s*(?:(\d+(?:\.\d*)?|\.\d+)([eE][+-]?\d+)?|([a-z_][a-z_0-9]*)|(>=|<=|!=|==|&&|\|\||[+*/%^(),!<>-]))/giy
  const tokens = []
  let at = 0
  while (at < text.length) {
    token.lastIndex = at
    const m = token.exec(text)
    if (!m) throw Error('Sintaxi matemàtica no admesa.')
    tokens.push(m[1] ? Number(m[1] + (m[2] || '')) : (m[3] || m[4]).toLowerCase())
    at = token.lastIndex
  }
  let i = 0
  function eat(s) {
    if (tokens[i] !== s) throw Error('Expressió incompleta.')
    i++
  }
  function parse(min, depth) {
    if (depth > 64) throw Error('Expressió massa profunda.')
    let val = tokens[i++]
    if (typeof val === 'number') {
    } else if (val === '(') {
      val = parse(0, depth + 1)
      eat(')')
    } else if (val === '+' || val === '-' || val === '!') {
      const v = parse(7, depth + 1)
      val = val === '-' ? -v : val === '!' ? +!v : v
    } else if (typeof val === 'string' && Object.hasOwn(functions, val) && tokens[i] === '(') {
      const fn = functions[val],
        args = []
      i++
      if (tokens[i] !== ')') {
        args.push(parse(0, depth + 1))
        while (tokens[i] === ',') {
          i++
          args.push(parse(0, depth + 1))
        }
      }
      eat(')')
      val = fn(...args)
    } else if (val === 'pi') val = Math.PI
    else if (val === 'e') val = Math.E
    else if (Object.hasOwn(variables, val)) val = variables[val]
    else throw Error('Variable o funció matemàtica desconeguda · ' + String(val))
    while (Object.hasOwn(operators, tokens[i]) && operators[tokens[i]] >= min) {
      const op = tokens[i++],
        p = operators[op],
        other = parse(op === '^' ? p : p + 1, depth + 1)
      val = apply(op, val, other)
    }
    return val
  }
  const result = parse(0, 0)
  if (i !== tokens.length || !Number.isFinite(result))
    throw Error('L’expressió no produeix un nombre finit.')
  return result
}
