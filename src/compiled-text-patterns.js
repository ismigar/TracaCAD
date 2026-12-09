function expand(states, next, work) {
  work.consume(states.size)
  const result = new Set()
  for (const position of states) for (const end of next(position)) result.add(end)
  return result
}

function alternatives(branches, text, states, work, machine) {
  const result = new Set()
  for (const sequence of branches) {
    let current = states
    for (const token of sequence) {
      current = consumeToken(token,text,current,work,machine)
      if (!current.size) break
    }
    for (const end of current) result.add(end)
  }
  return result
}

const wordCharacter = ch => ch !== undefined && /[\p{L}\p{Mn}\p{Nd}\p{Pc}]/u.test(ch)
function atAnchor(anchor,text,index) {
  switch (anchor) {
    case '^':
    case 'A': return index === 0
    case 'z': return index === text.length
    case '$':
    case 'Z': return index === text.length || index === text.length-1 && text[index] === '\n'
    case 'b':
    case 'B': return (wordCharacter(text[index-1]) !== wordCharacter(text[index])) === (anchor === 'b')
  }
}

const position = state => typeof state === 'number' ? state : state.index

function consumeToken(token, text, states, work, machine) {
  if (token.anchor) {
    work.consume(states.size)
    return new Set([...states].filter(state => atAnchor(token.anchor,text,position(state))))
  }
  if (token.lookahead !== undefined) {
    return expand(states,state=>{
      const verified = alternatives(token.branches,text,new Set([state]),work,machine)
      if (!token.lookahead) return verified.size ? [] : [state]
      return machine ? [...verified].map(end=>machine.move(end,position(state))) : verified.size ? [state] : []
    },work)
  }
  if (token.lookbehind !== undefined) {
    return expand(states,state=>{
      const pos = position(state)
      const starts = new Set(Array.from({length:pos+1},(_,i)=>machine ? machine.move(state,i) : i))
      const ends = [...alternatives(token.branches,text,starts,work,machine)].filter(end=>position(end)===pos)
      if (!token.lookbehind) return ends.length ? [] : [state]
      return machine ? ends : ends.length ? [state] : []
    },work)
  }
  const {min, max} = token
  let current = states
  const result = min === 0 ? new Set(states) : new Set()
  for (let count = 1; count <= max && current.size; count++) {
    let next
    if (token.branches && token.group && machine) {
      next = expand(current,state=>
        [...alternatives(token.branches,text,new Set([state]),work,machine)]
          .map(end=>machine.capture(end,token.group,position(state))),work)
    } else if (token.branches) {
      next = alternatives(token.branches,text,current,work,machine)
    } else {
      next = expand(current,state=>{
        const index=position(state)
        if (token.reference) {
          const span=state.groups[token.reference]
          if (!span) return []
          const [start,end]=span
          return text.startsWith(text.slice(start,end),index) ? [machine.move(state,index+end-start)] : []
        }
        if (index>=text.length || !token.test(text[index])) return []
        return [machine ? machine.move(state,index+1) : index+1]
      },work)
    }
    if (count >= min) for (const end of next) result.add(end)
    if (count >= min && next.size === current.size && [...next].every(i => current.has(i))) break
    current = next
  }
  return result
}

const exact = expected => actual => actual === expected

function likeTokens(pattern) {
  const sequence = []
  for (let index = 0; index < pattern.length; index++) {
    const ch = pattern[index]
    if (ch === '*') sequence.push({test:()=>true,min:0,max:Infinity})
    else if (ch === '?') sequence.push({test:()=>true,min:1,max:1})
    else if (ch === '#') sequence.push({test:letter=>letter >= '0' && letter <= '9',min:1,max:1})
    else if (ch === '[') {
      const end = pattern.indexOf(']',index+1)
      if (end < 0) throw Error("Solution exception:Argument 'Pattern' is not a valid value.")
      const content = pattern.slice(index+1,end)
      index = end
      if (!content) continue
      const negated = content.startsWith('!')
      const body = negated ? content.slice(1) : content
      const ranges = []
      for (let i=0;i<body.length;i++) {
        const first=body[i], last=body[i+1]==='-' && i+2<body.length ? body[i+2] : first
        if (first > last) throw Error("Solution exception:Argument 'Pattern' is not a valid value.")
        if (body[i+1]==='-' && i+2<body.length) i+=2
        ranges.push([first,last])
      }
      sequence.push({test:letter=>ranges.some(([a,b])=>letter>=a&&letter<=b)!==negated,min:1,max:1})
    } else sequence.push({test:exact(ch),min:1,max:1})
  }
  return sequence
}

export function matchLike(text, pattern, work) {
  work.consume(pattern.length)
  return alternatives([likeTokens(pattern)],text,new Set([0]),work).has(text.length)
}

function regexBranches(pattern) {
  if (pattern.length > 1024) throw Error('L’expressió regular supera el límit de mida.')
  let index = 0, groupCount = 0
  const references = new Set(), namedGroups = new Map(), namedTokens = [], namedRefs = []
  const fail = reason => {
    throw Error("Solution exception:Invalid pattern '" + pattern + "' at offset " + index + ". " + reason)
  }
  function parse(depth) {
    if (depth > 32) throw Error('L’expressió regular conté massa grups imbricats.')
    const branches = [[]]
    let sequence = branches[0]
    while (index < pattern.length) {
      const start = index
      const ch = pattern[index++]
      if (ch === ')') {
        if (!depth) fail('Too many )\'s.')
        return branches
      }
      if (ch === '|') {
        sequence = []
        branches.push(sequence)
        continue
      }
      if (ch === '^' || ch === '$') {
        sequence.push({anchor:ch})
        continue
      }
      if ('*+?'.includes(ch)) fail("Quantifier '" + ch + "' following nothing.")
      let token
      if (ch === '(') {
        const mode = pattern.slice(index,index+2), mode3 = pattern.slice(index,index+3)
        if (mode3 === '?<=' || mode3 === '?<!') {
          index += 3
          sequence.push({lookbehind:mode3 === '?<=',branches:parse(depth+1)})
          continue
        }
        if (mode === '?=' || mode === '?!') {
          index += 2
          sequence.push({lookahead:mode === '?=',branches:parse(depth+1)})
          continue
        }
        let group, groupName
        if (mode === '?:') index += 2
        else if (mode === '?<' || mode === "?'") {
          const close = mode[1] === '<' ? '>' : "'"
          const end = pattern.indexOf(close,index+2)
          if (end < 0) fail('Invalid group name: Group names must begin with a word character.')
          groupName = pattern.slice(index+2,end)
          if (!/^[\p{L}\p{Nd}_]+$/u.test(groupName)) fail('Invalid group name: Group names must begin with a word character.')
          index = end + 1
          if (!namedGroups.has(groupName)) namedGroups.set(groupName, null)
        }
        else if (pattern[index] === '?') throw Error('Aquest tipus de grup no està admès a l’expressió regular.')
        else group=++groupCount
        token = {group,branches:parse(depth+1)}
        if (groupName) namedTokens.push([token, groupName])
      } else {
        let atomSource
        if (ch === '[') {
          while (index < pattern.length && pattern[index] !== ']') {
            if (pattern[index] === '\\') index++
            index++
          }
          if (index >= pattern.length) fail('Unterminated [] set.')
          index++
        } else if (ch === '\\') {
          if (index >= pattern.length) fail('Illegal \\ at end of pattern.')
          const escape = pattern[index++]
          if (/^[bBAZz]$/.test(escape)) {
            sequence.push({anchor:escape})
            continue
          }
          if (escape === 'k') {
            const open = pattern[index], close = open === '<' ? '>' : open === "'" ? "'" : null
            if (!close) fail('Malformed \\k<...> named back reference.')
            const end = pattern.indexOf(close,index+1)
            if (end < 0) fail('Malformed \\k<...> named back reference.')
            const name = pattern.slice(index+1,end)
            if (!/^[\p{L}\p{Nd}_]+$/u.test(name)) fail('Malformed \\k<...> named back reference.')
            index = end + 1
            token = {reference: 0}
            namedRefs.push([token, name])
          }
          if (/^[1-9]$/.test(escape)) {
            const suffix=/^\d*/.exec(pattern.slice(index))[0]
            index+=suffix.length
            const reference=Number(escape+suffix)
            references.add(reference)
            token={reference}
          }
          if ((escape === 'p' || escape === 'P') && pattern[index] === '{') {
            const end=pattern.indexOf('}',index+1)
            if (end < 0) fail('Incomplete character category.')
            index=end+1
          }
          atomSource = {d:'\\p{Nd}',D:'\\P{Nd}',w:'[\\p{L}\\p{Mn}\\p{Nd}\\p{Pc}]',
            W:'[^\\p{L}\\p{Mn}\\p{Nd}\\p{Pc}]'}[escape]
        }
        if (!token) {
          let atom
          try {
            atom = new RegExp('^(?:' + (atomSource ?? pattern.slice(start,index)) + ')$', 'u')
          } catch {
            fail('Invalid character class or escape.')
          }
          token = {test:ch==='.'?value=>value!=='\n':value=>atom.test(value)}
        }
      }
      let min=1, max=1
      const quantifier=pattern[index]
      if (quantifier === '*' || quantifier === '+' || quantifier === '?') {
        index++
        min=quantifier==='+'?1:0
        max=quantifier==='?'?1:Infinity
      } else if (quantifier === '{') {
        const bound=/^\{(\d+)(?:,(\d*))?\}/.exec(pattern.slice(index))
        if (bound) {
          index+=bound[0].length
          min=Number(bound[1])
          max=bound[2]===undefined?min:bound[2]===''?Infinity:Number(bound[2])
          if (min>max) fail('Illegal {x,y} with x > y.')
          if (min>10000) throw Error('La repetició de l’expressió regular supera el límit.')
        }
      }
      if ((min!==1||max!==1) && pattern[index]==='?') index++
      Object.assign(token,{min,max})
      sequence.push(token)
    }
    if (depth) fail("Not enough )'s.")
    return branches
  }
  const branches=parse(0)
  for (const name of namedGroups.keys()) namedGroups.set(name, ++groupCount)
  for (const [tok, name] of namedTokens) tok.group = namedGroups.get(name)
  for (const [tok, name] of namedRefs) {
    if (!namedGroups.has(name)) fail("Reference to undefined group name '" + name + "'.")
    const num = namedGroups.get(name)
    tok.reference = num
    references.add(num)
  }
  for (const group of references) if (group>groupCount) fail('Reference to undefined group number '+group+'.')
  return {branches,references}
}

function capturedStates(references) {
  const states=new Map()
  function intern(index,groups) {
    const key=JSON.stringify([index,groups])
    if (!states.has(key)) states.set(key,{index,groups})
    return states.get(key)
  }
  return {
    initial:index=>intern(index,[]),
    move:(state,index)=>intern(index,state.groups),
    capture(state,group,start) {
      if (!references.has(group)) return state
      const groups=state.groups.slice()
      groups[group]=[start,state.index]
      return intern(state.index,groups)
    },
  }
}

export function matchRegex(text, pattern, work) {
  const {branches,references} = regexBranches(pattern)
  work.consume(text.length+1)
  const machine = references.size ? capturedStates(references) : null
  const starts = new Set(Array.from({length:text.length+1},(_,i)=>machine ? machine.initial(i) : i))
  return alternatives(branches,text,starts,work,machine).size > 0
}
