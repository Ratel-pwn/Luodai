let rv=null,drafts=new Map(),lastRemoved=null
// Key edits by the note itself so adding or removing a sibling cannot retarget a draft.
const noteEdits=new WeakMap()
let pendingNoteWrites=0,noteWriteFailed=false
function review(f,compare=false,track=0){
 let peer=compare?f.group.items.find(x=>x!==f):null
 rv={f,peer,point:null,muted:false,sound:0,track,wipe:false,canPlay:['video','audio'].includes(f.type),zoom:false}
 loadReview()
}
const where=n=>[n.time!=null?tc(n.time,true):'',n.x!=null?'横向 '+n.x+'% · 纵向 '+n.y+'%':''].filter(Boolean).join('  ')
function remember(){
 if(!rv||!$('#draft'))return
 let text=$('#draft').value
 if(text)drafts.set(signatureOf(rv.f),{text,point:rv.point,time:rv.track})
 else drafts.delete(signatureOf(rv.f))
}
function leaveReview(){
 remember();$$('.player').forEach(m=>m.pause());rv=null
}
function reviewActions(){
 const {f}=rv
 $('#reviewacts').innerHTML=btn('copy','copy','','复制文件','',f.id)+btn('folder','folder-open','','定位文件','',f.id)+btn('togglebag',inBag(f)?'check':'shopping-bag',inBag(f)?'已在交付袋':'加入交付袋','',inBag(f)?'good':'primary',f.id)
}
function stage(f,n){
 let doc=f.type==='doc'||f.type==='other'
 return `<div class="stage ${doc?'docstage':''}" data-n="${n}">
 ${f.type==='image'?`<img class="original" draggable="false" src="${mediaUrl(f)}" alt="">`:f.type==='video'?`<video playsinline preload="auto" class="player" src="${mediaUrl(f)}" ${n?'muted':''}></video>`:f.type==='audio'?thumb(f,'audioart')+`<audio class="player" preload="auto" src="${mediaUrl(f)}" ${n?'muted':''}></audio>`:`<div class="read">读取预览…</div>`}
 ${!n?'<div id="pins"></div>':''}
 </div>`
}
function stopPlayback(){$$('.player').forEach(p=>p.pause())}
async function togglePlay(){
 let players=$$('.player'),a=players[0];if(!a)return
 if(!a.paused)return stopPlayback()
 if(a.ended)seek(0)
 try{
    if(players[1]&&a.currentTime<players[1].duration){players[1].currentTime=a.currentTime;players[1].play().catch(()=>{})}
    await a.play()
 }catch{toast('此媒体无法在窗口内播放，请用默认应用打开')}
}
function seek(time){
 let a=$('.player')
 if(!a)return
 rv.track=Math.max(0,Math.min(time,a.duration||time))
 $$('.player').forEach(p=>{if(p.readyState)p.currentTime=Math.max(0,Math.min(rv.track,p.duration||rv.track))})
 drawTime()
}
function drawTime(){
 if(!rv)return
 let a=$('.player');if(!a)return
 let time=a.currentTime||0,total=a.duration||0
 rv.track=time
 $('#now').textContent=tc(time,true)+' / '+tc(total)
 $('#seek').max=total||1;$('#seek').value=time
 $('#seek').style.setProperty('--pct',(time/(total||1)*100)+'%')
 $('#noteplace').textContent=where({time,...rv.point})
 let b=$$('.player')[1]
 if(b&&!a.paused&&b.readyState>=2&&time<b.duration&&Math.abs(b.currentTime-time)>.17){
   b.currentTime=time;if(b.paused)b.play().catch(()=>{})
 }
 pinOverlay()
}
function pinOverlay(){
 if(!rv||!$('#pins'))return
 const a=$('.original,video')
 if(!a||!$('#pins'))return
 const tw=a.naturalWidth||a.videoWidth,th=a.naturalHeight||a.videoHeight
 if(!tw||!th)return
 const scale=Math.min(a.clientWidth/tw,a.clientHeight/th)
 const w=tw*scale,h=th*scale
 const box=$('#pins')
 box.style.width=w+'px';box.style.height=h+'px'
 if(rv.peer||rv.zoom){box.innerHTML='';return}
 const dot=(n,t)=>`<span style="left:${n.x}%;top:${n.y}%">${t}</span>`
 box.innerHTML=marked(rv.f).map((n,i)=>n.x!=null&&(n.time==null||Math.abs(n.time-rv.track)<.42)?dot(n,i+1):'').join('')+(rv.point?dot(rv.point,'+'):'')
}
window.addEventListener('resize',()=>requestAnimationFrame(pinOverlay))
function loadReview(){
 const {f,peer,canPlay}=rv
 const candidates=[...f.group.items.filter(x=>x!==f),...[...files.values()].filter(x=>x.type===f.type&&x.group!==f.group)]
 const draft=drafts.get(signatureOf(f))
 if(draft){rv.point=draft.point;rv.track=draft.time}
 let opts=candidates.map(x=>`<option value="${x.id}" ${peer===x?'selected':''}>${esc(x.name)}</option>`).join('')
 let selector=peer?`<div class="peerselect"><span>B</span><select id="peer" aria-label="选择参照文件">${opts}</select></div>`:''
 let controls=canPlay?`<div class="controls">${btn('play','play','','播放 / 暂停  空格')}<span title="左右键微调 0.1 秒，按住 Shift 调整 5 秒" id="now">00:00.0 / 00:00</span><input type="range" min="0" max="1" step=".01" id="seek" value="0" aria-label="时间轴">${peer?btn('sound','','听 A','切换试听','audible'):''}${btn('mute','volume-2','','静音')}</div>`:''
 let content=`<div class="rhead">${btn('dismiss','arrow-left','','返回  Esc')}<span class="cut" title="${esc(f.path)}">${peer?'版本对比':esc(f.name)}</span><div class="flex"></div>
 ${f.type==='image'&&!peer?btn('zoom','zoom-in','','查看原始尺寸'):''}
 ${f.type==='image'&&peer?btn('wipe','split','滑动对比','','light'):''}
 ${candidates.length?btn('pair','columns-2',peer?'退出对比':'对比','',peer?'good':'light'):''}
 <div id="reviewacts"></div></div>
 <div class="rbody"><div class="rleft">${peer?`<div class="comparebar"><div><span>A</span><b class="cut" title="${esc(f.name)}">${esc(f.name)}</b></div>${selector}</div>`:''}
 <div id="stages" class="${peer?'two':''}">${stage(f,0)}${peer?stage(peer,1):''}</div>${controls}</div>
 <div class="notes"><h3>${peer?'A 的改稿批注':'改稿批注'}<small role="status"></small></h3>
 <div class="notelist"></div>
 <div class="editor"><div class="place"><span id="noteplace"></span>${btn('unpoint','x','','清除位置')}</div>
 <textarea id="draft" maxlength="3000" placeholder="${canPlay?'写下要改的内容…':f.type==='image'&&!peer?'写下要改的内容…':'写下要改的内容…'}"></textarea>
 <div class="editfoot"><span>Ctrl + Enter</span>${btn('addnote','check','保存批注','','text')}</div></div>
 ${btn('brief','clipboard-list','复制改稿单','复制路径和本版全部批注','dark')}</div></div>`
 pop('review',content,'reviewdlg')
 reviewActions()
 if(peer)$('#peer').onchange=e=>{remember();stopPlayback();rv.peer=item(e.target.value);rv.wipe=false;rv.sound=0;loadReview()}
 $('#draft').value=draft?.text||''
 $('#draft').onfocus=()=>{stopPlayback()}
 $('#draft').oninput=()=>{remember();noteStatus()}
 $('#draft').onkeydown=e=>{if(e.ctrlKey&&e.key==='Enter'&&!e.isComposing){e.preventDefault();addNote()}}
 for(const [n,node] of $$('.stage').entries()){
   const file=n?peer:f,el=$('.original,.player',node)
   let reader=$('.read',node)
   const unavailable=()=>{if(!node.isConnected)return
     node.innerHTML=`<div class="unsupported">${ic(typeIcon[file.type],36)}<b>${esc(file.name)}</b>${btn('open','external-link','用默认应用打开','','light',file.id)}</div>`}
   if(reader)api('text',file.id).then(r=>{
      if(!reader.isConnected)return
      if(r.rows?.length)reader.innerHTML='<small>第一张工作表 · 最多预览 80 行、32 列原始值</small><table>'+r.rows.map(row=>'<tr>'+row.map(v=>'<td>'+esc(v)+'</td>').join('')+'</tr>').join('')+'</table>'
      else if(r.text)reader.innerHTML='<small>内容预览</small><pre>'+esc(r.text)+'</pre>'
      else unavailable()
   }).catch(unavailable)
   if(!el)continue
   el.onerror=()=>{if(el.tagName==='IMG'&&meta.get(signatureOf(file))?.image){el.onerror=unavailable;el.src=meta.get(signatureOf(file)).image}else unavailable()}
   if(canPlay){
      el.muted=rv.muted||n!==rv.sound
      el.onloadedmetadata=()=>{if(!el.isConnected||!rv)return;el.currentTime=Math.min(el.duration,rv.track);if(!n)drawTime()}
      if(!n){
         el.ontimeupdate=()=>{if(el.isConnected)drawTime()}
         el.onplay=()=>{if(el.isConnected)$('[data-act=play]').innerHTML=ic('pause')}
         el.onpause=()=>{if(el.isConnected){$('[data-act=play]').innerHTML=ic('play');$$('.player')[1]?.pause()}}
         el.onended=()=>{if(el.isConnected)stopPlayback()}
         node.onclick=e=>{if(e.target.closest('button'))return;if(peer||file.type==='audio')togglePlay();else if(!el.paused)stopPlayback();else markPoint(e)}
      }
   }else if(!n){el.onload=pinOverlay;el.onclick=markPoint}
 }
 updateNotes()
}
function markPoint(e){
 if(!rv||rv.peer||rv.zoom)return
 pinOverlay()
 if(!$('#pins'))return
 let bb=$('#pins').getBoundingClientRect()
 let x=(e.clientX-bb.left)/bb.width,y=(e.clientY-bb.top)/bb.height
 if(x>=0&&x<=1&&y>=0&&y<=1){
   rv.point={x:Math.round(x*1000)/10,y:Math.round(y*1000)/10}
   updatePlace();$('#draft').focus();remember()
 }
}
function updatePlace(){
 $('#noteplace').textContent=where({time:rv.canPlay?rv.track:null,...rv.point})
 $('[data-act=unpoint]').style.display=rv.point?'inline-flex':'none';pinOverlay()
}
function noteStatus(){
 const status=$('.notes h3 small')
 if(!rv||!status)return
 const list=marked(rv.f)
 const dirty=$('#draft').value.trim()||list.some(n=>noteEdits.has(n)&&noteEdits.get(n).text!==n.text)
 const saving=pendingNoteWrites||list.some(n=>noteEdits.get(n)?.saving)
 status.classList.toggle('pending',!!dirty||!!saving||noteWriteFailed)
 if(noteWriteFailed&&!saving)status.innerHTML=btn('retrynotes','rotate-ccw','保存失败，重试','','text')
 else status.textContent=saving?'保存中…':dirty?'有未保存的修改':list.length?'已保存 '+list.length+' 条':''
}
async function writeNotes(){
 pendingNoteWrites++;noteStatus()
 try{await save();noteWriteFailed=false}
 catch{noteWriteFailed=true}
 finally{pendingNoteWrites--;noteStatus()}
}
function noteCard(n,i){
 const card=document.createElement('div'),edit=noteEdits.get(n)
 card.className=edit?'note editing':'note'
 const controls=edit
    ?btn('cancelnote','','取消','取消编辑  Esc','notecancel',i)+btn('savenote','','保存','保存批注  Ctrl + Enter','notesave',i)
    :btn('editnote','pencil','','编辑','',i)+btn('delnote','x','','删除','',i)
 const label=edit&&n.time!=null?tc(n.time,true):where(n)
 card.innerHTML=`<div class="nhead"><button class="time" data-act="goto" data-id="${i}" title="${esc(where(n))}">${i+1}. ${esc(label||'批注')}</button><div class="flex"></div>${controls}</div>`
 if(!edit){
   const body=document.createElement('p');body.textContent=n.text;card.append(body)
   return card
 }
 const field=document.createElement('textarea'),submit=$('[data-act=savenote]',card)
 field.rows=1;field.maxLength=3000;field.value=edit.text
 field.setAttribute('aria-label','编辑第 '+(i+1)+' 条批注')
 submit.disabled=edit.saving||!edit.text.trim()
 field.oninput=()=>{edit.text=field.value;submit.disabled=edit.saving||!field.value.trim();noteStatus()}
 card.append(field)
 field.readOnly=edit.saving;$('[data-act=cancelnote]',card).disabled=edit.saving
 card.onkeydown=e=>{
   if(e.isComposing||e.keyCode===229)return
   if(e.key==='Escape'||(e.ctrlKey&&e.key==='Enter')){
     e.preventDefault();e.stopPropagation()
     if(e.key==='Escape')cancelNoteEdit(n)
     else if(!submit.disabled)submit.click()
   }
 }
 return card
}
function redrawNote(n,focus=false){
 if(!rv)return
 const i=marked(rv.f).indexOf(n),list=$('.notelist'),previous=list?.children[i]
 if(!previous)return
 const y=list.scrollTop,card=noteCard(n,i)
 previous.replaceWith(card)
 if(focus)$('textarea',card)?.focus({preventScroll:true})
 list.scrollTop=y;noteStatus()
}
function cancelNoteEdit(n){
 if(noteEdits.get(n)?.saving)return
 noteEdits.delete(n);redrawNote(n)
}
async function saveNoteEdit(n,card){
 const edit=noteEdits.get(n)
 if(!edit||!edit.text.trim()||edit.saving)return
 const text=edit.text.trim(),prior=n.text
 if(text===prior)return cancelNoteEdit(n)
 // Editing text must not pick up the player's current timestamp or pending marker.
 edit.saving=true;n.text=text;noteStatus()
 $('textarea',card).readOnly=true
 $$('button:not(.time)',card).forEach(b=>b.disabled=true)
 try{await save()}
 catch{n.text=prior;edit.saving=false;redrawNote(n,true);return}
 noteEdits.delete(n);noteWriteFailed=false
 refreshNoteIndex();redrawNote(n)
}
function updateNotes(){
 let list=marked(rv.f)
 noteStatus()
 $('.notes h3 [data-act=restoreNote]')?.remove()
 if(lastRemoved?.note.id===rv.f.id&&lastRemoved.note.stamp===rv.f.stamp)$('.notes h3').insertAdjacentHTML('beforeend',btn('restoreNote','rotate-ccw','撤销删除','','text'))
 if(list.length)$('.notelist').replaceChildren(...list.map(noteCard))
 else $('.notelist').innerHTML=`<div class="noteempty">${ic('notebook-pen',29)}<p>${rv.canPlay?'暂停后记录时间点':rv.f.type==='image'&&!rv.peer?'点击图片可标记位置':'记录这个版本要改的地方'}</p></div>`
 $('[data-act=brief]').disabled=!list.length
 updatePlace()
}
function refreshNoteIndex(){
 index([...files.values()])
 if(rv){rv.f=item(rv.f.id);if(rv.peer)rv.peer=item(rv.peer.id)}
 render()
}
function reindexNotes(){
 writeNotes();refreshNoteIndex();updateNotes()
}
function addNote(){
 let text=$('#draft').value.trim()
 if(!text){$('#draft').focus();return}
 const f=rv.f
 const n={...choice(f),text,time:rv.canPlay?Number(rv.track.toFixed(2)):null,x:null,y:null,...rv.point}
 state.notes.push(n)
 rv.point=null;$('#draft').value='';drafts.delete(signatureOf(f))
 reindexNotes();$('.notelist').scrollTop=$('.notelist').scrollHeight;$('#draft').blur()
}
function brief(){
 const f=rv.f,notes=marked(f)
 return '请按下面的批注修改这份文件，保留原件，另存新版本。\n原文件：'+f.path+'\n'+(notes.some(n=>n.x!=null)?'标注位置以画面左上角为原点。\n':'')+notes.map((n,i)=>`${i+1}. ${where(n)?'['+where(n)+'] ':''}${n.text}`).join('\n')
}
function reviewClick(a,id,el){
 const f=rv.f,n=marked(f)[+id]
 switch(a){
 case 'pair':
    remember();stopPlayback();rv.peer=rv.peer?null:(f.group.items.find(x=>x!==f)||[...files.values()].find(x=>x.type===f.type&&x!==f))
    rv.zoom=false;rv.wipe=false;rv.sound=0;return loadReview()
 case 'wipe':{
    rv.wipe=!rv.wipe;$('#stages').classList.toggle('wipe',rv.wipe)
    el.innerHTML=ic(rv.wipe?'columns-2':'split')+(rv.wipe?'并排对比':'滑动对比')
    if(rv.wipe){
      $('#stages').insertAdjacentHTML('beforeend','<input type="range" id="wipe" aria-label="对比位置" value="50" min="0" max="100">')
      $('#stages').style.setProperty('--boundary','50%')
      $('#wipe').oninput=e=>$('#stages').style.setProperty('--boundary',e.target.value+'%')
    }else $('#wipe')?.remove()
    return
 }
 case 'zoom':rv.zoom=!rv.zoom;$('.stage').classList.toggle('zoom',rv.zoom);el.innerHTML=ic(rv.zoom?'zoom-out':'zoom-in');pinOverlay();return
 case 'play':return togglePlay()
 case 'mute':rv.muted=!rv.muted;$$('.player').forEach((m,i)=>m.muted=rv.muted||i!==rv.sound);el.innerHTML=ic(rv.muted?'volume-x':'volume-2');return
 case 'sound':rv.sound=1-rv.sound;rv.muted=false;$$('.player').forEach((m,i)=>m.muted=i!==rv.sound);el.textContent='听 '+(rv.sound?'B':'A');$('[data-act=mute]').innerHTML=ic('volume-2');return
 case 'brief':return api('check',[choice(f)]).then(()=>copyText(brief(),'已复制原文件路径和 '+marked(f).length+' 条批注'))
 case 'unpoint':rv.point=null;updatePlace();remember();return
 case 'addnote':return addNote()
 case 'retrynotes':return writeNotes()
 case 'restoreNote':
   if(lastRemoved){state.notes.splice(lastRemoved.index,0,lastRemoved.note);lastRemoved=null;reindexNotes()}
   return
 case 'delnote':
   lastRemoved={index:state.notes.indexOf(n),note:n}
   state.notes.splice(state.notes.indexOf(n),1);return reindexNotes()
 case 'editnote':
   noteEdits.set(n,{text:n.text,saving:false})
   return redrawNote(n,true)
 case 'cancelnote':return cancelNoteEdit(n)
 case 'savenote':return saveNoteEdit(n,el.closest('.note'))
 case 'goto':
   if(n.time!=null){stopPlayback();seek(n.time)}
   let dot=$$('#pins span').find(x=>x.textContent===String(+id+1))
   if(dot)dot.animate([{transform:'translate(-50%,-50%) scale(2)'},{transform:'translate(-50%,-50%)'}],{duration:450})
   return
 }
}
document.addEventListener('input',e=>{if(e.target.id==='seek')seek(+e.target.value)})
function reviewKey(e,k,input){
 if(e.ctrlKey&&k==='enter'&&!input){e.preventDefault();addNote();return}
 if(input&&e.target.id!=='seek')return
 if(!rv.canPlay)return
 if(k===' '){e.preventDefault();togglePlay()}
 if(k==='arrowleft'||k==='arrowright'){e.preventDefault();stopPlayback();seek(rv.track+(k==='arrowright'?1:-1)*(e.shiftKey?5:.1))}
}
