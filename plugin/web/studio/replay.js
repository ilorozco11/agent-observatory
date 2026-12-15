(() => {
'use strict';
const {repos,metrics,stages,pad,time}=Studio;
const $=id=>document.getElementById(id), all=s=>Array.from(document.querySelectorAll(s));
const num=n=>n.toLocaleString('en-US'), round=n=>n>999999?(n/1e6).toFixed(1)+'M':n>9999?(n/1e3).toFixed(1)+'k':num(n);
const glyph={
 skill:'M12 2 15 9 22 12 15 15 12 22 9 15 2 12 9 9Z M18 2v5m-2.5-2.5h5',
 book:'M12 6C9 4 6 3 2 4v15c4-1 7 0 10 2 3-2 6-3 10-2V4c-4-1-7 0-10 2v15',
 code:'m3 5 7 6-7 6m9 1h9', mic:'M9 6a3 3 0 1 1 6 0v6a3 3 0 1 1-6 0zM5 11v1a7 7 0 0 0 14 0v-1M12 19v3',
 agents:'M9 2h6v6H9zM2 16h6v6H2zM16 16h6v6h-6zM12 8v4H5v4m14 0v-4h-7',
 tokens:'m12 3 10 5-10 5L2 8zM2 12l10 5 10-5M2 16l10 5 10-5',
 pulse:'M2 12h5l3-9 4 18 3-9h5',
 grid:'M3 3h7v7H3ZM14 3h7v7h-7ZM3 14h7v7H3ZM14 14h7v7h-7Z',
 replay:'M4 11a8 8 0 1 1 2 7M4 4v7h7',history:'M4 11a8 8 0 1 1 2 7M4 5v6h6m2-4v5l3 2',
 open:'M5 9V5h5 M14 5h5v5M19 14v5h-5M10 19H5v-5',
 expand:'M4 8V4h4m8 0h4v4m0 8v4h-4m-8 0H4v-4',
 settings:'M2 7h5m4 0h11M7 5h4v4H7zM2 17h11m4 0h5m-9-2h4v4h-4z',
 orbit:'M3 12a9 9 0 0 1 16-5M5 17a9 9 0 0 0 16-5M3 16C-1 21 11 18 17 12S23 4 15 7M10 12a2 2 0 1 1 4 0 2 2 0 1 1-4 0',
 close:'M5 5l14 14M5 19 19 5',search:'M3 10a7 7 0 1 1 14 0 7 7 0 1 1-14 0m12 5 6 6',
 info:'M3 12a9 9 0 1 1 18 0 9 9 0 1 1-18 0M12 11v6m0-10v.1',
 data:'M3 6c0-5 18-5 18 0s-18 5-18 0v12c0 5 18 5 18 0V6M3 12c0 5 18 5 18 0',
 next:'m9 5 7 7-7 7',prev:'m15 5-7 7 7 7',pause:'M8 5v14M16 5v14',play:'m6 4 13 8-13 8z'
};
function icon(name,size=16){
  return '<svg aria-hidden="true" width="'+size+'" height="'+size+'" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="'+(name==='pause'?3:1.75)+'" stroke-linecap="round" stroke-linejoin="round"><path d="'+glyph[name]+'"/></svg>'
}
all('[data-icon]').forEach(n=>n.innerHTML=icon(n.dataset.icon));
const demo=Studio.demo();
let dataset=demo,end=Studio.duration,ms=9400,idx=4,speed=1,follow=true,playing=true,loop=true;
let reduced=window.matchMedia('(prefers-reduced-motion: reduce)').matches;
const osReduce=reduced;
let history=[],base=0,frame=0,frameUI=-1,seen=[],totals={},cur=[],curStats={},series=[],saveAt=0;
let place=0,route=0,prompt='Write a friendly reply',msgTimer;
const modal=$('modal'),content=$('content');
const recipes=['scan','plan','code','test','route','finish'];
const skillNames=['pdf-reader','web-testing','design-review','data-analysis','code-writer','spreadsheet','algorithms','security-scan','release-notes','accessibility','qa-audit','prompt-builder'];
const routes=['Seat Booking','Flight Status','FAQ','Cancellation'];
const places=['Studio Pizza','Basil House','Roma Corner','The Slice','Garden Oven'];
const intro=['Đây là hộp thư hỗ trợ.','Mình muốn đổi lịch bay ngày mai.','Bạn kiểm tra giúp mình nha.'];
const storageKey='roy.studio.v1';
function persist(){
  try{localStorage.setItem(storageKey,JSON.stringify({speed,reduced,loop,history,part:dataset===demo?{ms,idx,playing,follow}:null}));}
  catch{$('disclaimer').textContent='Không lưu được trên trình duyệt này.'}
}
try{
  const x=JSON.parse(localStorage.getItem(storageKey)||'null');
  if(x){
    if([.5,1,2,4].includes(x.speed))speed=x.speed;
    if(typeof x.reduced==='boolean')reduced=osReduce||x.reduced;
    if(typeof x.loop==='boolean')loop=x.loop;
    const d=x.part;
    if(d&&Number.isInteger(d.ms)&&d.ms>=0&&d.ms<=end&&Number.isInteger(d.idx)&&repos[d.idx]){
      ms=d.ms;idx=d.idx;playing=!!d.playing;follow=!!d.follow;
    }
    if(Array.isArray(x.history))history=x.history.filter(h=>h&&Number.isInteger(h.idx)&&repos[h.idx]&&Number.isInteger(h.at)&&h.at>=0&&h.at<8640000000000000).slice(0,20);
  }
}catch{}
if(reduced)playing=false;
const orbit=orbitalMap($('orbital'),$('node-layer'),choose,{repos});
const keyLabels=['Repo','Files','Calls','Tokens','Lines'];
$('kpis').innerHTML=keyLabels.map((k,i)=>'<button class="kpi" data-act="summary" title="Tổng hợp phiên"><span>'+k+'</span><b id="k'+i+'"></b></button>').join('');
$('repo-list').innerHTML=repos.map(r=>'<button class="repo" data-act="repo" data-i="'+r.i+'" title="'+r.id+'"><span class="counter">'+pad(r.i+1)+'</span><span class="clip">'+r.id+'</span><i class="live"></i></button>').join('');
const rows=all('.repo');
$('graphs').innerHTML=metrics.map(m=>'<button data-act="chart" data-i="'+m.i+'" style="--accent:'+m.color+'" class="chart" title="'+m.description+'"><span class="line"><span>'+m.name+'</span><span></span></span><span class="graph"></span></button>').join('');
const charts=all('.chart');
const graphSVG=(values,id,color)=>{
  const n=values.length, max=Math.max(1,...values), pts=values.map((v,i)=>v===null?null:[+(i*240/(n-1)).toFixed(1),+(41-37*v/max).toFixed(1)]).filter(Boolean);
  if(!pts.length)return '';
  const first=pts[0],last=pts.at(-1);
  let path='M'+first;
  for(let i=1;i<pts.length;i++){
    const a=pts[i-1],b=pts[i],x=(a[0]+b[0])/2;
    path+=' C'+x+' '+a[1]+' '+x+' '+b[1]+' '+b;
  }
  return '<svg viewBox="0 0 244 44" preserveAspectRatio="none" aria-hidden="true"><defs><linearGradient id="'+id+'" x1="0" x2="0" y1="0" y2="1"><stop stop-color="'+color+'" stop-opacity=".32"/><stop offset="100%" stop-color="'+color+'" stop-opacity=".025"/></linearGradient></defs><path d="M0 22h240" stroke="#ffffff12" stroke-dasharray="2 4"/><path d="'+path+' V44H'+first[0]+'Z" fill="url(#'+id+')"/><path d="'+path+'" fill="none" stroke="'+color+'" stroke-width="1.35" vector-effect="non-scaling-stroke"/><circle r="2.4" cx="'+last[0]+'" cy="'+last[1]+'" fill="'+color+'"/></svg>'
};
function fly(i){
  if(i<0||i>=repos.length)return;
  idx=i;update();
}
function choose(i){
  logSelection(i);follow=false;fly(i);persist();
}
function seek(val){ms=Math.max(0,Math.min(end,Math.round(val))); base=performance.now();update();persist()}
function followIndex(){
  if(dataset===demo)return Math.min(10,Math.floor(ms*11/end));
  const last=seen.at(-1);return last?repos.findIndex(r=>r.id===last.repo):0;
}
function playback(){
  $('toggle').innerHTML=icon(playing?'pause':'play');
  $('toggle').title=playing?'Tạm dừng':'Phát tiếp';
  $('toggle').setAttribute('aria-label',$('toggle').title);
  $('speed').value=speed;
  $('source').textContent=(dataset===demo?'Demo':dataset.source==='demo'?'Tệp demo':'Tệp')+(playing?'':' · Dừng');
  $('source').toggleAttribute('data-import',dataset!==demo);
  $('follow').textContent=follow?'Auto focus':'Đã ghim';
  $('follow').setAttribute('aria-pressed',follow);
  $('follow').title=follow?'Ghim kho mã hiện tại':'Theo dõi kho mã đang chạy';
  $('seek').max=end;
  document.documentElement.toggleAttribute('data-still',reduced);
  $('disclaimer').textContent=dataset===demo?'Phiên mô phỏng cục bộ • Không kết nối API': 'Phát lại tệp cục bộ • Các tiện ích dùng dữ liệu mẫu';
}
function toggle(){
  if(ms>=end&&!playing){ms=0;follow=true}
  playing=!playing;base=performance.now();update();persist();
}
function replay(){
  playing=true;follow=true;seek(0);
}
function loopFrame(now){
  if(!base)base=now;
  if(!document.hidden&&playing&&!modal.open){
    frame+=(now-base)*speed;
    const advance=Math.floor(frame);frame-=advance;
    ms=Math.min(end,ms+advance);
    if(ms>=end){
      if(loop&&dataset===demo)ms%=end;else playing=false;
      update();persist();
    }
    if(now-frameUI>=160||frameUI===-1){update();frameUI=now}
    orbit.update(idx,ms,reduced);
    if(now-saveAt>3000){persist();saveAt=now}
  }
  base=now;requestAnimationFrame(loopFrame)
}
const set=(id,html)=>{const el=$(id);if(el._value!==html){el.innerHTML=html;el._value=html}};
function stepView(r){return '<div class="steps">'+r.steps.map((s,i)=>'<div><span>0'+(i+1)+'</span>'+s+'</div>').join('')+'</div>'}
function skillList(){
  const active=idx%skillNames.length;
  return Array.from({length:5},(_,j)=>{
    const i=(active+j)%skillNames.length;
    return '<button class="line" data-act="skills" data-i="'+i+'"><span>'+skillNames[i]+'</span><span class="bar"><i style="width:'+(96-15*j)+'%"></i></span><span>'+ (96-15*j)+'%</span></button>';
  }).join('')
}
function waveform(){
  const x=Math.floor(ms/end*57);
  return Array.from({length:57},(_,i)=>'<i class="'+(i>x?'later':'')+'" style="height:'+Math.round(11+83*Math.abs(Math.sin(.14*i+1)*Math.cos(.52*i-.3)*.54+Math.sin(i*1.38)*.42))+'%"></i>').join('')
}
function paintEvents(){
  const items=seen.slice(-5).reverse();
  return items.map(e=>'<button data-act="events" title="'+e.repo+'"><span>'+(e.ms/1000).toFixed(1)+'s</span><span class="clip">'+e.repo+'</span><span>'+e.stage+'</span></button>').join('')||'<div class="muted">Chưa có sự kiện.</div>';
}
function tokenCalc(t){
  const bytes=new TextEncoder().encode(t).length;
  return {bytes,count:Math.ceil(bytes/4)};
}
function tokenPreview(){
  const chunks=Array.from(prompt).slice(0,38);
  const range=Array.from({length:18},(_,i)=>tokenCalc(Array.from(prompt).slice(0,Math.ceil(Array.from(prompt).length*(i+1)/18)).join('')).count);
  $('promptPreview').innerHTML='<code class="clip"></code><div class="line"><span>Token ước tính</span><b style="color:var(--violet)">≈ '+num(tokenCalc(prompt).count)+'</b></div><div class="bars">'+range.map(v=>'<i style="height:'+100*v/Math.max(1,...range)+'%"></i>').join('')+'</div><div class="footline">UTF-8 / 4 · không phải BPE</div>';
  $('promptPreview').querySelector('code').textContent=chunks.join('')||'Chưa có nội dung';
}
function treeHTML(){
  const p=[[50,13],[23,49],[77,49],[27,87],[73,87]];
  return '<div class="tree"><svg viewBox="0 0 100 100" preserveAspectRatio="none" aria-hidden="true">'+p.slice(1).map(([x,y],j)=>'<path d="M50 13L'+x+' '+y+'" stroke="'+(route===j?'#ffa477':'#53505b')+'" vector-effect="non-scaling-stroke"/>').join('')+'</svg>'+p.map(([x,y],j)=>'<'+(!j?'span':'button data-act="route" data-i="'+(j-1)+'"')+' class="'+(!j?'role-label chosen':route===j-1?'chosen':'')+'" style="left:'+x+'%;top:'+y+'%">'+(j?routes[j-1]:'Triage')+'</'+(j?'button':'span')+'>').join('')+'</div><div class="footline clip">Triage / '+routes[route]+'</div>';
}
function mapHTML(){
  return '<div class="map"><svg viewBox="0 0 300 110" preserveAspectRatio="none" aria-hidden="true"><defs><pattern id="streets'+(modal.open?'2':'1')+'" width="66" height="40" patternUnits="userSpaceOnUse" patternTransform="rotate(-19)"><path d="M2 2h61v36H2z" fill="#1c3030" stroke="#354545"/><path d="M18 0v40M0 12h66" stroke="#364846"/></pattern></defs><rect width="300" height="110" fill="url(#streets'+(modal.open?'2':'1')+')"/><path d="M-4 95Q110 47 123 61T261 -7" fill="none" stroke="#435951" stroke-width="4"/><path d="M245 -10Q173 59 222 120" fill="none" stroke="#172332" stroke-width="16"/></svg>'+[[16,71],[28,34],[47,75],[66,25],[86,54]].map(([x,y],i)=>'<button data-act="place" data-i="'+i+'" aria-label="'+places[i]+'" title="'+places[i]+'" class="'+(place===i?'chosen':'')+'" style="left:'+x+'%;top:'+y+'%"><i></i></button>').join('')+'</div><div class="line footline"><span style="color:var(--mint)">'+places[place]+'</span><span>Demo map</span></div>';
}
let focusWas=-1;
function update(){
  seen=dataset.events.filter(e=>e.ms<=ms);
  if(follow)idx=followIndex();
  const r=repos[idx];cur=seen.filter(e=>e.repo===r.id);curStats=Studio.sum(cur);totals=Studio.sum(seen);series=Studio.timeline(seen,ms);
  const change=focusWas!==idx;focusWas=idx;
  orbit.update(idx,ms,reduced);
  set('k0',pad(idx+1)+'<small> / 11</small>');
  ['files','calls','tokens','lines'].forEach((f,i)=>set('k'+(i+1),innerWidth<721?round(totals[f]):num(totals[f])));
  $('elapsed').textContent=time(ms).slice(end<3600000?3:0)+' / '+time(end).slice(end<3600000?3:0);
  $('seek').value=ms;$('seek').style.setProperty('--progress',ms/end*100+'%');
  $('seek').setAttribute('aria-valuetext',time(ms));
  playback();
  const visited=new Set(seen.map(e=>e.repo));
  rows.forEach((n,i)=>{n.setAttribute('aria-pressed',i===idx);n.classList.toggle('visited',visited.has(repos[i].id))});
  if(change&&innerWidth<=720){
    const row=rows[idx],rail=$('repo-list');
    rail.scrollLeft=row.offsetLeft-rail.clientWidth/2+row.offsetWidth/2;
  }
  all('[data-panel]').forEach(panel=>panel.classList.toggle('active',panel.dataset.panel===r.panel));
  const status=['CLONE','READY','COPY','RUN'][idx%4];
  set('current','<b>'+r.id+'</b><small>'+pad(idx+1)+' / 11 &nbsp;·&nbsp; '+(dataset===demo?status:(cur.at(-1)?.stage||'NO DATA'))+' &nbsp;·&nbsp; '+round(curStats.files)+' files</small>');
  charts.forEach((b,i)=>{
    const m=metrics[i];
    b.classList.toggle('active',m.repo===idx||(idx===5&&[2,3].includes(i)));
    b.firstChild.lastChild.textContent=round(series[i].at(-1))+' '+m.unit;
    b.lastChild.innerHTML=graphSVG(series[i],'line'+i,m.color);
  });
  set('skills',skillList());
  set('recipe','<div class="file clip">'+r.file+'</div>'+stepView(r)+'<div class="rowtags"><span class="tag" style="color:var(--blue)">'+r.label+'</span><span class="tag" style="color:var(--gold)">demo</span></div>');
  set('codex','<div class="file clip">'+r.id+'</div><div class="line"><span>&gt; stage</span><span>'+(cur.at(-1)?.stage||'—')+'</span></div><div class="line"><span>&gt; files</span><span>'+num(curStats.files)+'</span></div><div class="line"><span>&gt; tokens</span><span>'+num(curStats.tokens)+'</span></div><div class="diff clip">+ '+num(curStats.lines)+' lines &nbsp;·&nbsp; '+num(curStats.errors)+' errors</div>');
  set('wave',waveform());set('quote','<p>“'+intro[Math.min(2,Math.floor(ms/end*3))]+'”</p><div class="line"><span>vi-VN · bản mẫu</span><span>'+time(ms)+'</span></div>');
  set('eventRows',paintEvents());$('eventCount').textContent=num(seen.length);
}
const statGrid=items=>'<div class="stats">'+items.map(([label,v])=>'<div><small>'+label+'</small><b>'+v+'</b></div>').join('')+'</div>';
const stats=s=>statGrid(Object.entries(s).map(([key,v])=>[key,num(v)]));
const btn=(act,t,i=0,primary=false)=>'<button class="btn'+(primary?' primary':'')+'" data-act="'+act+'" data-i="'+i+'">'+t+'</button>';
const link=i=>'<a href="'+repos[i].url+'" target="_blank" rel="noopener noreferrer">openai/'+repos[i].id+' ↗</a>';
const actions=(...list)=>'<div class="actions">'+list.join('')+'</div>';
const tr=cells=>'<tr>'+cells.map(s=>'<td>'+s+'</td>').join('')+'</tr>';
const table=(heads,body)=>'<div class="table" tabindex="0"><table><thead><tr>'+heads.map(t=>'<th>'+t+'</th>').join('')+'</tr></thead><tbody>'+body+'</tbody></table></div>';
const clock=n=>(n/1000).toFixed(3)+'s';
const focusName=()=>dataset===demo?'DEMO':(dataset.source==='demo'?'TỆP DEMO':'TỆP NHẬP');
const instructions=['Đổi sơ đồ chỗ ngồi và chọn ghế còn trống.','Đối chiếu giờ và trạng thái chuyến bay.','Tìm câu trả lời trong danh mục hướng dẫn.','Kiểm tra quy tắc hủy vé và thông báo điều kiện.'];
const close=()=>{if(modal.open)modal.close();base=performance.now()};
function notice(text){$('status').textContent=text;clearTimeout(msgTimer);msgTimer=setTimeout(()=>$('status').textContent='',2800)}
function show(title,html,focus){
  $('modal-title').textContent=title;
  content.innerHTML=html;
  if(!modal.open)modal.showModal();
  modal.scrollTop=0;
  (focus?$(focus):modal.querySelector('[data-act="close"]')).focus();
}
function logSelection(i){
  if(dataset!==demo)return;
  history=[{idx:i,at:Date.now()},...history].slice(0,20);
}
function run(i){
  const event=dataset.events.find(e=>e.repo===repos[i].id);
  if(!event)return;
  close();logSelection(i);follow=false;idx=i;playing=true;
  seek(dataset===demo?Math.ceil(i*end/11):event.ms);
  notice('Đã ghim '+repos[i].id+' · '+focusName());
}
const runButton=i=>dataset.events.some(e=>e.repo===repos[i].id)?btn('run','Phát từ kho này',i,true):'<small>Không có sự kiện cho kho này.</small>';
function showData(){
  show('Dữ liệu phiên','<p><strong class="gold">'+focusName()+'</strong> · '+num(dataset.events.length)+' sự kiện · '+clock(end)+'</p>'+
    '<p>Nhập một bản ghi đã ẩn danh để phát lại. Dữ liệu chỉ nằm trong bộ nhớ tab, không gửi lên máy chủ. Đóng hoặc tải lại trang để bỏ tệp.</p>'+
    '<label>Chọn JSON v1 (tối đa 2 MiB)<input type="file" id="upload" accept="application/json,.json"></label><div role="alert" id="invalid" class="alert"></div>'+
    actions(btn('export','Xuất JSON phiên',0,true),btn('sample','Tải mẫu'),btn('demo','Về demo'))+
    '<h3>Định dạng</h3><pre>{"version":1,"events":[\n  {"ms":0,"repo":"codex","stage":"scan","files":8},\n  {"ms":840,"repo":"codex","stage":"code","tokens":310}\n]}</pre>'+
    '<small>1–5.000 sự kiện trong 24 giờ. ms bắt đầu ở 0, tăng hoặc bằng nhau. repo dùng đúng tên một trong 11 kho. stage: '+Object.keys(stages).join(', ')+'. Các số cộng thêm: '+Studio.fields.join(', ')+'. model: '+Studio.models.join(', ')+'. Không nhập khóa, nội dung chat hay mã nguồn.</small>');
  const input=$('upload');
  input.onchange=async()=>{
    const file=input.files[0];
    if(!file)return;
    try{
      if(file.size>Studio.limits.bytes)throw Error('Tệp vượt quá 2 MiB.');
      const parsed=Studio.parse(await file.text());
      if(!modal.open||!input.isConnected)return;
      dataset=parsed;end=Math.max(1,dataset.events.at(-1).ms);follow=true;playing=false;
      close();seek(end);notice('Đã nhập '+num(seen.length)+' sự kiện. Bấm phát để xem từ đầu.');
    }catch(error){if(input.isConnected){$('invalid').textContent=error.message;input.value=''}}
  }
}
function saveJSON(example=false){
  const sample={version:1,events:[{ms:0,repo:'codex',stage:'scan',files:8},{ms:840,repo:'codex',stage:'code',tokens:310},{ms:1670,repo:'codex',stage:'finish'}]};
  const a=document.createElement('a');
  a.href=URL.createObjectURL(new Blob([JSON.stringify(example?sample:dataset)],{type:'application/json'}));
  a.download=example?'sample.json':'roy-studio-'+dataset.source+'.json';
  content.appendChild(a);a.click();a.remove();setTimeout(()=>URL.revokeObjectURL(a.href),30000);
}
function showSearch(){
  const panels=all('.rack .head').map(b=>[b.dataset.act,b.querySelector('b').textContent]);
  show('Tìm kho mã hoặc công cụ','<input type="search" placeholder="Ví dụ: Python, Codex, token…" id="search" aria-label="Tìm kho mã hoặc công cụ">'+
    '<small>Chọn một kho để ghim vào quỹ đạo, hoặc mở một công cụ.</small><div class="search-list" id="matches">'+
    repos.map(r=>'<button data-act="repo" aria-pressed="'+(r.i===idx)+'" data-i="'+r.i+'">'+r.id+'<span>'+r.detail+'</span></button>').join('')+
    panels.map(([p,n])=>'<button data-act="'+p+'">'+n+'<span>Công cụ</span></button>').join('')+'</div><small id="no-results" hidden>Không có kết quả.</small>','search');
  const list=all('#matches button'),clean=s=>s.toLowerCase().normalize('NFD').replace(/[\u0300-\u036f]/g,'').replaceAll('đ','d');
  $('search').oninput=e=>{
    list.forEach(b=>b.hidden=!clean(b.textContent).includes(clean(e.target.value.trim())));
    $('no-results').hidden=list.some(b=>!b.hidden);
  };
  $('search').onkeydown=e=>{if(e.key==='Enter')list.find(b=>!b.hidden)?.click()};
}
function showConsole(selected=false){
  show('Realtime console','<small>'+focusName()+' · Nhật ký đến '+clock(ms)+' · số liệu tăng thêm từng sự kiện.</small>'+
    '<label>Kho mã<select id="repo-filter"><option value="">Tất cả</option>'+repos.map(r=>'<option value="'+r.id+'">'+r.id+'</option>').join('')+'</select></label>'+
    '<label>Trạng thái<select id="stage-filter"><option value="">Tất cả</option>'+Object.entries(stages).map(([k,v])=>'<option value="'+k+'">'+v+'</option>').join('')+'</select></label>'+
    '<div id="filtered"></div>'+actions(btn('export','Xuất toàn phiên'),btn('summary','Xem tổng hợp'))+'<small>Chọn thời điểm để tua đến sự kiện tương ứng và ghim kho.</small>');
  const filter=$('repo-filter'), stage=$('stage-filter');if(selected)filter.value=repos[idx].id;
  function view(n=0){
    const items=seen.map((e,k)=>({e,k})).filter(({e})=>(!filter.value||filter.value===e.repo)&&(!stage.value||stage.value===e.stage)).reverse();
    const draw=()=>$('filtered').innerHTML='<div class="line"><strong>'+num(items.length)+' sự kiện</strong><span>'+(items.length?n+1:0)+'–'+Math.min(n+50,items.length)+'</span></div>'+
      (items.length?table(['Thời điểm','Kho','Trạng thái','Tokens','Calls','Files','Lines','Hops','Model'],items.slice(n,n+50).map(({e,k})=>tr(['<button class="gold" data-act="jump" data-i="'+k+'">'+clock(e.ms)+'</button>',e.repo,stages[e.stage],e.tokens,e.calls,e.files,e.lines,e.handoffs,e.model])).join('')):'<p>Không có sự kiện phù hợp.</p>')+
      actions(n?'<button class="btn" id="newer">Mới hơn</button>':'',n+50<items.length?'<button class="btn" id="older">Cũ hơn</button>':'');
    draw();if($('newer'))$('newer').onclick=()=>view(n-50);if($('older'))$('older').onclick=()=>view(n+50);
  }
  filter.onchange=stage.onchange=()=>view();view();
}
function chartView(i){
  const m=metrics[i],values=series[i],valid=values.filter(v=>v!==null);
  show(m.name,'<p>'+m.description+' · '+focusName()+'</p>'+
    statGrid([['Hiện tại',num(valid.at(-1))],['Đỉnh cửa sổ',num(Math.max(...valid))],['Đơn vị',m.unit]])+
    '<div class="graph">'+graphSVG(values,'modalLine',m.color)+'</div><small>Mỗi điểm cộng dồn 1 giây trước đó, lấy mẫu cách nhau 240 ms. Các biểu đồ dùng thang đo riêng.</small>'+
    table(['Thời điểm','Giá trị'],valid.reverse().map((v,j)=>tr([clock(ms-j*Studio.step),num(v)])).join(''))+
    actions(btn('events','Mở nhật ký'),btn('chart','Biểu đồ tiếp →',(i+1)%6)));
}
function panel(name,i){
  const r=repos[idx];
  switch(name){
    case 'search':return showSearch();
    case 'data':return showData();
    case 'events':return showConsole(!!i);
    case 'chart':return chartView(i);
    case 'summary':return show('Toàn phiên · '+focusName(),'<p>'+num(seen.length)+' sự kiện đến '+clock(ms)+'. Files là tổng lượt xử lý tệp, không phải số tệp duy nhất.</p>'+stats(totals)+
      table(['Kho','Sự kiện','Tokens','Lỗi'],repos.map(r=>{
        const events=seen.filter(e=>e.repo===r.id),s=Studio.sum(events);
        return tr(['<button class="gold" data-act="inspect" data-i="'+r.i+'">'+r.id+'</button>',events.length,num(s.tokens),s.errors]);
      }).join(''))+actions(btn('events','Nhật ký'),btn('data','Dữ liệu')));
    case 'detail':return show(pad(idx+1)+' / '+r.id,'<p>'+r.detail+'</p>'+link(idx)+stats(curStats)+'<small>'+focusName()+' · '+num(cur.length)+' sự kiện của kho đến '+clock(ms)+'</small>'+
      '<h3>Quy trình minh họa: '+r.task+'</h3>'+stepView(r)+actions(runButton(idx),btn('events','Nhật ký kho',1),btn('search','Đổi kho')));
    case 'skills':return show('Skills · '+r.label,'<p>Gợi ý minh họa cho “'+r.task+'”. Điểm minh họa theo thứ tự ưu tiên, không phải kết quả đánh giá chất lượng.</p>'+
      '<label>Kỹ năng mẫu<select id="skill-select">'+skillNames.map((n,k)=>'<option value="'+k+'">'+n+'</option>').join('')+'</select></label><pre id="plan"></pre>'+link(0)+actions(btn('cookbook','Xem quy trình'),btn('detail','Chi tiết kho')));
    case 'cookbook':return show('Cookbook · '+r.label,'<h3>'+r.task+'</h3><small>Quy trình và đường dẫn minh họa</small><pre>'+r.file+'</pre>'+stepView(r)+link(1)+actions(runButton(idx),btn('detail','Xem kho')));
    case 'codex':return show('Codex · '+r.label,'<p>Dấu vết sự kiện của '+r.id+' trong phiên '+focusName()+'. Không chạy dòng lệnh.</p>'+stats(curStats)+
      (cur.length?table(['Gần nhất','Bước','Dòng tăng'],cur.slice(-8).reverse().map(e=>tr([clock(e.ms),stages[e.stage],e.lines])).join('')):'<p>Chưa có sự kiện cho kho này.</p>')+link(2)+actions(btn('events','Nhật ký kho',1),runButton(idx)));
    case 'whisper':return show('Whisper · Đoạn thoại mẫu','<div class="wave">'+waveform()+'</div><p>Dạng sóng và lời thoại minh họa. Chọn một câu để tua đến đoạn tương ứng trong phiên, không dùng micro hay nhận dạng âm thanh thật.</p>'+
      '<div class="search-list">'+intro.map((s,k)=>'<button data-act="segment" data-i="'+k+'">'+s+'<span>'+clock(Math.ceil(end*k/3))+'</span></button>').join('')+'</div>'+link(3));
    case 'token':{
      show('Token lab','<label>Nhập văn bản thử nghiệm<textarea id="prompt" maxlength="16000"></textarea></label><div id="estimate"></div><label>Đơn giá giả định (USD / triệu token)<input id="rate" type="number" min="0" max="100000" step="0.01" placeholder="Ví dụ: 2.00"></label><output id="cost"></output>'+
        '<small>Ước lượng thô: số byte UTF-8 chia 4, làm tròn lên. Không phải kết quả BPE hay báo giá. Văn bản không lưu lại khi tải lại trang.</small>'+link(6));
      const calc=()=>{prompt=$('prompt').value;const t=tokenCalc(prompt);$('estimate').innerHTML=statGrid([['Ký tự',num(Array.from(prompt).length)],['Byte',num(t.bytes)],['Token ước tính','≈ '+num(t.count)]]);
        const input=$('rate');$('cost').textContent=input.value&&input.validity.valid?'Chi phí ước tính: $'+(t.count*input.value/1e6).toFixed(7):'Nhập đơn giá từ 0 đến 100.000 để ước tính.';tokenPreview()};
      $('prompt').value=prompt;$('prompt').oninput=$('rate').oninput=calc;calc();return;
    }
    case 'handoff':return show('Agent handoffs','<p>Thử phân công một yêu cầu trong luồng mô phỏng. Chọn tác nhân để đổi hướng chuyển tiếp.</p>'+treeHTML()+'<h3>'+routes[route]+'</h3><p>'+instructions[route]+'</p><small>Chuyển tiếp đã ghi trong phiên: '+num(totals.handoffs)+'. Thao tác mẫu không ghi vào dữ liệu phiên.</small>'+link(8));
    case 'apps':return show('Apps SDK · Bản đồ mẫu','<p>Chọn một trong 5 điểm giả lập trên bản đồ hoặc trong danh sách.</p>'+mapHTML()+'<div class="search-list">'+places.map((p,k)=>'<button data-act="place" aria-pressed="'+(k===place)+'" data-i="'+k+'">'+p+'<span>Điểm '+pad(k+1)+'</span></button>').join('')+'</div>'+link(10));
    case 'settings':{
      show('Cài đặt','<label class="check"><input type="checkbox" id="motion" '+(reduced?'checked':'')+'>Giảm chuyển động</label><label class="check"><input type="checkbox" id="loop" '+(loop?'checked':'')+'>Lặp lại bản demo</label>'+
        '<p>Tùy chọn, vị trí xem demo và 20 lần chọn kho gần nhất được lưu trên trình duyệt này nếu khả dụng. Tệp nhập không lưu lại.</p>'+actions(btn('history','Xem lịch sử'),btn('help','Hướng dẫn')));
      $('motion').onchange=e=>{reduced=e.target.checked;if(reduced)playing=false;update();persist()};
      $('loop').onchange=e=>{loop=e.target.checked;persist()};
      return;
    }
    case 'history':return show('Lịch sử chọn kho','<small>20 lần chọn kho thủ công gần nhất trong chế độ demo trên thiết bị này. Chọn một mục để phát lại.</small>'+
      (history.length?'<div class="search-list">'+history.map(h=>'<button data-act="recall" data-i="'+h.idx+'">'+repos[h.idx].id+'<span>'+new Date(h.at).toLocaleString('vi-VN')+'</span></button>').join('')+'</div>'+actions(btn('clear','Xóa lịch sử')):'<p>Chưa có lần chọn nào.</p>')+(dataset!==demo?'<small>Mở một mục sẽ rời khỏi tệp đang xem.</small>':''));
    case 'help':return show('Cách dùng Roy Agent Studio','<p>Hệ thống phát lại số liệu. DEMO chạy 11 kho trong 24,009 giây. Chọn một quỹ đạo hoặc tên kho để ghim, nhấn tên kho giữa bản đồ để mở chi tiết, chọn “Đã ghim” để theo dõi tự động.</p>'+
      '<p>Bấm <kbd>/</kbd> để tìm, <kbd>Space</kbd> để phát hoặc dừng khi không ở ô nhập hay nút, <kbd>Esc</kbd> để thoát hộp thoại hoặc bản đồ mở rộng. Kéo thanh thời gian để xem lại từng mốc.</p>'+
      '<p>Chọn Dữ liệu để đọc tệp JSON cục bộ. KPI, biểu đồ và nhật ký lấy từ các sự kiện đến thời điểm đang xem. Các nhãn CLONE, READY, COPY, RUN và tiện ích minh họa không thực thi lệnh, gọi mô hình hay kết nối GitHub. Liên kết nguồn mở trang GitHub khi bạn chọn.</p>'+
      actions(btn('data','Dữ liệu'),btn('settings','Cài đặt'),btn('search','Tìm kiếm')));
  }
}
function expand(){
  const on=document.body.classList.toggle('full');
  all('main > :not(.mission)').forEach(el=>el.inert=on);
  $('expand').title=on?'Thu nhỏ bản đồ':'Mở rộng bản đồ';
  $('expand').setAttribute('aria-label',$('expand').title);
  $('expand').innerHTML=icon(on?'close':'expand');
  $('expand').focus();orbit.resize();update();
}
function displaySkill(i){
  const choice=$('skill-select');
  choice.value=String(i);
  const illustrate=()=>$('plan').textContent='Skill: '+skillNames[choice.selectedIndex]+'\nKho: '+repos[idx].id+'\nĐề bài: '+repos[idx].task+'\nYêu cầu: nêu bằng chứng, phạm vi và kết quả.';
  choice.onchange=illustrate;illustrate();
}
document.addEventListener('click',e=>{
  const b=e.target.closest('[data-act]');if(!b)return;
  const i=Number(b.dataset.i||0),act=b.dataset.act;
  switch(act){
    case 'close':return close();
    case 'toggle':return toggle();
    case 'replay':return replay();
    case 'repo':close();return choose(i);
    case 'previous':return choose((idx+10)%11);
    case 'next':return choose((idx+1)%11);
    case 'inspect':choose(i);return panel('detail');
    case 'follow':follow=!follow;update();persist();return;
    case 'focus':return expand();
    case 'export':return saveJSON();
    case 'sample':return saveJSON(true);
    case 'demo':close();dataset=demo;end=Studio.duration;playing=!reduced;follow=true;seek(0);return;
    case 'jump':{
      const event=seen[i];close();playing=false;follow=false;idx=repos.findIndex(r=>r.id===event.repo);seek(event.ms);return;
    }
    case 'segment':close();playing=false;seek(Math.ceil(end*i/3));return;
    case 'run':return run(i);
    case 'recall':dataset=demo;end=Studio.duration;return run(i);
    case 'clear':history=[];persist();return panel('history');
    case 'skills':panel(act);return displaySkill(b.dataset.i?i:idx%skillNames.length);
    case 'route':
      route=i;$('tree').innerHTML=treeHTML();panel('handoff');
      content.querySelectorAll('[data-act="route"]')[i].focus();return;
    case 'place':
      place=i;$('appPreview').innerHTML=mapHTML();panel('apps');
      content.querySelectorAll('.search-list button')[i].focus();return;
    default:panel(act,i);
  }
});
modal.addEventListener('close',()=>{base=performance.now();content.replaceChildren()});
modal.addEventListener('click',e=>{if(e.target===modal&&e.target.getBoundingClientRect){const {left,right,top,bottom}=modal.getBoundingClientRect();if(e.clientX<left||e.clientX>right||e.clientY<top||e.clientY>bottom)close()}});
$('speed').onchange=e=>{speed=Number(e.target.value);persist()};
$('seek').oninput=e=>{playing=false;seek(e.target.valueAsNumber)};
document.addEventListener('keydown',e=>{
  if(modal.open||e.altKey||e.ctrlKey||e.metaKey||e.repeat)return;
  if(e.key==='Escape'&&document.body.classList.contains('full')){e.preventDefault();expand();return}
  if(e.target.matches('textarea,select,input,[contenteditable]'))return;
  if(e.key==='/'){e.preventDefault();showSearch()}
  if(e.key===' '&&!e.target.closest('button,a')){e.preventDefault();toggle()}
});
// This wall clock is independent of the replay's elapsed timeline.
function wallClock(){
  if(document.hidden)return;
  $('local-clock').textContent=new Date().toLocaleTimeString('vi-VN',{
    hourCycle:'h23',hour:'2-digit',minute:'2-digit',second:'2-digit'
  });
}
document.addEventListener('visibilitychange',()=>{base=performance.now();persist()});
window.addEventListener('pagehide',persist);
window.addEventListener('resize',()=>{update()});
wallClock();setInterval(wallClock,1000);
tokenPreview();$('tree').innerHTML=treeHTML();$('appPreview').innerHTML=mapHTML();
update();requestAnimationFrame(loopFrame);
})();
