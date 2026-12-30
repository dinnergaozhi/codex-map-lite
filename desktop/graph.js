// Keep native ancestry separate from manual links and user-defined positions.
const MapGraph = (() => {
  const key = (s,t) => s.id+':'+t.id
  function build(sessions,anchors={}) {
    const byId = new Map(sessions.map(s=>[s.id,s]))
    const raw = new Map(sessions.map(s=>[s,s.turns]))
    for (const s of sessions) {
      const saved = anchors[s.id]
      const parent = byId.get(saved?.parent || s.fork)
      if (!parent || parent===s || parent.error || s.error) continue
      const parentTurns = raw.get(parent), own = raw.get(s)
      let count = 0
      while (count<own.length && count<parentTurns.length && own[count].id===parentTurns[count].id) count++
      if (saved) {
        const at = parentTurns.findIndex(t=>t.lastTurnId===saved.anchor)
        if (at<0 || count<at+1) continue
        count = at+1
      }
      if (!count) continue
      const source = parentTurns[count-1]
      s.origin = key(parent,source)
      s.parent = parent.id
      s.turns = own.slice(count)
      s.inherited = count
    }
    // Forking a fork may point to a turn inherited from its grandparent.
    const lookup = new Map()
    for (const s of sessions) for (const t of s.turns) {
      t.key = key(s,t)
      lookup.set(t.key,{s,t})
    }
    const children = new Map()
    for (const s of sessions) {
      let p = byId.get(s.parent)
      const seen = new Set([s.id])
      while (p && !seen.has(p.id)) {
        seen.add(p.id)
        const ancestor = byId.get(p.parent)
        if (!lookup.has(s.origin) && ancestor) {
          s.origin = ancestor.id+s.origin.slice(p.id.length)
          s.parent = ancestor.id
        }
        p = ancestor
      }
      if (p || !lookup.has(s.origin)) {
        delete s.parent
        delete s.origin
      }
      if (!children.has(s.parent)) children.set(s.parent,[])
      children.get(s.parent).push(s)
    }
    const ordered = []
    function visit(s,depth) {
      s.depth = depth
      const parent = byId.get(s.parent)
      if (parent) {
        s.project = parent.project
        s.group = parent.group
      }
      ordered.push(s)
      const descendants = children.get(s.id)||[]
      descendants.sort((a,b)=>a.created-b.created)
      descendants.forEach(child=>visit(child,depth+1))
    }
    for (const root of children.get(undefined)||[]) visit(root,0)
    return ordered
  }

  function layout(group,positions,dx,dy) {
    const graph = new Map(), occupied = new Map()
    // Only the eight neighboring cells and this cell can overlap a card.
    function reserve(pos) {
      const key=Math.floor(pos.x/dx)+':'+Math.floor(pos.y/dy)
      if(!occupied.has(key)) occupied.set(key,[])
      occupied.get(key).push(pos)
    }
    function overlaps(pos) {
      const x=Math.floor(pos.x/dx), y=Math.floor(pos.y/dy)
      for(let a=-1;a<=1;a++) for(let b=-1;b<=1;b++){
        const cell=occupied.get((x+a)+':'+(y+b))
        if(cell?.some(o=>Math.abs(o.x-pos.x)<dx-34 && Math.abs(o.y-pos.y)<dy-24)) return true
      }
      return false
    }
    if(positions.size) for(const s of group) for(const t of s.turns){
      if(positions.has(t.key)) reserve(positions.get(t.key))
    }
    let lane = 0
    for (const s of group) {
      let prev = graph.get(s.origin)
      const row = lane
      if (s.turns.length) lane++
      s.turns.forEach((t,i)=>{
        const col = prev ? prev.col+1 : 0
        let pos = positions.get(t.key)
        if (!pos) {
          pos = {x:col*dx,y:row*dy}
          while (overlaps(pos)) pos.y+=dy
          reserve(pos)
        }
        const entry = {s,t,i,pos,col,prev,children:[]}
        graph.set(t.key,entry)
        prev?.children.push(entry)
        prev = entry
      })
    }
    return graph
  }

  function scope(graph,focus,folded) {
    const shown = new Set()
    for (const n of graph.values()) {
      const parent = n.prev
      const startsHere = !n.i && n.s.id===focus
      if (startsHere || (!parent && !focus) ||
        (parent && shown.has(parent) && !folded.has(parent.t.key))) shown.add(n)
    }
    return shown
  }
  return {build,layout,scope}
})()
if (typeof module!=='undefined') module.exports=MapGraph
