'use strict'
function feedbackDetails(){
  if(!$('feedbackDevice').checked) return ''
  return 'Codex Map v'+(account?.info?.map||'未知')+' · Codex '+(account?.info?.codex||'未知')+
    ' · '+innerWidth+' × '+innerHeight+' · '+Math.round(devicePixelRatio*100)+'%'
}
function previewDevice(){
  $('feedbackPreview').textContent=feedbackDetails()
}
$('feedbackOpen').onclick=()=>{
  $('feedbackResult').textContent=''
  previewDevice()
  $('feedback').showModal()
}
$('feedbackClose').onclick=()=>$('feedback').close()
$('feedbackDevice').onchange=previewDevice
window.addEventListener('resize',()=>{if($('feedback').open) previewDevice()})
$('feedbackForm').onsubmit=async e=>{
  e.preventDefault()
  if(!$('feedbackText').value.trim()) return $('feedbackText').focus()
  $('feedbackSave').disabled=true
  try{
    const ok=await api.feedback($('feedbackKind').value,$('feedbackText').value,feedbackDetails())
    $('feedbackResult').textContent=ok?'已保存到本机':'已取消保存'
  }catch{
    $('feedbackResult').textContent='保存失败，请换一个位置重试'
  }finally{$('feedbackSave').disabled=false}
}
