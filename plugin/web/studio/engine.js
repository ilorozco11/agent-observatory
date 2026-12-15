/* Shared by the static page and the dependency-free Node tests. */
(function (scope) {
  'use strict';
  const repos = [
    ['skills','Skills','Thư viện quy trình cho tác nhân','skill','SKILL.md','Khảo sát quy trình kiểm thử','Đọc hướng dẫn|Chọn mẫu phù hợp|Đối chiếu đầu ra','skills'],
    ['openai-cookbook','Cookbook','Ví dụ tích hợp và notebook','book','examples/notebook.ipynb','Tìm tài liệu liên quan','Tạo câu hỏi|Xếp hạng kết quả|Gắn nguồn trích dẫn','cookbook'],
    ['codex','Codex','Trợ lý lập trình trong terminal','code','src/commands.rs','Rà thay đổi trong nhánh','Đọc phần thay đổi|Tách lỗi hành vi|Lập ca kiểm thử','codex'],
    ['whisper','Whisper','Nhận dạng tiếng nói','mic','whisper/transcribe.py','Khảo sát một đoạn hội thoại','Đo dạng sóng|Tách đoạn thoại|Đối chiếu nội dung','whisper'],
    ['openai-python','Python SDK','Thư viện Python','python','examples/responses.py','Phân loại yêu cầu hỗ trợ','Đọc yêu cầu|Chuyển chuyên viên|Tóm tắt kết quả','python'],
    ['gpt-oss','GPT-OSS','Mô hình trọng số mở','model','examples/inference.py','So sánh hai cỡ mô hình','Chọn cấu hình|Đo tốc độ sinh|Kiểm tra đầu ra','models'],
    ['tiktoken','Tiktoken','Bộ mã hóa BPE','tokens','tiktoken/core.py','Ước tính độ dài ngữ cảnh','Chia đoạn văn bản|Đếm đơn vị|So sánh ngân sách','token'],
    ['openai-node','Node SDK','Thư viện JavaScript và TypeScript','node','src/client.ts','Theo dõi phản hồi từng phần','Mở luồng|Ghép từng phần|Đối chiếu trạng thái cuối','node'],
    ['openai-cs-agents-demo','CS Agents','Điều phối tác nhân hỗ trợ','agents','agents/triage.py','Chuyển yêu cầu khách hàng','Đọc nội dung|Xác định bộ phận|Chuyển đúng vai trò','handoff'],
    ['openai-realtime-console','Realtime','Giao diện sự kiện thời gian thực','pulse','events/session.ts','Kiểm tra dòng sự kiện','Gắn phiên|Theo dấu sự kiện|Đóng phiên','events'],
    ['openai-apps-sdk-examples','Apps SDK','Ví dụ widget tương tác','grid','widgets/map.tsx','Tạo widget bản đồ','Chuẩn hóa điểm|Bố trí nhãn|Xử lý lựa chọn','apps']
  ].map(([id,label,detail,icon,file,task,recipe,panel],i)=>({id,label,detail,icon,file,task,steps:recipe.split('|'),panel,i,url:'https://github.com/openai/'+id}));
  const stages = {scan:'Đọc mã',plan:'Lên kế hoạch',code:'Soạn mã',test:'Kiểm thử',route:'Chuyển tác nhân',finish:'Hoàn tất',error:'Lỗi'};
  const duration = 24009;
  const fields = ['tokens','lines','files','calls','handoffs'];
  const models = ['gpt-oss-20b','gpt-oss-120b','other'];
  const limits = {events:5000,bytes:2097152,ms:86400000,delta:10000000};
  const metrics = [
    ['openai-python','calls','req/s','#ffd078',4,'Lượt gọi từ Python SDK mỗi giây'],
    ['openai-node','calls','req/s','#cdced9',7,'Lượt gọi từ Node SDK mỗi giây'],
    ['gpt-oss-120b','tokens','tok/s','#aaaaff',-1,'Token ghi nhận cho mô hình 120B mỗi giây'],
    ['gpt-oss-20b','tokens','tok/s','#89c6fd',-1,'Token ghi nhận cho mô hình 20B mỗi giây'],
    ['Function calls','calls','calls','#ff9d75',-1,'Lượt gọi hàm trên toàn phiên mỗi giây'],
    ['Agent handoffs','handoffs','hops','#fa7a90',-1,'Số lần chuyển tác nhân trên toàn phiên mỗi giây']
  ].map(([name,field,unit,color,repo,description],i)=>({name,field,unit,color,repo,description,i}));
  function demo() {
    // 11 segments, 24 foreground samples each. Clock and deltas are reproducible.
    let seed=48389;
    const rand=n=>(seed=(Math.imul(seed,1664525)+1013904223)>>>0,Math.floor(seed/4294967296*n));
    const arr=[];
    for (const r of repos) for (let k=0; k<24; k++){
      const ms=Math.floor((24*r.i+k)*duration/264);
      const stage=k<4?'scan':k<9?'plan':k<17?'code':k<21?'test':k<23?'route':'finish';
      const rid=r.i, mod=rand(4)?0:1;
      arr.push({ms,repo:r.id,stage,tokens:rand(450)+138,lines:stage==='code'?rand(47)+7:0,
        files:stage==='scan'?rand(23)+9:rand(7),calls:rand(10)+1,handoffs:stage==='route'?1:0,model:models[mod]});
      // Background traffic comes from independent workers, not the file scan.
      const bg=k%2?4:7;
      if (bg!==rid) arr.push({ms,repo:repos[bg].id,stage:'code',tokens:rand(128)+12,lines:rand(4),files:0,
        calls:rand(21)+4,handoffs:0,model:models[1-mod]});
    }
    return {version:1,source:'demo',events:arr};
  }
  const isRecord=x=>x!==null&&typeof x==='object'&&!Array.isArray(x);
  function parse(raw) {
    if (typeof raw!=='string'||raw.length>limits.bytes||new TextEncoder().encode(raw).length>limits.bytes) throw Error('Tệp vượt quá 2 MiB.');
    let d;
    try {d=JSON.parse(raw.replace(/^\uFEFF/,''))} catch {throw Error('Nội dung JSON không hợp lệ.')}
    if(!isRecord(d)||d.version!==1||!Array.isArray(d.events)||!d.events.length||d.events.length>limits.events)
      throw Error('Cần version: 1 và danh sách events từ 1 đến 5.000 dòng.');
    if (Object.keys(d).some(k=>!['version','events','source'].includes(k)) ||
        ('source' in d && !['demo','import'].includes(d.source))) throw Error('Chỉ nhận version, events và source (demo hoặc import).');
    const valid=['ms','repo','stage','model',...fields];let prev=-1;
    const events=d.events.map((e,j)=>{
      const fail=msg=>{throw Error('Sự kiện '+(j+1)+': '+msg)};
      if(!isRecord(e)||Object.keys(e).some(k=>!valid.includes(k))) fail('trường dữ liệu không hợp lệ.');
      if(!Number.isSafeInteger(e.ms)||e.ms<0||e.ms>limits.ms||e.ms<prev||(!j&&e.ms!==0)) fail('ms phải bắt đầu từ 0, không giảm, tối đa 86.400.000.');
      prev=e.ms;
      if(!repos.some(r=>r.id===e.repo)) fail('repo không thuộc danh sách hỗ trợ.');
      if(typeof e.stage!=='string'||!Object.hasOwn(stages,e.stage)) fail('stage không hợp lệ.');
      if('model' in e && !models.includes(e.model)) fail('model không hợp lệ.');
      const out={ms:e.ms,repo:e.repo,stage:e.stage,model:e.model||'other'};
      for (const f of fields){
        if(f in e && (!Number.isSafeInteger(e[f])||e[f]<0||e[f]>limits.delta))fail(f+' phải là số nguyên từ 0 đến 10.000.000.');
        out[f]=e[f]||0;
      }
      return out;
    });
    return {version:1,source:d.source==='demo'?'demo':'import',events};
  }
  function sum(events) {
    const t={tokens:0,lines:0,files:0,calls:0,handoffs:0,errors:0};
    for(const e of events){
      for(const f of fields)t[f]+=e[f];
      if(e.stage==='error')t.errors++;
    }
    return t;
  }
  // A point is the sum of deltas over the previous second. Early windows start at session start.
  const bins=32, step=240;
  function timeline(events, ms) {
    const data=metrics.map(()=>new Array(bins).fill(0));
    for (let j=events.length-1; j>=0; j--){
      let e=events[j], age=ms-e.ms;
      if(age>=step*(bins-1)+1000)break;
      if(age<0)continue;
      for(const m of metrics){
        if(m.repo>=0&&repos[m.repo].id!==e.repo)continue;
        if(m.field==='tokens'&&e.model!==m.name)continue;
        const first=Math.max(0,Math.floor((age-1000)/step)+1), last=Math.min(bins-1,Math.floor(age/step));
        for(let x=first;x<=last;x++)data[m.i][bins-1-x]+=e[m.field];
      }
    }
    return data.map(series=>series.map((v,i)=>ms<(bins-i-1)*step?null:v));
  }
  const pad=n=>String(n).padStart(2,'0');
  const time=ms=>[Math.floor(ms/3600000), Math.floor(ms/60000)%60, Math.floor(ms/1000)%60].map(pad).join(':');
  const api={repos,stages,duration,fields,models,limits,metrics,demo,parse,sum,timeline,bins,step,time,pad};
  if(typeof module==='object'&&module.exports)module.exports=api;
  else scope.Studio=api;
})(globalThis);
