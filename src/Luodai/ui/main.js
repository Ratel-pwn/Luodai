'use strict'
const $=(s,el=document)=>el.querySelector(s), $$=(s,el=document)=>[...el.querySelectorAll(s)]
const esc=s=>String(s??'').replace(/[&<>"']/g,c=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]))
const ic=(n,size=17)=>`<svg width="${size}" height="${size}" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">${icons[n]||icons.file}</svg>`
const btn=(act,icon,label='',tip='',cls='',id='')=>`<button type="button" data-act="${act}" data-id="${esc(id)}" title="${esc(tip||label)}" aria-label="${esc(tip||label)}" class="${cls} ${label?'':'icon'}">${icon?ic(icon):''}${label}</button>`
const fmt=n=>n<1024?n+' B':n<1048576?(n/1024).toFixed(n>102400?0:1)+' KB':n<1073741824?(n/1048576).toFixed(1)+' MB':(n/1073741824).toFixed(2)+' GB'
const pad=n=>('0'+Math.floor(n)).slice(-2)
const tc=(s,sub=false)=>!isFinite(s)?'--:--':(s>=3600?Math.floor(s/3600)+':':'')+pad(s/60%60)+':'+pad(s%60)+(sub?'.'+Math.floor(s*10+.0001)%10:'')
const dateText=(t,full=false)=>{let d=new Date(t),today=new Date(),yesterday=new Date();yesterday.setDate(today.getDate()-1)
 let d0=(d.getFullYear()!=today.getFullYear()||full?d.getFullYear()+'年':'')+(d.getMonth()+1)+'月'+d.getDate()+'日'
 return full?d0+'  '+pad(d.getHours())+':'+pad(d.getMinutes()):d.toDateString()==today.toDateString()?'今天':d.toDateString()==yesterday.toDateString()?'昨天':d0}
const src=id=>state.sources.find(s=>s.id===id)||ownSource(id)||{name:'来源不可用',icon:'folder'}
const item=id=>files.get(id)
const choice=f=>({id:f.id,name:f.name,stamp:f.stamp,path:f.path,source:f.source})
const inBag=f=>state.bag.some(c=>c.id==f.id&&c.stamp==f.stamp)
const pinned=f=>state.pins.some(c=>c.id==f.id&&c.stamp==f.stamp)
const marked=f=>state.notes.filter(n=>n.id==f.id&&n.stamp==f.stamp)
const avail=c=>item(c.id)?.stamp===c.stamp
const mediaUrl=f=>'/file/'+f.id+'?v='+f.stamp
const typeName={all:'全部',image:'图片',video:'视频',audio:'音频',doc:'文档',other:'其他'}
const typeIcon={image:'image',video:'film',audio:'music',doc:'file-text',other:'file-box'}
const sectionNames={all:'全部文件',pins:'已定稿',notes:'改稿批注'}
let state,files=new Map(),errors={},groups=[],visible=[],page='all',type='all',query='',stackOnly=false,order='time',sel='',modal='',drawer=false,showN=60,scanning=false,ready=false,hot=false,busy=false,focusBefore,noticeClock,scanTime=0
let callNum=0, callbacks=new Map()
function api(op,arg=null){return new Promise((resolve,reject)=>{const call=++callNum;callbacks.set(call,{resolve,reject});window.chrome.webview.postMessage({op,arg,call})})}
chrome.webview.addEventListener('message',e=>{
 const m=e.data
 if(m.eventName){
   if(m.eventName==='focus'&&!modal){$('#q').focus();$('#q').select()}
   if(m.eventName==='activated'&&ready&&!modal&&Date.now()-scanTime>3000){scan();boardRefresh()}
   if(m.eventName==='size')document.body.classList.toggle('max',m.maximized)
   if(m.eventName==='progress'&&$('#progress')){$('#progress').value=m.n;$('#percent').textContent=m.n+'%'}
   if(m.eventName==='busy')toast('请先等待打包完成或取消打包')
   return
 }
 let cb=callbacks.get(m.call);if(!cb)return; callbacks.delete(m.call)
 if(m.error)cb.reject(Error(m.error));else cb.resolve(m.data)
})
function toast(txt,ms=2450){
 let el=$('#toast');clearTimeout(noticeClock);el.textContent=txt;el.classList.add('on');noticeClock=setTimeout(()=>el.classList.remove('on'),ms)
}
window.addEventListener('unhandledrejection',e=>toast(e.reason.message||'操作失败',3600))
const save=async()=>{
 try{
    hot=await api('save',state);updateShortcut()
    if($('#toast').textContent.startsWith('记录未保存 · '))$('#toast').classList.remove('on')
 }catch(err){toast('记录未保存 · '+err.message,5500);throw err}
}
function zhInt(s){if(/^\d+$/.test(s))return Number(s)
 let total=0,part=0
 for(let ch of s){if('十百千'.includes(ch)){total+=(part||1)*({十:10,百:100,千:1000}[ch]);part=0}else part=part*10+(ch==='两'?2:Math.max(0,'零一二三四五六七八九'.indexOf(ch)))}
 return total+part}
const verRE=/(?:第([零一二三四五六七八九十百千两\d]+)版|(?:version|v)\s*(\d{1,4}(?:\.\d+){0,3})(?![\dA-Za-z]))/i
const ratioRE=/(?:[ _\-（(])(\d{1,4})[x×X：:](\d{1,4})[）)]?$/
function index(list){
 files=new Map(list.map(f=>[f.id,f]));let buckets=new Map()
 for(let f of list){
   let stem=f.name.slice(0,-f.ext.length-1),dir=f.path.slice(0,-f.name.length).replace(/\\/g,'/'),ver=stem.match(verRE),rat=stem.match(ratioRE)
   let clean=s=>s.replace(/^[ _\-·.（）()]+|[ _\-·.（）()]+$/g,'')
   f.stem=stem;f.ver=ver?(ver[1]?String(zhInt(ver[1])):ver[2]):''
   f.ratio=rat?rat[1]+':'+rat[2]:''
   let title=ver?clean(stem.replace(verRE,' ')).replace(/[-_ ]{2,}/g,' · '):rat?clean(stem.replace(ratioRE,'')):stem
   if(!title)title=stem
   let scoped=dir.replace(/[^/]+\/$/,leaf=>leaf.replace(verRE,'#'))
   let key=(!ver&&!rat)?f.id:[f.source,scoped,title,f.ext,ver?'v':'r'].join('\t').toLowerCase()
   if(!buckets.has(key))buckets.set(key,{id:f.id,items:[],title,kind:ver?'ver':rat?'ratio':'one',time:f.time})
   const g=buckets.get(key);g.items.push(f);f.group=g
   f.search=[f.path,src(f.source).name,f.ver?'v'+Number(f.ver)+' 第'+Number(f.ver)+'版':'',f.ratio,dateText(f.time),typeName[f.type],...marked(f).map(n=>n.text)].join(' ').toLowerCase()
 }
 groups=[...buckets.values()]
 for(let g of groups){
   if(g.kind==='ver')g.items.sort((a,b)=>b.ver.localeCompare(a.ver,'en',{numeric:true})||b.time-a.time)
   if(g.kind==='ratio')g.items.sort((a,b)=>['16:9','4:3','3:4','9:16',a.ratio].indexOf(a.ratio)-['16:9','4:3','3:4','9:16',b.ratio].indexOf(b.ratio))
   g.first=g.items[0]; if(g.items.length===1)g.title=g.first.stem
 }
}
function higher(f){let g=f.group;return g.kind==='ver'&&g.first.ver.localeCompare(f.ver,'en',{numeric:true})>0?g.first:null}
let signature=''
async function scan(force=false){
 if(scanning)return
 scanning=true;$('#toptools').classList.add('spinning')
 try{
   let r=await api('scan'),hash=r.files.map(f=>f.id+f.stamp+f.source).join('/')+JSON.stringify(r.errors)
   if((hash!==signature||force||!ready)&&modal!=='review'){
     let prev=ready;signature=hash;errors=r.errors;index(r.files);ready=true;render()
     if(force&&prev&&!prPage)toast('已刷新 · '+files.size+' 份文件')
   }
   scanTime=Date.now()
 }finally{scanning=false;$('#toptools').classList.remove('spinning')}
}
function viewData(){
 const keys=query.toLowerCase().trim().split(/\s+/).filter(Boolean)
 let out=[]
 for(let g of groups){
   if(stackOnly&&g.items.length<2)continue
   let list=g.items.filter(f=>(page==='all'||(page==='pins'&&pinned(f))||(page==='notes'&&marked(f).length)||page===f.source)&&(type==='all'||f.type===type)&&keys.every(k=>f.search.includes(k)))
   if(!list.length)continue
   if(page==='pins'||page==='notes')for(let f of list)out.push({f,g,time:f.time,single:true})
   else out.push({f:list[0],g,time:g.time,single:false})
 }
 if(order==='size')out.sort((a,b)=>b.f.size-a.f.size)
 if(order==='name')out.sort((a,b)=>a.g.title.localeCompare(b.g.title,'zh-CN',{numeric:true}))
 if(order==='time')out.sort((a,b)=>b.time-a.time)
 return out
}
function head(){
 $('.brand').innerHTML=logo+'落袋'
 $('#search').innerHTML=ic('search',18)+'<input id="q" autocomplete="off" spellcheck="false" placeholder="搜文件名、项目或批注"><kbd title="搜索">Ctrl K</kbd>'+btn('clearq','x','','清空搜索','quiet')
 $('#toptools').innerHTML=btn('refresh','refresh-cw','','刷新  F5','quiet')+btn('settings','settings-2','','目录和快捷键','quiet')
 $('.win').innerHTML=btn('win','minus','','最小化','','min')+btn('win','square','','最大化 / 还原','','max')+btn('win','x','','关闭','','close')
 $('#edges').innerHTML=['w','e','n','nw','ne','s','sw','se'].map((d,i)=>`<i class="edge ${d}" data-edge="${i+10}" style="cursor:${d}-resize"></i>`).join('')
 $('#q').oninput=e=>{query=e.target.value;$('#search').classList.toggle('filled',!!query);if(prPage){if(prPending)drawPending();else resetProjects();return}resetGrid()}
 $('#scroll').onscroll=()=>{let el=$('#scroll');if(el.scrollTop+el.clientHeight>el.scrollHeight-360&&visible.length>showN){showN+=60;paintGrid()}}
}
function nav(){
 function link(id,icon,label,count='',mark=false){return `<button class="navlink ${page===id?'active':''}" data-act="page" data-id="${esc(id)}"><span class="navico ${esc(icon)}">${ic(icon,18)}</span><span class="cut">${esc(label)}</span>${mark?ic('circle-alert',15):count?`<small>${count}</small>`:''}</button>`}
 const bag=state.bag,weight=bag.reduce((n,c)=>n+(item(c.id)?.size||0),0)
 const count=bag.length
 $('nav').innerHTML=`<div class="navlist">${link('board','folder-kanban','我的项目')}${link('todos','list-todo','我的待办',board?.tasks.filter(t=>!t.done).length)}<div class="navdivider"></div>${link('all','layers','全部文件')}${link('pins','badge-check','已定稿',state.pins.length,state.pins.some(p=>!avail(p)||higher(item(p.id))))}${link('notes','notebook-pen','改稿批注',state.notes.length)}
 <div class="navlabel">文件来源${btn('pick','plus','','添加本地目录','quiet')}</div>
 ${state.sources.filter(s=>s.enabled).map(s=>link(s.id,s.icon,s.name,'',errors[s.id])).join('')}
 </div>
 <div class="navbottom">
 <button class="bag ${count?'full':''}" data-act="bag" title="打开交付袋  Ctrl B">
 <span class="bagtop">${ic('shopping-bag',19)} 交付袋 <span>${count}</span></span>
 <span class="bagfoot">${count?fmt(weight):'添加文件后打包'}${ic('arrow-right',15)}</span></button>
 <button data-act="settings" class="local">${ic(Object.keys(errors).length?'circle-alert':'hard-drive',15)}${Object.keys(errors).length?'检查来源':files.size+' 份本地文件'}${ic('chevron-right',14)}</button></div>`
}
function toolbar(){
 let title=sectionNames[page]||src(page).name
 $('#bar').innerHTML=`<div class="barline"><h1 class="cut">${esc(title)}</h1><span class="count">${visible.length}</span><div class="flex"></div>
 <label class="sort" title="排序方式">${ic('arrow-down-wide-narrow',16)}<span>${({time:'修改时间',size:'文件大小',name:'名称'})[order]}</span>${ic('chevron-down',13)}<select id="sort" aria-label="排序方式">${Object.entries({time:'修改时间',size:'文件大小',name:'名称'}).map(([k,v])=>`<option value="${k}" ${k===order?'selected':''}>${v}</option>`).join('')}</select></label>
 <div class="switch">${btn('view','layout-grid','','网格',state.view==='grid'?'on':'','grid')}${btn('view','list','','列表',state.view==='list'?'on':'','list')}</div></div>
 <div class="filters">${Object.entries(typeName).map(([t,l])=>btn('type','',l,'',type===t?'chosen':'',t)).join('')}<div class="flex"></div>${btn('stack','layers-2','多版本','仅看多版本或多规格',stackOnly?'chosen':'')}</div>`
 $('#sort').onchange=e=>{order=e.target.value;resetGrid()}
}
let meta=new Map(),pending=new Map()
function waveSVG(w){return `<svg class="wave" viewBox="0 0 300 112" preserveAspectRatio="none">${w.map((h,i)=>`<rect x="${3*i}" y="${56-h/2}" width="1.95" height="${h}" rx=".98" fill="currentColor"/>`).join('')}</svg>`}
function fallback(f){
 const isDoc=f.type==='doc'||f.type==='other'
 let name=f.ext==='xlsx'||f.ext==='csv'?'file-spreadsheet':f.ext==='pptx'?'presentation':f.ext==='zip'?'file-archive':typeIcon[f.type]
 return `<div class="fileicon">${ic(name,36)}${isDoc?'<b>'+f.ext.toUpperCase()+'</b>':''}</div>`
}
const signatureOf=f=>f.id+'_'+f.stamp
function applyMeta(el,f,m){
 if(!el.isConnected||el.dataset.thumb!==f.id||el.dataset.ready===f.stamp)return
 el.dataset.ready=f.stamp
 el.classList.toggle('tall',!!m.h&&m.h>m.w*1.06&&!el.closest('.collage')&&!el.classList.contains('big'))
 if(el.classList.contains('tall')&&m.image)el.style.setProperty('--photo','url('+m.image+')')
 if(m.image)el.innerHTML=`<img draggable="false" alt="" src="${m.image}">`
 else if(m.wave)el.innerHTML=waveSVG(m.wave)
 else if(f.ext==='svg')el.innerHTML=`<img draggable="false" alt="" src="${mediaUrl(f)}">`
 else el.innerHTML=fallback(f)
 if(m.duration&&!el.classList.contains('big'))el.insertAdjacentHTML('beforeend',`<span class="duration">${tc(m.duration)}</span>`)
 $$('[data-spec="'+f.id+'"]').forEach(n=>n.textContent=spec(f,m))
}
function spec(f,m){return [f.ext.toUpperCase(),m?.w?m.w+' × '+m.h:'',m?.duration?tc(m.duration):'',fmt(f.size)].filter(Boolean).join('  ·  ')}
const observer=new IntersectionObserver(entries=>{for(let ent of entries){
 if(!ent.isIntersecting||!ent.target.isConnected)continue
 let el=ent.target;observer.unobserve(el)
 let f=item(el.dataset.thumb);if(!f)continue
 if(!['image','audio','video'].includes(f.type))continue
 let key=signatureOf(f)
 if(meta.has(key)){applyMeta(el,f,meta.get(key));continue}
 if(!pending.has(key))pending.set(key,api('thumb',f.id).catch(()=>({})).then(m=>{meta.set(key,m);pending.delete(key);if(meta.size>450)meta.delete(meta.keys().next().value);return m}))
 pending.get(key).then(m=>applyMeta(el,f,m))
}},{rootMargin:'240px'})
function observe(){observer.disconnect();$$('[data-thumb]').forEach(el=>observer.observe(el))}
function thumb(f,cls=''){return `<div class="thumb ${cls} ${f.type} ext-${f.ext} color-${parseInt(f.id.slice(-2),16)%5}" data-thumb="${f.id}">${fallback(f)}</div>`}
function aspectOrder(f){
 let [w,h]=f.ratio.split(':'),a=w/h
 return a<1?(a>.65?-3:4):-a
}
function card({f,g,single}){
 let multi=g.items.length>1&&!single,active=single?sel===f.id:g===item(sel)?.group
 let title=multi?g.title:f.stem
 let pic=multi&&g.kind==='ratio'&&g.items.length>=3&&state.view==='grid'?`<div class="collage">${[...g.items].sort((a,b)=>aspectOrder(a)-aspectOrder(b)).slice(0,3).map(x=>thumb(x)).join('')}</div>`:thumb(f)
 let status=pinned(f)?'badge-check':marked(f).length?'notebook-pen':''
 return `<article tabindex="0" class="card ${active?'selected':''}" data-act="select" data-id="${f.id}" title="${esc(f.name)}" draggable="true">
 <div class="art">${pic}
 ${multi?`<span class="stack">${ic('layers-2',13)}${g.items.length} ${g.kind==='ratio'?'种规格':'版'}</span>`:''}
 ${f.type==='video'?'<span class="play">'+ic('play',14)+'</span>':''}
 ${btn('togglebag',inBag(f)?'check':'plus','',inBag(f)?'移出交付袋':'加入交付袋','add '+(inBag(f)?'in':''),f.id)}
 </div>
 <div class="cardwords"><div class="name">${status?ic(status,15):''}<b class="cut">${esc(title)}</b></div>
 <div class="cardmeta"><span class="cut">${esc(src(f.source).name)}</span> <i></i> ${f.ext.toUpperCase()}${f.ver?'<i></i>'+esc('v'+f.ver):''}</div></div>
 <div class="rowmeta">${multi?'<span>'+g.items.length+(g.kind==='ratio'?' 种规格':' 版')+'</span>':''}${fmt(f.size)}</div>${btn('togglebag',inBag(f)?'check':'plus','',inBag(f)?'移出交付袋':'加入交付袋','rowadd '+(inBag(f)?'in':''),f.id)}</article>`
}
function empty(icon,title,help,action=''){return `<div class="empty">${ic(icon,39)}<strong>${title}</strong><p>${help}</p>${action}</div>`}
function paintGrid(){
 let parts=[],last=''
 let invalid=page==='pins'?state.pins.filter(c=>!avail(c)):page==='notes'?state.notes.filter(n=>!avail(n)):[]
 if(invalid.length)parts.push(btn('stale','triangle-alert',invalid.length+' 条记录对应的文件已改动或不可用','','orphan'))
 for(let v of visible.slice(0,showN)){
   let day=dateText(v.time)
   if(order==='time'&&last!==day){last=day;let d=new Date(v.time);parts.push(`<div class="day">${day}${['今天','昨天'].includes(day)?'<small>'+(d.getMonth()+1)+' 月 '+d.getDate()+' 日</small>':''}</div>`)}
   parts.push(card(v))
 }
 if(!visible.length)parts.push(!ready?empty('loader','读取中…',''):query||type!=='all'||stackOnly?empty('search','没有匹配的作品','',btn('reset','rotate-ccw','清除筛选','','light')):page==='pins'?empty('badge-check','还没有定稿','选中作品，点击「定稿」保留这个版本。'):page==='notes'?empty('notebook-pen','还没有批注','打开预览，在画面或时间点上记录修改。'):empty('folder-plus','当前目录没有可展示的文件','',btn('settings','folder-plus','管理来源','','light')))
 $('#grid').className=state.view;$('#grid').innerHTML=parts.join('')
}
function details(){
 const f=item(sel),el=$('aside');document.body.classList.toggle('drawer',!!f&&drawer)
 if(!f){el.innerHTML='';document.body.classList.add('noDetail');return}
 document.body.classList.remove('noDetail')
 const g=f.group,multi=g.items.length>1,versions=g.kind==='ver',notes=marked(f),old=higher(f)
 let pin=state.pins.find(c=>g.items.some(x=>c.id===x.id))
 let warn=(pin&&!avail(pin))?'定稿文件已改动，请重新核对':(pin&&higher(item(pin.id)))?'定稿后出现更高版本':old?'还有更高版本 v'+old.ver:''
 el.innerHTML=`<div class="inshead"><label>作品详情</label><div class="flex"></div>${btn('path','link-2','','复制绝对路径','quiet',f.id)}${btn('folder','folder-open','','在文件夹中定位','quiet',f.id)}${btn('back','x','','关闭详情','quiet closeDetail')}</div>
 <div class="inside">
 <button class="hero" data-act="preview" title="预览和批注  空格" data-id="${f.id}" draggable="true">${thumb(f,'big')}<span>${ic(f.type==='video'||f.type==='audio'?'play':'expand',17)}</span></button>
 <h2>${esc(f.name)}</h2>
 <div class="detailspec" data-spec="${f.id}">${spec(f,meta.get(signatureOf(f)))}</div>
 <div class="mainact">${btn('togglebag',inBag(f)?'check':'shopping-bag',inBag(f)?'已在交付袋':'加入交付袋',inBag(f)?'点击移出交付袋':'加入交付袋  B',inBag(f)?'good':'primary',f.id)}${btn('pin','badge-check',pinned(f)?'已定稿':'定稿',pinned(f)?'取消定稿':'标记为定稿',pinned(f)?'good':'light',f.id)}</div>
 <div class="quick">${btn('copy','copy','复制文件','复制文件  Ctrl C','',f.id)}${(f.ext==='html'||f.ext==='htm'?'':btn('open','external-link','打开','用默认应用打开','',f.id))}${btn('preview','notebook-pen',notes.length?'批注 '+notes.length:'批注','预览和批注  空格','',f.id)}</div>
 ${warn?`<div class="warning">${ic('circle-alert',15)}${warn}</div>`:''}
 ${multi?`<div class="related"><div class="sectline"><b>${versions?'历史版本':'同组规格'} <small>${g.items.length}</small></b><div class="flex"></div>${btn('compare','columns-2','对比','','text',f.id)}${!versions?btn('addgroup','plus','整组入袋','','text',f.id):''}</div>
 <div class="vlist">${g.items.map(x=>`<button class="version ${x===f?'active':''}" data-act="version" data-id="${x.id}" title="${esc(x.name)}">${thumb(x,'mini')}<div class="vinfo"><b>${versions?'v'+x.ver:x.ratio} ${pinned(x)?ic('badge-check',15):''}${inBag(x)?ic('shopping-bag',14):''}</b><span>${versions?dateText(x.time)+' '+pad(new Date(x.time).getHours())+':'+pad(new Date(x.time).getMinutes()):x.ext.toUpperCase()+' · '+fmt(x.size)}</span></div>${x===f?ic('check',17):''}</button>`).join('')}</div></div>`:''}
 <div class="origin"><div>${ic(src(f.source).icon,15)}<span>${esc([src(f.source).name,f.dir].filter(Boolean).join(' / '))}</span></div>
 <div>${ic('clock-3',15)}${dateText(f.time,true)}</div><button class="path" data-act="folder" data-id="${f.id}" title="${esc(f.path)}">${esc(f.path.slice(0,-f.name.length-1))}</button></div>
 </div>`
}
function render(){
 buildProjects()
 if(prPage){
   let scroll=$('.navlist')?.scrollTop||0,top=$('#projectDetail')?.scrollTop||0,side=$('#projectsList')?.scrollTop||0,typing=document.activeElement?.id==='next',caret=$('#next')?.selectionStart
   nav();drawBoard();observe()
   if($('#projectDetail'))$('#projectDetail').scrollTop=top
   if($('#projectsList'))$('#projectsList').scrollTop=side
   if($('.navlist'))$('.navlist').scrollTop=scroll
   if(typing&&$('#next')){$('#next').focus({preventScroll:true});$('#next').setSelectionRange(caret,caret)}
   return
 }
 let s=$('#scroll').scrollTop,oldPos=$('.inside')?.scrollTop||0,navPos=$('.navlist')?.scrollTop||0
 visible=viewData()
 if(!visible.some(v=>v.f.id===sel||(!v.single&&v.g===item(sel)?.group)))sel=visible[0]?.f.id||''
 nav();toolbar();paintGrid();details();observe()
 $('#scroll').scrollTop=s;$('.navlist').scrollTop=navPos
 if($('.inside'))$('.inside').scrollTop=oldPos
}
function resetGrid(){sel='';drawer=false;showN=60;$('#scroll').scrollTop=0;render();if($('.inside'))$('.inside').scrollTop=0}
function resetFilters(){type='all';query='';stackOnly=false;$('#q').value='';$('#search').classList.remove('filled');resetGrid()}
function select(id,open=true){
 let prior=item(sel)
 sel=id;drawer=open
 $$('.card').forEach(el=>el.classList.toggle('selected',el.dataset.id===id||(!['pins','notes'].includes(page)&&item(el.dataset.id)?.group===item(id)?.group)))
 let pos=prior?.group===item(id)?.group?$('.inside')?.scrollTop||0:0
 details();observe();if($('.inside'))$('.inside').scrollTop=pos
}
