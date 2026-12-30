
function paintProjectTab(p,t,inf,assets){
 let box=$('#projectpane');if(!box)return
 let out=''
 const iconBtn=(a,file)=>pbtn(a,'code-xml','','在 VS Code 中打开','toCode',file)
 if(projectTab==='assets'){
   let extras=board.links.filter(l=>l.project===t.id)
   let rows=assets.map(f=>{
     let link=extras.find(x=>normal(x.path)===normal(f.path))
     let old=higher(f),v=f.group.items.length>1
     return `<div class="projectfile">
       <button data-act="preview" data-id="${f.id}" class="pfiletitle" title="预览 · ${esc(f.path)}">${thumb(f,'mini')}<div><b class="cut">${esc(f.name)}</b><small>${shortDate(f.time)} · ${fmt(f.size)}${old?' · 有新版 v'+old.ver:''}${marked(f).length?' · '+marked(f).length+' 条批注':''}</small></div></button>
       ${v?btn('compare','columns-2','','对比版本','',f.id):''}${btn('pin','badge-check','',pinned(f)?'取消定稿':'定稿',pinned(f)?'saved':'',f.id)}
       ${btn('togglebag',inBag(f)?'check':'shopping-bag','',inBag(f)?'移出交付袋':'加入交付袋',inBag(f)?'saved':'',f.id)}
       ${pbtn('file-menu','ellipsis','','更多操作','',f.id)}</div>`
   })
   let missing=extras.filter(l=>!assets.some(f=>normal(f.path)===normal(l.path)))
   out=rows.join('')+missing.map(l=>`<div class="warning"><span class="cut" title="${esc(l.path)}">${esc(lastName(l.path))} · 无法读取</span><div class="flex"></div>${pbtn('unlink','','取消关联','','text',l.path)}</div>`).join('')
   if(!out)out=empty('paperclip','暂无关联资料','',pbtn('attach','plus','选择本地文件','','light'))
 }else if(!inf)out='<div class="loading">正在读取工作目录…</div>'
 else if(projectTab==='changes'){
   const staged=inf.changes.filter(x=>!['?',' '].includes(x.status[0])).length
   const fresh=inf.changes.filter(x=>x.status==='??').length
   const work=inf.changes.filter(x=>!['?',' '].includes(x.status[1])).length
   const tags={M:'修改',A:'新增',D:'删除',R:'改名',C:'复制',U:'冲突',T:'类型', '?':'未跟踪'}
   let summary=[[staged,'暂存'],[work,'未暂存'],[fresh,'未跟踪']].filter(x=>x[0]).map(x=>x.join(' 项')).join('　')
   out=inf.changes.length?`<div class="changestats">${summary}${inf.changes.length>350?' · 仅列前 350 项':''}</div>`+inf.changes.slice(0,350).map(c=>{
      let s=c.status,flag=s==='??'?'?':s.includes('U')||s==='AA'||s==='DD'?'U':s.trim().at(-1)
      let label=flag==='U'?'冲突':s==='??'?'未跟踪':s[1]===' '?'已暂存':s[0]===' '?'未暂存':'部分暂存'
      let title=(c.prior?c.prior+' → ':'')+c.path
      return `<div class="gitfile"><button class="change" data-act="pr-diff" data-id="${esc(c.path)}" title="${esc(title+' · '+label)}"><span class="flag ${flag==='?'?'new':flag}">${tags[flag]||flag}</span><span class="cut">${esc(title)}</span>${label==='已暂存'||label==='部分暂存'?'<small>'+label+'</small>':''}</button>${flag!=='D'?iconBtn('codefile',c.path):''}</div>`
   }).join(''):inf.issue?'<p class="loading">无法确定当前改动</p>':`<div class="clean">${ic('circle-check',18)}没有待提交的改动</div>`
   if(!inf.changes.length&&inf.log.length)out+=`<div class="lastlog">最近提交</div>`+commitRows(inf.log.slice(0,4))
 }else if(projectTab==='history'){
   out=commitRows(inf.log)||'<div class="loading">暂无可读提交</div>'
 }else{
   out=inf.docs.map(rel=>{
      let path=t.path+'\\'+rel,f=assets.find(x=>normal(x.path)===normal(path))
      return `<div class="gitfile"><button class="change" data-act="${f?'preview':'pr-codefile'}" data-id="${esc(f?.id||rel)}" title="${esc(rel)}">${ic('file-text',16)}<span class="cut">${esc(rel)}</span></button>${f?btn('preview','eye','','预览','',f.id):pbtn('linkdoc','paperclip','关联','加入项目资料','',''+rel)}${iconBtn('codefile',rel)}</div>`
   }).join('')||empty('file-text','暂未找到文档','查找范围为根目录和常见文档目录。')
   if(inf.docs.length>=160)out+='<div class="changestats">显示最近的 160 份文档</div>'
 }
 box.innerHTML=out;observe()
}
function commitRows(log){return log.map(l=>`<div class="commitline">${ic('git-commit-horizontal',18)}<button title="复制提交号" data-act="pr-hash" data-id="${esc(l.hash)}">${esc(l.hash)}</button><span class="cut" title="${esc(l.subject)}">${esc(l.subject)}</span><time title="${dateText(l.time,true)}">${shortDate(l.time)}</time></div>`).join('')}
function boardContext(p,t,inf){
 let lines=['项目　'+displayName(p),'工作目录　'+t.path]
 if(p.git){
   if(!inf||inf.issue)lines.push('Git 状态未核实，请先检查当前分支和工作区。')
   else{
     lines.push('当前分支　'+inf.branch+(inf.head?'　'+inf.head:''))
     if(inf.log.length)lines.push('最近提交　'+inf.log[0].subject)
     lines.push('本地变更　'+inf.changes.length+' 项')
     lines.push(...inf.changes.filter(c=>!c.sensitive).slice(0,18).map(c=>'  '+c.status+' '+c.path))
     if(inf.changes.filter(c=>!c.sensitive).length<inf.changes.length)lines.push('部分路径省略，请在本地核对完整清单。')
     lines.push('继续前请先核对这个工作树，保留已有的本地改动。')
   }
 }
 const tasks=board.tasks.filter(u=>u.project===p.id&&u.tree===t.id&&!u.done)
 if(tasks.length)lines.push('','待办',...tasks.map((u,i)=>i+1+'. '+u.text))
 let docs=fileList(p,t).filter(f=>pinned(f)||board.links.some(x=>x.project===t.id&&normal(x.path)===normal(f.path)))
 if(!docs.length&&p.kind!=='dev')docs=fileList(p,t).slice(0,5)
 if(docs.length)lines.push('','相关文件',...docs.map(f=>(pinned(f)?'已定稿　':'')+f.path))
 return lines.join('\n')
}
function contextModal(p,t,inf){
 pop('context',dlgHead('续做说明')+`<div class="ctxbody"><textarea id="context" maxlength="40000" spellcheck="false">${esc(boardContext(p,t,inf))}</textarea></div><div class="dlgfoot"><small>包含本地路径，复制前可编辑。</small><div class="flex"></div>${pbtn('copycontext','copy','复制说明','','primary')}</div>`,'contextdlg')
}
function addModal(){
 const data=[['dev','开发项目','查看 Git、工作树和仓库文档'],['doc','文书项目','跟进合同、报价、报告及配套文件'],['media','影音项目','将整个文件夹作为一个项目'],['root','自动发现开发项目','识别所选目录及两层子目录中的工程'],['videos','自动发现视频项目','每个含视频的一级子目录对应一个项目']]
 pop('project-add',dlgHead('添加项目')+`<div class="choose"><label class="manualdir"><span>已有目录</span><input id="projectPath" type="text" placeholder="粘贴路径，或直接点击下方类型选择文件夹" autocomplete="off" spellcheck="false"></label>${data.map(([k,title,line])=>`<button data-act="pr-pick" data-id="${k}">${ic(bIcons[k]||'folder-search',22)}<div><b>${title}</b><small>${line}</small></div>${ic('chevron-right')}</button>`).join('')}</div>`,'small')
}
function projectManage(){
 pop('project-settings',dlgHead('项目与自动发现')+`<div class="settingsbody">
 ${board.folders.map(f=>`<div class="source"><div class="srcsymbol">${ic(bIcons[f.kind]||'folder-search')}</div><div class="sinfo"><strong>${boards[f.kind]?boards[f.kind]+'项目':'自动发现开发项目'}</strong><small>${esc(f.path)}</small></div>${pbtn('remove','minus','','移除目录，不删除文件','',f.id)}</div>`).join('')}
 ${state.sources.filter(s=>s.mode==='videos').map(s=>`<div class="source"><div class="srcsymbol">${ic('film')}</div><div class="sinfo"><strong>自动发现视频项目${s.enabled?'':' · 已停用'}</strong><small>${esc(s.path)}</small><small>${errors[s.id]?'<em>'+esc(errors[s.id])+'</em>':'每个含视频的一级子目录对应一个影音项目'}</small></div>${btn('settings','settings-2','','管理文件来源')}</div>`).join('')}
 ${board.prefs.some(p=>p.hidden)?'<h4>已隐藏的项目</h4>':''}
 ${board.prefs.filter(p=>p.hidden).map(v=>`<div class="source"><span class="cut">${esc(v.alias||v.name)}</span><div class="flex"></div>${pbtn('unhide','','恢复显示','','text',v.id)}</div>`).join('')}
 ${projectErrors.map(e=>`<div class="warning">${esc(e)}</div>`).join('')}
 <div class="pmhelp">Git 数据来自本机。查看工作树不会切换分支。项目待办与关联记录保存在「落袋数据」中。</div></div>
 <div class="dlgfoot">${btn('settings','settings-2','文件来源','','light')}<div class="flex"></div>${pbtn('add','plus','添加项目','','primary')}</div>`)
}
async function reloadProjects(){
 while(scanning||refreshWork)await new Promise(r=>setTimeout(r,50))
 await scan();await discover()
}
function editModal(name,value,op,id){
 pop('project-edit',dlgHead(name)+`<form id="editform"><div class="bodypad"><input id="rename" class="editvalue" type="text" maxlength="${op==='rename'?80:800}" autocomplete="off" value="${esc(value)}"></div><div class="dlgfoot">${op==='rename'?pbtn('hide','eye','从列表隐藏','可在项目与自动发现里恢复','text',id):''}${op==='task-save'?pbtn('task-remove','trash-2','删除待办','','text',id):''}<div class="flex"></div><button type="submit" class="primary">保存</button></div></form>`,'small')
 $('#editform').onsubmit=e=>{e.preventDefault();projectAct(op,id)}
 $('#rename').focus();$('#rename').select()
}
function showTrees(p){
 let t=treeFor(p)
 pop('trees',dlgHead('选择工作树',`<small>${p.trees.length}</small>`)+`<div class="treeList">${p.trees.map(s=>{
   const n=board.tasks.filter(u=>u.tree===s.id&&u.project===p.id&&!u.done).length
   return `<button class="worktree ${s===t?'on':''}" data-act="pr-tree" data-id="${s.id}">${ic('git-branch',18)}<div><b>${esc(s.label)} ${s.main?' · 主目录':''}${s.exists?'':' · 不可用'}</b><small>${esc(s.path)}</small></div>${n?'<span class="count">'+n+' 条待办</span>':''}${s===t?ic('check',17):''}</button>`
 }).join('')}</div>`,'treesdlg')
}
async function showPatch(arg){
 const file=arg.file
 pop('diff',dlgHead('查看变更')+`<div class="diffname">${esc(file)}</div><div id="patch" class="selectable">正在读取…</div>`,'diffdlg')
 const el=$('#patch')
 try{
   let d=await api('board-diff',arg)
   let format=(name,str)=>str?`<h4>${name}</h4><pre>${str.split('\n').map(s=>`<span class="${d.untracked?'':s.startsWith('+')?'added':s.startsWith('-')?'gone':s.startsWith('@@')?'chunk':''}">${esc(s)}\n</span>`).join('')}</pre>`:''
   el.innerHTML=format('已暂存',d.staged)+format(d.untracked?'未跟踪文件':'未暂存',d.unstaged)||'没有可显示的文本差异。'
 }catch(e){el.textContent=e.message}
}
async function projectAct(a,id){
 let p=current(),t=actTree(),task=board.tasks.find(x=>x.id===id)
 const arg={id:p?.id,tree:t?.id,file:id}
 switch(a){
 case 'filter':{
   if(prKey)recentBand.set(band,prKey)
   rememberDraft();band=id;clearQuery();prOrg='';starOnly=false;restoreInitial=false;prKey=recentBand.get(band)||'';projectTab=''
   prSeen=Math.max(65,projectFilter().findIndex(x=>x.id===prKey)+5)
   drawBoard();$('#projectsList').scrollTop=0;$('.prcard.selected')?.scrollIntoView({block:'nearest'})
   board.filter=band;board.selected=prKey;pSave();return
 }
 case 'select':return changeProject(id)
 case 'more':prSeen+=80;renderProjectLists();return
 case 'stars':starOnly=!starOnly;return resetProjects()
 case 'reset':prOrg='';starOnly=false;clearQuery();return resetProjects()
 case 'trees':return showTrees(p)
 case 'tree':dismiss();return changeProject(p.id,id)
 case 'tab':projectTab=id;return drawProject(true)
 case 'favorite':pref(p).favorite=!bp(p.id).favorite;pSave();render();$('.prcard.selected')?.scrollIntoView({block:'nearest'});return
 case 'hide':pref(p).hidden=true;dismiss();pSave();render();toast('已隐藏，可以在项目与自动发现里恢复');return
 case 'unhide':bp(id).hidden=false;pSave();render();projectManage();return
 case 'alias':return editModal('项目显示名',displayName(p),'rename',p.id)
 case 'rename':pref(p).alias=$('#rename').value.trim();dismiss();clearQuery();pSave();render();return
 case 'task-check':if(!task)return;task.done=!task.done;pSave();render();return
 case 'task-edit':return editModal('编辑待办',task.text,'task-save',id)
 case 'task-save':if(!$('#rename').value.trim())return toast('请输入待办内容');task.text=$('#rename').value.trim();dismiss();pSave();render();return
 case 'task-remove':if(task){pop('pr-remove-task',dlgHead('删除待办')+`<div class="bodypad">${esc(task.text)}</div><div class="dlgfoot">${btn('dismiss','','取消','','light')}<div class="flex"></div>${pbtn('task-delete','trash-2','确认删除','','primary',id)}</div>`,'small')}return
 case 'task-delete':if(task){board.tasks.splice(board.tasks.indexOf(task),1);dismiss();pSave();render();toast('已删除待办')}return
 case 'task-go':return changeProject(task.project,task.tree,true)
 case 'path':return copyText(t.path,'已复制工作目录')
 case 'hash':return copyText(id,'已复制提交号')
 case 'open':
    if(p.kind==='dev')await api('board-open',{...arg,with:id})
    else await api('board-folder',{path:t.path})
    touch(p);board.selected=p.id;pSave();return
 case 'codefile':return api('board-item',{...arg,with:'code'})
 case 'diff':return showPatch(arg)
 case 'brief':{
    let inf=workInfo()
    if(p.git){inf=await api('board-info',arg);if(actTree()?.id!==t.id||!prPage)return;infoMap.set(t.id,inf);drawProject(true)}
    contextModal(p,t,inf);return
 }
 case 'copycontext':await copyText($('#context').value,'已复制续做说明');dismiss();return
 case 'manage':return projectManage()
 case 'add':return addModal()
 case 'pick':{
   let r=await api('board-add',{kind:id,dir:$('#projectPath').value});if(!r)return
   if(id==='videos'){
      state.sources=r.sources;dismiss();rememberDraft();clearQuery();prOrg='';starOnly=false;band='media';restoreInitial=false
      while(scanning)await new Promise(resolve=>setTimeout(resolve,50))
      await scan(true);openBoard()
      const matches=projectFilter().filter(p=>p.entries.some(f=>f.source===r.added.id))
      if(matches.length){changeProject(matches[0].id);$('.prcard.selected')?.scrollIntoView({block:'nearest'})}
      toast(errors[r.added.id]|| (matches.length?'已发现 '+matches.length+' 个视频项目':'已添加目录，暂未发现视频项目'))
      return
   }
   if(['doc','media'].includes(id))r.selected=id+'|'+normal(r.added.path);board.folders=r.folders;dismiss();clearQuery();prOrg='';starOnly=false;band=id==='root'?'dev':id
   await reloadProjects();openBoard()
   if(id!=='root'){if(bp(r.selected))bp(r.selected).hidden=false;changeProject(r.selected);prSeen=Math.max(prSeen,projectFilter().findIndex(x=>x.id===prKey)+5);renderProjectLists();$('.prcard.selected')?.scrollIntoView({block:'center'})}
   else{resetProjects();toast('已添加自动发现目录')}
   return
 }
 case 'remove':{
   let dir=board.folders.find(f=>f.id===id)
   pop('remove-project',dlgHead('移除项目目录')+`<div class="bodypad">停止从「${esc(dir.path)}」读取项目。保留原文件与待办记录。</div><div class="dlgfoot">${pbtn('manage','','取消','','light')}<div class="flex"></div>${pbtn('confirm-remove','','移除目录','','primary',id)}</div>`,'small')
   return
 }
 case 'confirm-remove':board.folders=await api('board-remove',{id});dismiss();await reloadProjects();render();projectManage();return
 case 'attach':case 'linkdoc':case 'unlink':{
    const res=a==='attach'?await api('board-link',{id:t.id}):a==='linkdoc'?await api('board-item',{...arg,with:'link'}):await api('board-unlink',{id:t.id,path:id})
    if(!res)return
    board.links=res
    if(modal)dismiss()
    projectTab='assets';while(scanning)await new Promise(r=>setTimeout(r,50));await scan();buildProjects();render();toast(a==='unlink'?'已取消关联，原件保留':'已关联到当前项目');return
 }
 case 'file-menu':{
   let f=item(id),link=board.links.find(x=>x.project===t.id&&normal(x.path)===normal(f.path))
   pop('project-file',dlgHead('文件操作')+`<div class="bodypad selectable">${esc(f.path)}</div><div class="dlgfoot">${link?pbtn('unlink','minus','取消关联','','text',link.path):''}<div class="flex"></div>${btn('folder','folder-open','','定位文件','',id)}${btn('path','link-2','','复制路径','',id)}${btn('copy','copy','复制文件','','light',id)}${pbtn('go-file','arrow-up-right','文件详情','','primary',id)}</div>`)
   return
 }
 case 'go-file':return reveal(id)
 }
}
function boardKeys(e,k){
 if(!prPage||prPending||!current())return
 if(['arrowdown','arrowup'].includes(k)){
   e.preventDefault();const list=projectFilter(),i=list.indexOf(current())+(k==='arrowdown'?1:-1)
   if(list[i]){prSeen=Math.max(prSeen,i+2);changeProject(list[i].id);$('.prcard.selected')?.scrollIntoView({block:'nearest'})}return
 }
 if(k==='enter'&&!e.target.closest('button')){e.preventDefault();$('#next')?.focus()}
 if(e.ctrlKey&&k==='c'&&getSelection().isCollapsed){e.preventDefault();projectAct('path','')}
}
