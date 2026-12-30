
'use strict'
const boards={dev:'开发',doc:'文书',media:'影音'}, bIcons={dev:'square-code',doc:'file-text',media:'clapperboard',videos:'film'}
const recentBand=new Map()
let pendingPaint=false,board,env={},devs=[],projects=[],projectErrors=[],band='',prKey='',projectTab='',prPage=false,prPending=false,prLoading=false,starOnly=false,prOrg='',prTime=0,infoMap=new Map(),requestMap=new Map(),refreshWork=null,prDrafts=new Map(),prSeen=65,restoreInitial=true
const bp=id=>board?.prefs.find(x=>x.id===id)
const normal=p=>p.replace(/\//g,'\\').replace(/\\+$/,'').toLowerCase()
const parentPath=p=>p.slice(0,p.lastIndexOf('\\'))
const lastName=p=>p.split('\\').filter(Boolean).at(-1)||p
const contains=(base,path)=>normal(path).startsWith(normal(base)+'\\')
const projectOf=id=>projects.find(t=>t.id===id)
const current=()=>projectOf(prKey)
const treeFor=p=>p.trees.find(t=>t.id===bp(p.id)?.tree)||p.trees[0]
const actTree=()=>current()&&treeFor(current())
const workInfo=()=>infoMap.get(actTree()?.id)
const taskCount=p=>board.tasks.filter(t=>t.project===p.id&&!t.done).length
const shortDate=t=>{let d=new Date(t),name=dateText(t);return !t?'':name==='今天'?pad(d.getHours())+':'+pad(d.getMinutes()):name==='昨天'?name:(d.getFullYear()===new Date().getFullYear()?'':d.getFullYear().toString().slice(2)+'/')+(d.getMonth()+1)+'/'+d.getDate()}
const pbtn=(a,i,l='',tip='',cl='',id='')=>btn('pr-'+a,i,l,tip,cl,id)
const pSave=()=>api('board-save',board)
function pref(p){let x=bp(p.id);if(!x){x={id:p.id,name:p.name,favorite:false,tree:'',touched:0,alias:''};board.prefs.push(x)}return x}
function displayName(p){return bp(p.id)?.alias||p.name}
function touch(p){pref(p).touched=Date.now()}
function theme(p){let n=0;for(const c of p.id)n=(n*33+c.charCodeAt(0))%6;return n}
function pIcon(p){return `<span class="projecticon t${theme(p)}">${ic(p.kind==='dev'&&p.git?'folder-git-2':bIcons[p.kind],21)}</span>`}
function boardTitle(){return '项目列表'}
function ownSource(id){const folder=board?.folders.find(f=>f.id===id)
 return folder?{id,name:lastName(folder.path),icon:'folder'}:id==='links'?{name:'关联资料',icon:'paperclip'}:null}
async function initBoard(){
 env=await api('board-init',{});board=env.board
 prKey=board.selected||'';band=boards[board.filter]?board.filter:'dev'
 page='board';prPage=true
 $('#q').placeholder='搜索项目、分支、资料或待办'
}
function buildProjects(){
 if(!board)return
 let indexByKey=new Map()
 function group(id,name,path,parent,kind,entries=[],manual=false){
    if(!indexByKey.has(id)){
     let t={id,path,label:name,main:true,time:0,exists:true}
     indexByKey.set(id,{id,name,path,parent,kind,entries:[],manual,trees:[t],time:0})
    }
    let x=indexByKey.get(id)
    for(let f of entries){x.entries.push(f);x.time=Math.max(x.time,f.time)}
    return x
 }
 const manual=board.folders.filter(x=>['doc','media'].includes(x.kind))
 for(let x of manual){
    let p=group(x.kind+'|'+normal(x.path),lastName(x.path),x.path,lastName(parentPath(x.path)),x.kind,[],true)
    if(errors[x.id])p.issue=errors[x.id]
 }
 for(let f of files.values()){
   let picked=manual.filter(s=>contains(s.path,f.path))
   for(let x of picked)group(x.kind+'|'+normal(x.path),'','','',x.kind,[f])
   if(picked.length||f.source==='links'||!state.sources.some(s=>s.id===f.source))continue
   const source=src(f.source)
   if(source.mode==='videos'){
      const name=f.path.slice(source.path.length+1).split('\\')[0],dir=source.path+'\\'+name
      group('media|'+normal(dir),name,dir,source.name,'media',[f])
      continue
   }
   const doc=f.type==='doc'&&!['srt','ass','vtt','html','htm'].includes(f.ext)
   const kind=doc?'doc':['image','audio','video'].includes(f.type)?'media':''
   if(!kind)continue
   let dir=parentPath(f.path),prefix=source.path
   if(source.mode==='codex'){
      let match=f.path.match(/^(.+?\\\d{4}-\d{2}-\d{2}\\[^\\]+\\outputs)\\/i)
      if(match)dir=match[1]
   }else if(source.id==='live'&&contains(prefix,dir)){dir=prefix+'\\'+dir.slice(prefix.length+1).split('\\')[0]}
   let id=kind+'|'+normal(dir)
   let name=source.mode==='codex'?f.group.title:normal(dir)===normal(prefix)?source.name:lastName(dir)
   group(id,name,dir,source.name,kind,[f])
 }
 for(let p of indexByKey.values()){
   if(!p.manual&&p.entries.length&&src(p.entries[0].source).mode==='codex'){
      let docs=p.entries.find(x=>['docx','pptx','xlsx','pdf'].includes(x.ext))
      if(docs)p.name=docs.group.title
      if(/^(preview|cover|index|readme|说明|使用说明|预览|main|start)$/i.test(p.name))p.name=p.entries.find(x=>x.stem.length>5)?.group.title||p.name+' · '+dateText(p.time)
   }
   p.trees[0].time=p.time
 }
 projects=[...devs.map(d=>({...d,kind:'dev',entries:[]})),...indexByKey.values()]
}
function fileList(p,t){
 let belongs=p.kind==='dev'?[...files.values()].filter(f=>f.source!=='links'&&contains(t.path,f.path)&&!p.trees.some(s=>s!==t&&contains(t.path,s.path)&&contains(s.path,f.path))):p.entries
 let seen=new Set(belongs.map(f=>f.id)),extra=board.links.filter(x=>x.project===t.id)
 for(let a of extra){
    let f=[...files.values()].find(x=>normal(x.path)===normal(a.path))
    if(f&&!seen.has(f.id)){belongs=[...belongs,f];seen.add(f.id)}
 }
 return [...belongs].sort((a,b)=>a.group===b.group?a.group.items.indexOf(a)-a.group.items.indexOf(b):b.group.time-a.group.time||a.group.id.localeCompare(b.group.id))
}
function projectFilter(){
 const terms=query.trim().toLowerCase().split(/\s+/).filter(Boolean)
 let list=projects.filter(p=>!bp(p.id)?.hidden&&p.kind===band&&(!prOrg||p.parent===prOrg)&&(!starOnly||bp(p.id)?.favorite))
 if(terms.length)list=list.filter(p=>{
    let blob=[displayName(p),p.name,p.path,p.tech,p.parent,...p.trees.map(t=>t.label+' '+t.path),...board.tasks.filter(t=>t.project===p.id).map(t=>t.text),...p.entries.map(f=>f.name),...board.links.filter(l=>p.trees.some(t=>t.id===l.project)).map(l=>l.path)].join(' ').toLowerCase()
    return terms.every(term=>blob.includes(term))
 })
 return list.sort((a,b)=>Number(!!bp(b.id)?.favorite)-Number(!!bp(a.id)?.favorite)||Math.max(b.time,bp(b.id)?.touched||0)-Math.max(a.time,bp(a.id)?.touched||0)||a.name.localeCompare(b.name,'zh-CN'))
}
function selectedFiles(){return current()?fileList(current(),actTree()):[]}
function rememberDraft(){
 const draft=$('#next')
 if(draft&&draft.dataset.tree)prDrafts.set(draft.dataset.tree,draft.value)
}
function renderProjectLists(){
 const list=projectFilter(),p=current()
 const selects=[...new Set(projects.filter(x=>x.kind===band).map(x=>x.parent))].sort((a,b)=>a.localeCompare(b,'zh-CN'))
 const y=$('#projectsList')?.scrollTop||0
 $('#projectsBar').innerHTML=`<div class="ptitle"><h1>${boardTitle()}</h1><div class="flex"></div>${pbtn('manage','folder-cog','','项目与自动发现') }${pbtn('add','plus','','添加项目','plusproject')}</div>
 <div class="ptypes">${Object.entries(boards).map(([k,v])=>pbtn('filter','',v,'',k===band?'on':'',k)).join('')}</div>
 <div class="plabel"><label>${ic('list-filter',14)}<span class="cut">${esc(prOrg||'全部来源')}</span>${ic('chevron-down',13)}<select id="projorg"><option value="">全部来源</option>${selects.map(s=>`<option ${prOrg===s?'selected':''} value="${esc(s)}">${esc(s)}</option>`).join('')}</select></label><small>${list.length}</small><div class="flex"></div>${pbtn('stars','star','收藏','只看收藏',starOnly?'star filled':'star')}</div>`
 $('#projorg').onchange=e=>{prOrg=e.target.value;resetProjects()}
 let cards=list.slice(0,prSeen).map(x=>{
   let t=treeFor(x),fav=bp(x.id)?.favorite,nt=taskCount(x)
   let branch=x.kind==='dev'?t.label:fileList(x,t).length+' 份文件'
   return `<button class="prcard ${x.id===p?.id?'selected':''}" data-act="pr-select" data-id="${esc(x.id)}" title="${esc(displayName(x)+'\n'+t.path)}">
     ${pIcon(x)}<div class="pstr"><div><b class="cut">${esc(displayName(x))}</b>${fav?ic('star',13):''}${x.issue?'<em>'+ic('circle-alert',14)+'</em>':''}
     <span class="flex"></span>${nt?'<small class="dotcount">'+nt+'</small>':''}</div>
     <div class="pdetail"><span class="cut">${esc(x.parent)}</span><i></i><span class="cut">${esc(branch)}</span>${x.trees.length>1?'<span class="treenum">'+ic('git-fork',12)+x.trees.length+'</span>':''}</div></div></button>`
 }).join('')
 const filtered=starOnly||prOrg||query
 if(list.length>prSeen)cards+=pbtn('more','chevron-down','查看更多','','more')
 if(!list.length&&filtered)cards+=empty('folder-search','没有匹配项目','',pbtn('reset','rotate-ccw','清除筛选','','light'))
 $('#projectsList').innerHTML=cards
 $('#projectsList').scrollTop=y
}
function drawBoard(){
 if(!prPage||!board)return
 document.body.classList.add('projectPage');document.body.classList.remove('drawer','noDetail')
 document.body.classList.toggle('pendingPage',prPending)
 $('#q').placeholder=prPending?'搜索待办、项目或工作树':'搜索项目、分支、资料或待办'
 if(prPending){drawPending();return}
 if(!$('#projectsList'))$('#projects').innerHTML='<div class="pleft"><div id="projectsBar"></div><div id="projectsList"></div></div><div id="projectDetail"></div>'
 const list=projectFilter()
 if(restoreInitial&&board.selected&&list.some(v=>v.id===board.selected)){
    prKey=board.selected;restoreInitial=false;prSeen=Math.max(prSeen,list.findIndex(x=>x.id===prKey)+5)
 }
 if(!list.find(x=>x.id===prKey)){prKey=list[0]?.id||'';projectTab=''}
 renderProjectLists()
 drawProject()
}
function resetProjects(){
 restoreInitial=false
 rememberDraft();prSeen=65;prKey='';projectTab=''
 if($('#projectsList'))$('#projectsList').scrollTop=0
 drawBoard()
}
function clearQuery(){query='';$('#q').value='';$('#search').classList.remove('filled')}
function leaveBoard(){
 if(!prPage)return
 rememberDraft();prPage=false;prPending=false;clearQuery();$('#q').placeholder='搜文件名、项目或批注'
 document.body.classList.remove('projectPage','pendingPage');$('#projects').innerHTML=''
}
function openBoard(todos=false){
 rememberDraft();prPage=true;prPending=todos;page=todos?'todos':'board';clearQuery()
 render();if(Date.now()-prTime>25000)discover()
}
async function discover(force=false){
 if(refreshWork)return refreshWork
 refreshWork=(async()=>{
  prLoading=true
  try{
    const data=await api('board-list',{})
    devs=data.entries;projectErrors=data.errors;prTime=Date.now()
    for(let p of devs)for(let t of p.trees){
       const old=infoMap.get(t.id)
       if(old&&(force||old.branch!==t.label||old.head&&!t.head.startsWith(old.head)))infoMap.delete(t.id)
    }
    buildProjects()
    if(prPage&&modal)pendingPaint=true;
    if(prPage&&!modal){render();if(force)toast('已刷新项目与文件')}
  }finally{prLoading=false;refreshWork=null}
 })()
 return refreshWork
}
async function getInfo(p,t){
 if(!p||p.kind!=='dev'||!t||requestMap.has(t.id))return
 let token={};requestMap.set(t.id,token)
 try{
    let data=await api('board-info',{id:p.id,tree:t.id})
    if(requestMap.get(t.id)!==token)return
    const prior=infoMap.get(t.id)
    infoMap.set(t.id,data)
    if(prPage&&!prPending&&actTree()?.id===t.id&&(!prior||JSON.stringify(prior)!==JSON.stringify(data))){
      if(!modal)drawProject(true);else pendingPaint=true
    }
 }catch(e){toast(e.message)}
 finally{requestMap.delete(t.id)}
}
function boardRefresh(force=false){
 if(!prPage||modal)return
 if(force||Date.now()-prTime>55000)discover(force)
 if(!prPending&&current()?.kind==='dev')getInfo(current(),actTree())
}
function changeProject(id,tree,task=false){
 restoreInitial=false
 let p=projectOf(id);if(!p)return toast('项目目录不可用，请检查来源')
 rememberDraft()
 if(task){pref(p).hidden=false;prPending=false;page='board';clearQuery();starOnly=false;prOrg='';band=p.kind}
 const old=prKey
 if(tree&&p.trees.some(t=>t.id===tree))pref(p).tree=tree
 prKey=id;board.selected=id;board.filter=band;prPage=true
 projectTab='';pSave()
 if(task){prSeen=Math.max(prSeen,projectFilter().findIndex(x=>x.id===id)+10);render();$('.prcard.selected')?.scrollIntoView({block:'nearest'})}
 else {renderProjectLists();drawProject()}
 if(old!==id||tree){let box=$('#projectDetail');if(box)box.scrollTop=0}
 if(p.kind==='dev')getInfo(p,treeFor(p))
}
function drawProject(keep=false){
 let el=$('#projectDetail')
 if(!el||!prPage||prPending)return
 const p=current()
 rememberDraft()
 if(!p){
    if(prLoading){el.innerHTML='<div class="loading">正在读取项目…</div>';return}
    const filtered=starOnly||prOrg||query
    el.innerHTML=filtered?'':empty('folder-kanban',projects.length?'还没有'+boards[band]+'项目':'添加第一个项目','选择单个项目文件夹，或从总目录自动发现开发和视频项目。',pbtn('add','folder-plus','添加项目','','primary'))
    return
 }
 const t=treeFor(p),inf=workInfo(),dev=p.kind==='dev',git=p.git,assets=fileList(p,t)
 let focus=document.activeElement?.id==='next',pos=$('#next')?.selectionStart,y=el.scrollTop
 let tasks=board.tasks.filter(u=>u.tree===t.id&&u.project===p.id)
 let isFavorite=bp(p.id)?.favorite
 let entry=dev&&t.exists?pbtn('open','code-xml','VS Code','打开这个工作目录','primary','code')+pbtn('open','square-terminal','终端','在此处打开 PowerShell','light','term'):''
 let openDir=pbtn('open','folder-open',dev?'':'打开目录','打开项目目录',dev?'light folderbtn':'primary','dir')
 let treeLabel=inf?.branch==='游离 HEAD'?'游离 HEAD · '+inf.head:inf?.branch||t.label
 let activeBadge=inf?.tracking?`<span class="remote cut" title="本地跟踪引用，未联网更新">${esc(inf.tracking)} ${inf.ahead?' ↑'+inf.ahead:''}${inf.behind?' ↓'+inf.behind:''}</span>`:''
 let branch=dev&&git?`<div class="branchrow">
   <label class="trees" title="选择查看的工作树，不切换 Git 分支">${ic('git-branch',16)}<b class="cut">${esc(treeLabel)}</b>${p.trees.length>1?ic('chevron-down',15)+`<select id="worktree" aria-label="选择工作树">${p.trees.map(x=>`<option value="${x.id}" ${x===t?'selected':''}>${x.main?'主目录 · ':''}${esc(x.label)}　${esc(x.path)}${x.exists?'':' · 不可用'}</option>`).join('')}</select>`:''}</label>
   ${p.trees.length>1?pbtn('trees','git-fork',p.trees.length+' 个工作树','查看所有工作树','treehint'):''}<span class="flex"></span>${activeBadge}
 </div>`:''
 let tabs=[...(git?[['changes','变更',inf?.issue?null:inf?.changes.length],['history','最近提交',inf?.issue?null:inf?.log.length]]:[]),['assets',dev?'项目资料':'项目文件',assets.length],...(dev?[['docs',git?'仓库文档':'目录文档',inf?.docs.length]]:[])]
 if(!projectTab||!tabs.some(x=>x[0]===projectTab))projectTab=dev&&!git&&!assets.length?'docs':tabs[0][0]
 let banner=inf?.issue||p.issue
 if(bp(p.id)?.tree&&bp(p.id).tree!==t.id)banner='上次工作树不可用，现显示主目录。请核对路径。'
 el.innerHTML=`<div class="pcontent"><div class="prhead"><div class="pcrumb">${ic(bIcons[p.kind],16)}<span>${boards[p.kind]}</span>${ic('chevron-right',13)}${esc(p.parent)}${p.tech?'<span class="tech">'+esc(p.tech)+'</span>':''}<div class="flex"></div>${pbtn('favorite','star','',isFavorite?'取消收藏':'收藏项目','star '+(isFavorite?'filled':''))}${pbtn('alias','ellipsis','','项目名称和可见性')}</div>
 <div class="prname"><h2 class="cut" title="${esc(displayName(p))}">${esc(displayName(p))}</h2><div class="pactions">${entry}${openDir}</div></div>
 ${branch}
 <button data-act="pr-path" class="workpath" title="复制路径 · ${esc(t.path)}"><span class="cut">${esc(t.path)}</span>${ic('copy',14)}</button>
 ${banner?'<div class="warning">'+ic('triangle-alert',15)+esc(banner)+'</div>':''}
 </div>
 <div id="nextbox"><div class="nextline">${ic('list-todo',18)}<b>接下来</b><small>${tasks.filter(x=>!x.done).length||''}</small><div class="flex"></div>${pbtn('brief','clipboard-list','续做说明','预览并复制上下文','handoff')}</div>
 <div class="ptasks">${tasks.filter(u=>!u.done).map(taskLine).join('')}</div>
 <form id="nextform"><span>${ic('plus',16)}</span><input id="next" data-tree="${t.id}" type="text" maxlength="800" autocomplete="off" placeholder="${p.trees.length>1?'给当前工作树加一条待办':'添加待办'}" value="${esc(prDrafts.get(t.id)||'')}"><button type="submit" title="按回车添加">${ic('corner-down-left',16)}</button></form>
 ${tasks.some(x=>x.done)?`<details class="done"><summary>已完成 ${tasks.filter(x=>x.done).length}</summary>${tasks.filter(x=>x.done).map(taskLine).join('')}</details>`:''}
 </div>
 <div class="ptabs">${tabs.map(([k,n,v])=>pbtn('tab','',n+(v!=null?' <small>'+v+'</small>':''),n,k===projectTab?'chosen':'',k)).join('')}<div class="flex"></div>${pbtn('attach','paperclip','关联文件','关联本地文件','text')}</div>
 <div id="projectpane"></div></div>`
 if($('#worktree'))$('#worktree').onchange=e=>changeProject(p.id,e.target.value)
 $('#nextform').onsubmit=e=>{e.preventDefault();addTask()}
 $('#next').oninput=e=>prDrafts.set(t.id,e.target.value)
 if(focus&&keep){$('#next').focus({preventScroll:true});$('#next').setSelectionRange(pos,pos)}
 paintProjectTab(p,t,inf,assets)
 el.scrollTop=keep?y:0
 if(dev&&!inf)getInfo(p,t)
}
function taskLine(u){
 return `<div class="taskline ${u.done?'checked':''}">${pbtn('task-check',u.done?'circle-check':'circle','',u.done?'重新打开':'完成','',u.id)}<span>${esc(u.text)}</span>${pbtn('task-edit','pencil','','编辑待办','taskedit',u.id)}</div>`
}
function addTask(){
 let text=$('#next').value.trim();if(!text)return
 let p=current(),t=actTree()
 board.filter=band;board.selected=p.id
 board.tasks.push({id:crypto.randomUUID(),tree:t.id,project:p.id,name:displayName(p),path:t.path,label:t.label,text,done:false,time:Date.now()})
 prDrafts.delete(t.id);$('#next').value='';touch(p);pSave();render();$('#next')?.focus()
}
function drawPending(){
 const keys=query.toLowerCase().trim().split(/\s+/),remaining=board.tasks.filter(t=>!t.done)
 let shown=remaining.filter(t=>keys.every(k=>[t.label,t.path,t.name,t.text,projectOf(t.project)&&displayName(projectOf(t.project))].join(' ').toLowerCase().includes(k)))
 const groups=new Map()
 for(let t of shown){let key=t.project+t.tree;if(!groups.has(key))groups.set(key,[]);groups.get(key).push(t)}
 $('#projects').innerHTML=`<div class="pendingWrap"><div class="pendingArea"><div class="ptitle"><h1>我的待办</h1><small class="count">${shown.length}</small></div>
 ${[...groups.values()].map(arr=>{
 let first=arr[0],p=projectOf(first.project),t=p?.trees.find(k=>k.id===first.tree)
 return `<div class="todoBlock"><div class="todoHead">${p?pIcon(p):ic('circle-alert',20)}<div><b>${esc(p?displayName(p):first.name)}</b><span class="cut" title="${esc(first.path)}">${esc(p&&t?(p.kind==='dev'?t.label+' · ':'')+t.path:first.path)}</span></div><span class="flex"></span>${t?pbtn('task-go','arrow-up-right','回到项目','','light',first.id):'<small>来源不可用</small>'}</div>${arr.map(taskLine).join('')}</div>`
 }).join('')||empty('list-checks',query?'没有匹配的待办':'没有未完成的待办','',btn('page','folder-kanban','查看项目','','light','board'))}
 ${board.tasks.some(u=>u.done)?`<details class="done"><summary>已完成 ${board.tasks.filter(u=>u.done).length}</summary>${board.tasks.filter(u=>u.done).reverse().map(u=>taskLine({...u,text:(projectOf(u.project)?displayName(projectOf(u.project)):u.name)+' · '+u.text})).join('')}</details>`:''}
 </div></div>`
}
