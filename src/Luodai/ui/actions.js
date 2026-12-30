let undoBag=null,confirmChoice=null,clearPending=false,allowOld=new Map()
function pop(mode,content,cls=''){
 $('#toast').classList.remove('on')
 if(!modal)focusBefore=document.activeElement
 modal=mode
 $('#pop').innerHTML=`<div class="veil"><section class="dialog ${cls}" role="dialog" aria-modal="true">${content}</section></div>`
 $('#layout').inert=true;$('#search').inert=true;$('#toptools').inert=true
 $('.dialog').tabIndex=-1;$('.dialog').focus({preventScroll:true})
 observe()
}
function dismiss(){
 if(busy)return toast('请等待打包完成或取消打包')
 if(modal==='review')leaveReview()
 modal='';$('#pop').innerHTML='';$('#layout').inert=false;$('#search').inert=false;$('#toptools').inert=false;clearPending=false;confirmChoice=null
 if(prPage&&pendingPaint){pendingPaint=false;render()}
 if(focusBefore?.isConnected)focusBefore.focus({preventScroll:true})
 observe()
}
const dlgHead=(s,extra='')=>`<div class="dlghead"><h2>${s}</h2>${extra}<div class="flex"></div>${btn('dismiss','x','','关闭  Esc')}</div>`
async function copyText(t,msg='已复制'){await api('string',t);toast(msg)}
async function copyFile(f){await api('copy',[choice(f)]);toast('已复制文件 · '+f.name)}
function mutateBag(arr,show=false,msg=''){
 undoBag=state.bag;state.bag=arr;clearPending=false;save();render()
 if(show)showBag()
 if(msg)toast(msg)
}
function addAll(a){
 let ids=new Set(a.map(f=>f.id))
 mutateBag([...state.bag.filter(x=>!ids.has(x.id)),...a.map(choice)],false,'已加入 '+a.length+' 份文件')
}
function toggleBag(f){
 let add=!inBag(f)
 let arr=state.bag.filter(x=>x.id!==f.id);if(add)arr.push(choice(f))
 mutateBag(arr,false,add?'已加入交付袋':'已移出交付袋')
 if(modal==='review')reviewActions()
}
function setPin(f,yes=false){
 let prior=state.pins.find(x=>x.id===f.id||f.group.kind==='ver'&&item(x.id)?.group===f.group),was=pinned(f)
 if(!was&&prior&&!yes){
   confirmChoice=f
   pop('confirm',dlgHead('替换定稿')+`<div class="bodypad"><p>原定稿标记将从「${esc(prior.name)}」移到「${esc(f.name)}」。原文件都会保留。</p></div><div class="dlgfoot"><div class="flex"></div>${btn('dismiss','','取消','','light')}${btn('confirmPin','badge-check','替换定稿','','primary')}</div>`,'small')
   return
 }
 state.pins=state.pins.filter(c=>c!==prior)
 if(!was)state.pins.unshift(choice(f))
 save();render();toast(was?'已取消定稿':'已标为定稿 · '+f.name)
}
function bagProblem(c){
 const f=item(c.id)
 if(!f)return '未找到文件，请检查来源'
 if(!avail(c))return '加入后文件已修改'
 const n=higher(f)
 if(n&&allowOld.get(f.id)!==n.stamp+n.id)return '有更高版本 v'+n.ver
 return ''
}
function showBag(){
 const list=state.bag,bad=list.filter(c=>bagProblem(c)),valid=list.filter(avail)
 const size=valid.reduce((t,c)=>t+item(c.id).size,0),dups=list.some((c,i)=>list.slice(0,i).some(x=>x.name.toLowerCase()===c.name.toLowerCase()))
 const oldTop=$('.baglist')?.scrollTop||0
 let content=dlgHead('交付袋',`<span class="count">${list.length}</span>`)
 if(!list.length)content+=empty('shopping-bag','交付袋是空的','点击作品上的加号，或选中作品后按 B。',undoBag?.length?btn('undo','rotate-ccw','撤销移出','','light'):btn('dismiss','plus','选择作品','','light'))
 else{
 content+=`<div class="baglist">${list.map((c,idx)=>{
   let f=item(c.id),issue=bagProblem(c)
   return `<div class="bagitem"><div class="bagrow">${f?thumb(f,'mini'):ic('circle-alert',30)}<div class="baginfo"><button class="cut" data-act="reveal" data-id="${c.id}" title="${esc(c.path)}" ${!f?'disabled':''}>${esc(c.name)}</button><small class="cut">${esc(f?[src(f.source).name,f.dir,fmt(f.size)].filter(Boolean).join(' · '):c.path)}</small></div>
   ${f&&pinned(f)?'<span class="tag">已定稿</span>':''}${btn('remove','x','','移出交付袋','',c.id)}</div>
   ${issue?`<div class="warning">${ic('triangle-alert',15)}${issue}<div class="flex"></div>${f&&!avail(c)?btn('replace','','重新加入','','text',f.id):f?btn('keep','','保留此版','','text',f.id)+btn('upgrade','','换为 v'+higher(f).ver,'','text',f.id):''}</div>`:''}</div>`
 }).join('')}</div>`
 if(dups)content+='<div class="dup">含同名文件，打包时会自动添加序号。</div>'
 content+=`<div class="dlgfoot">${clearPending?btn('clearYes','trash-2','确认清空','','text')+btn('clearNo','','取消','','light'):btn('clear','trash-2','清空','','text')+(undoBag?btn('undo','rotate-ccw','','撤销上次操作'):'')}<div class="flex"></div>${bad.length?`<small>${bad.length} 项待确认</small>`:`<small>${fmt(size)}</small>`}${btn('zip','file-archive','打包 ZIP','','light')}${btn('bagcopy','copy','复制文件','','primary')}</div>`
 }
 pop('bag',content,'bagdlg')
 if($('.baglist'))$('.baglist').scrollTop=oldTop
 if(bad.length)$$('[data-act=zip],[data-act=bagcopy]').forEach(b=>b.disabled=true)
}
async function exportBag(zip){
 if(busy)return
 busy=true
 try{
  while(scanning)await new Promise(r=>setTimeout(r,35))
  await scan()
  const list=state.bag
  if(list.some(c=>bagProblem(c))){showBag();toast('有文件需要重新确认');return}
  if(!zip){await api('copy',list);toast('已复制 '+list.length+' 份文件，可直接粘贴');return}
  pop('packing',`<div class="bodypad"><h2>正在打包 <span id="percent">0%</span></h2><progress id="progress" max="100" value="0"></progress>${btn('cancel','x','取消打包','','light')}</div>`,'small')
  const path=await api('zip',list)
  if(!path){showBag();return}
  pop('saved',dlgHead('已保存交付包')+`<div class="bodypad"><p class="selectable">${esc(path)}</p></div><div class="dlgfoot"><div class="flex"></div>${btn('copyzip','copy','复制压缩包','','primary',path)}</div>`,'small')
 }catch(e){showBag();toast(e.message,4800)}
 finally{busy=false}
}
function showSettings(){
 let mode={wall:'壁纸短片、宣传视频项目下的作品',codex:'各日期下的 outputs 目录',reports:'两层内的表格、演示稿、Word 和 PDF',folder:'本目录和子目录',videos:'自动发现视频项目，每个含视频的一级子目录对应一个项目'}
 let html=dlgHead('文件来源')+`<div class="settingsbody">
 ${state.sources.map(s=>`<div class="source"><div class="srcsymbol">${ic(s.icon,19)}</div><div class="sinfo"><strong>${esc(s.name)}</strong><small>${esc(s.path)}</small><small>${errors[s.id]?'<em>'+esc(errors[s.id])+'</em>':mode[s.mode]}</small></div>
 ${s.id.length===32?btn('forget','trash-2','','移除目录，保留磁盘文件','',s.id):''}
 <button class="toggle ${s.enabled?'on':''}" aria-label="启用 ${esc(s.name)}" role="switch" aria-checked="${s.enabled}" data-act="source" data-id="${s.id}"></button></div>`).join('')}
 ${btn('pick','folder-plus','添加本地目录','','light')} ${pbtn('manage','folder-git-2','项目与自动发现','','light')}
 <div class="settingrow"><strong>全局唤起</strong><kbd>Ctrl Alt ${hot||'D'}</kbd><span>${state.hotkey&&!hot?'快捷键被占用':hot==='J'?'D 已占用，本次使用 J':'仅在运行时有效'}</span><div class="flex"></div><button aria-label="全局快捷键" role="switch" aria-checked="${state.hotkey}" class="toggle ${state.hotkey?'on':''}" data-act="hotkey"></button></div>
 <div class="shortcuts">${[['查找','Ctrl K'],['预览和批注','空格'],['加入或移出','B'],['交付袋','Ctrl B'],['复制文件','Ctrl C'],['复制路径','Ctrl Shift C']].map(a=>`<div>${a[0]}<kbd>${a[1]}</kbd></div>`).join('')}</div>
 <details><summary>本地数据与组件</summary><p>记录保存在程序旁的「落袋数据」中。缩略图和窗口缓存位于 %LOCALAPPDATA%\\Luodai。只读取支持的文件类型，跳过隐藏项、链接、部分缓存及敏感文件名。同一文件只列入首个匹配的来源。</p><p>按文件名归组。定稿和入袋记录通过路径、大小及修改时间核对，原文件不会备份。</p><button class="text" data-act="app-licence">落袋 · AGPL-3.0</button><button class="text" data-act="licence">Lucide 图标许可</button><button class="text" data-act="runtimeinfo">WebView2 组件声明</button><pre id="licence"></pre></details>
 </div>`
 let y=$('.settingsbody')?.scrollTop||0;pop('settings',html,'settingsdlg');$('.settingsbody').scrollTop=y
}
async function sources(a,id){
 let result
 if(a==='pick')result=await api('pick',state)
 else result=await api('sources',a==='forget'?state.sources.filter(s=>s.id!==id):state.sources.map(s=>s.id===id?{...s,enabled:!s.enabled}:s))
 if(!result)return
 if(prOrg&&state.sources.some(s=>s.name===prOrg&&s.enabled)&&!result.some(s=>s.name===prOrg&&s.enabled))prOrg=''
 state.sources=result
 if(!prPage&&!sectionNames[page]&&!state.sources.find(s=>s.id===page&&s.enabled))page='all'
 while(scanning)await new Promise(r=>setTimeout(r,35))
 await scan(true)
 if(modal==='settings')showSettings()
 else if(a==='pick'){leaveBoard();page=result.at(-1).id;resetFilters()}
}
function stale(){
 let removed=page==='pins'?state.pins:state.notes
 let staleList=removed.filter(c=>!avail(c))
 pop('stale',dlgHead(page==='pins'?'需要核对的定稿':'旧文件的批注')+`<div class="settingsbody">${staleList.map(c=>`<div class="stalerow selectable"><b>${esc(c.name||item(c.id)?.name||c.path||'来源不可用')}</b><small>${esc(c.path||'')}</small><p>${esc(c.text||'')}</p>${btn('discard','','移除记录','','text',removed.indexOf(c))}</div>`).join('')}</div>`)
}
function reveal(id){
 dismiss();leaveBoard();page='all';resetFilters();let i=visible.findIndex(v=>v.g===item(id)?.group)
 if(i<0)return
 if(i>=showN){showN=i+20;paintGrid()}
 select(id);$('.card.selected')?.scrollIntoView({block:'center'})
}
async function act(a,id,btnEl){
 if(a.startsWith('pr-')){
   try{return await projectAct(a.slice(3),id)}
   catch(e){toast(e.message,4200)}
   return
 }
 const f=item(id||sel)
 switch(a){
 case 'win':return api('win',id)
 case 'dismiss':return dismiss()
 case 'back':drawer=false;document.body.classList.remove('drawer');return
 case 'refresh':boardRefresh(true);return scan(true)
 case 'settings':return showSettings()
 case 'hotkey':state.hotkey=!state.hotkey;await save();return showSettings()
 case 'runtimeinfo':$('#licence').textContent=await (await fetch('/notice.txt')).text();return
 case 'app-licence':$('#licence').textContent='Copyright (c) 2026 Ratel-pwn\nhttps://github.com/Ratel-pwn/Luodai\n\n'+await (await fetch('/license.txt')).text();return
 case 'licence':$('#licence').textContent=await (await fetch('/lucide.txt')).text();return
 case 'source':case 'forget':case 'pick':return sources(a,id)
 case 'page':if(id==='board'||id==='todos')return openBoard(id==='todos');leaveBoard();page=id;resetFilters();return
 case 'stack':stackOnly=!stackOnly;resetGrid();return
 case 'type':type=id;resetGrid();return
 case 'reset':return resetFilters()
 case 'clearq':$('#q').value='';$('#q').dispatchEvent(new Event('input'));$('#q').focus();return
 case 'view':state.view=id;save();render();return
 case 'select':select(id);if(page==='notes')review(f);return
 case 'version':select(id);return
 case 'pin':return setPin(f)
 case 'confirmPin':{let target=confirmChoice;dismiss();return setPin(target,true)}
 case 'open':return f.ext==='html'||f.ext==='htm'?api('folder',id):api('open',[choice(f)])
 case 'folder':return api('folder',id)
 case 'path':return copyText(f.path,'已复制路径')
 case 'copy':return copyFile(f)
 case 'togglebag':return toggleBag(f)
 case 'addgroup':return addAll(f.group.items)
 case 'bag':return showBag()
 case 'remove':return mutateBag(state.bag.filter(c=>c.id!==id),true)
 case 'clear':clearPending=true;return showBag()
 case 'clearNo':clearPending=false;return showBag()
 case 'clearYes':return mutateBag([],true)
 case 'undo':if(undoBag){state.bag=undoBag;undoBag=null;clearPending=false;save();render();showBag()}return
 case 'reveal':return reveal(id)
 case 'keep':allowOld.set(id,higher(f).stamp+higher(f).id);return showBag()
 case 'upgrade':case 'replace':{
   let n=a==='upgrade'?higher(f):f
   return mutateBag(state.bag.map(c=>c.id===id?choice(n):c).filter((c,i,l)=>l.findIndex(v=>v.id===c.id)===i),true)
 }
 case 'bagcopy':case 'zip':return exportBag(a==='zip')
 case 'cancel':return api('cancel')
 case 'copyzip':await api('copyzip',id);toast('已复制压缩包');return
 case 'preview':return review(f)
 case 'compare':return review(f,true)
 case 'stale':return stale()
 case 'discard':{
  let records=page==='pins'?state.pins:state.notes
  records.splice(+id,1);save();render();return records.some(c=>!avail(c))?stale():dismiss()
 }
 default:if(modal==='review')return reviewClick(a,id,btnEl)
 }
}
document.addEventListener('click',e=>{
 const b=e.target.closest('[data-act]')
 if(b&&!b.disabled)act(b.dataset.act,b.dataset.id||'',b)
 else if(e.target.classList.contains('veil'))dismiss()
})
document.addEventListener('dblclick',e=>{let card=e.target.closest('article');if(!modal&&card&&!e.target.closest('button'))review(item(card.dataset.id))})
document.addEventListener('mousedown',e=>{if(e.target.dataset.edge&&e.button===0)api('win',e.target.dataset.edge)})
document.addEventListener('dragstart',e=>{
 e.preventDefault()
 let n=e.target.closest('[draggable=true]')
 if(n&&n.dataset.id)api('drag',[choice(item(n.dataset.id))])
})
document.addEventListener('keydown',e=>{
 if(e.isComposing||e.keyCode===229)return
 const k=e.key.toLowerCase(),input=/^(INPUT|TEXTAREA|SELECT)$/.test(e.target.tagName)
 if(k==='escape'){
   e.preventDefault()
   if(modal)dismiss()
   else if(drawer&&innerWidth<=1110)act('back')
   else if(query)act('clearq')
   else if(input)e.target.blur()
   return
 }
 if(modal){
   if(k==='tab'){const all=$$('.dialog button:not(:disabled),.dialog textarea,.dialog input,.dialog select,.dialog summary').filter(n=>n.offsetWidth)
   if(all.length&&((e.shiftKey&&document.activeElement===all[0])||(!e.shiftKey&&document.activeElement===all.at(-1)))){e.preventDefault();(e.shiftKey?all.at(-1):all[0]).focus()}}
   if(modal==='review')reviewKey(e,k,input)
   return
 }
 if(e.ctrlKey&&k==='k'){e.preventDefault();$('#q').focus();$('#q').select();return}
 if(k==='enter'&&e.target===$('#q')){e.target.blur();if(prPage){if(!prPending&&current()){const trail=query.trim().toLowerCase(),hits=current().trees.filter(t=>t.label.toLowerCase().includes(trail)||t.path.toLowerCase().includes(trail));changeProject(prKey,hits.length===1?hits[0].id:null)}return}if(sel)select(sel);return}
 if(input)return
 if(e.ctrlKey&&k==='b'){e.preventDefault();showBag();return}
 if(k==='f5'){e.preventDefault();boardRefresh(true);scan(true);return}
 if(prPage)return boardKeys(e,k)
 let f=item(sel)
 if(!f)return
 if(e.ctrlKey&&k==='c'){if(!getSelection().isCollapsed)return;e.preventDefault();act(e.shiftKey?'path':'copy',sel);return}
 if(e.altKey||e.ctrlKey||e.metaKey)return
 if(k==='b'){toggleBag(f);return}
 if(k===' '||(k==='enter'&&!e.target.closest('button'))){e.preventDefault();review(f);return}
 if(k.startsWith('arrow')){
   e.preventDefault();let step=state.view==='list'?1:parseInt(getComputedStyle(document.documentElement).getPropertyValue('--cols'))
   let ix=visible.findIndex(v=>v.single?v.f===f:v.g===f.group)+({arrowleft:-1,arrowright:1,arrowup:-step,arrowdown:step}[k]||0)
   if(visible[ix]){if(ix>=showN){showN+=60;paintGrid()} select(visible[ix].f.id,drawer);$('.card.selected')?.scrollIntoView({block:'nearest'})}
 }
})
function updateShortcut(){
 $('#search kbd').title=hot?'唤起窗口　Ctrl + Alt + '+hot:'搜索　Ctrl + K'
}
async function boot(){
 head();let r=await api('init');state=r.state;hot=r.key;updateShortcut();document.body.classList.toggle('max',r.maximized)
 await initBoard();let discovery=discover();render();await scan();await discovery;restoreInitial=false;if(prPage&&board.selected){prSeen=Math.max(prSeen,projectFilter().findIndex(x=>x.id===prKey)+2);renderProjectLists();$('.prcard.selected')?.scrollIntoView({block:'center'})}
 if(r.resume&&!modal){
   const f=item(r.resume.id),at=Number(r.resume.seconds)
   if(f?.stamp===r.resume.stamp&&f.type==='video'&&Number.isFinite(at)&&at>=0){
      review(f,false,at)
      $('.notelist').scrollTop=$('.notelist').scrollHeight
   }
 }
 if(hot==='J')toast('Ctrl + Alt + D 已占用，本次使用 Ctrl + Alt + J 唤起落袋',5200)
 if(r.recovered)toast('原记录无法读取，已保留副本并尝试从备份恢复。',5000)
 setInterval(()=>{if(!document.hidden&&document.hasFocus()&&!modal&&!busy&&Date.now()-scanTime>=15000){scan();boardRefresh()}},2000)
}
boot()
