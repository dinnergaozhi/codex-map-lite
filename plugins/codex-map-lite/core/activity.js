'use strict'
// The read-only plugin has no patch or command inspector. Count activity
// while parsing, without retaining command output, tool inputs or diffs.
const blank=()=>({files:new Set(),commands:0,tools:0})
function collect(a,row){
  for(const item of row.items){
    if(item.type==='fileChange' && item.status==='completed'){
      for(const change of item.changes||[]) if(change.path) a.files.add(change.path)
    }else if(item.type==='commandExecution') a.commands++
    else if(item.type==='mcpToolCall'||item.type==='dynamicToolCall') a.tools++
  }
}
const stats=a=>({files:a.files.size,commands:a.commands,tools:a.tools})
module.exports={blank,collect,stats}
