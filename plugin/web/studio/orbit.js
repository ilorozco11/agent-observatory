/* An original 2D orbital renderer. Uses a cached star plate and analytic elliptical projections. */
window.orbitalMap=function(canvas,layer,choose,{repos=[],live=false}={}){
  const ctx=canvas.getContext('2d'),plate=document.createElement('canvas'),TAU=2*Math.PI;
  if(!ctx||!plate.getContext('2d')){
    canvas.hidden=true;
    return {entries(){},align(){},resize(){},update(){}};
  }
  let W=0,H=0,X,Y,R,projection=.82,spread=1,dpr,hot=live?0:4,clock=0,still=false,oldTick=-1;
  const tracks=[
    [-58,.36,.85], [35,.48,.95], [-24,.22,.94], [9,.56,1], [-5,.11,.85], [58,.28,.83],
    [25,.2,.97], [-36,.39,.99], [77,.4,.75], [-2,.69,.92], [-71,.19,.77]
  ].map(([deg,b,a],i)=>({a,b,theta:deg*Math.PI/180,seed:i*3.3+.075,flip:i%2===0?1:-1}));
  let paths=[],nodes=[],labels=[],dense=false,afterglow=0;
  let feeds=[],signals=[];
  const bursts = new Map(), lanes = new Map();
  const LINK_MS = 950;
  // Never queue excess activity. Prefer the newest lanes and let the existing
  // per-agent rings cover heavier bursts. No event IDs or payloads reach DOM.
  function link(changes) {
    const now=performance.now(), targets=new Set(), limit=dense?6:4;
    if(!live||still||!changes.size)return targets;
    const next=new Map();
    for(const [lane,change] of changes){
      if(!signals[change.chart])continue;
      next.set(lane,{...change,launch:now});
      targets.add(change.chart);
      if(next.size===limit)break;
    }
    for(const [lane,beam] of lanes){
      if(next.size===limit)break;
      if(!next.has(lane)&&now-beam.launch<LINK_MS)next.set(lane,beam);
    }
    lanes.clear();
    for(const [lane,beam] of next)lanes.set(lane,beam);
    return targets;
  }
  function callTrails(c,spots) {
    if(!lanes.size||still)return;
    const now=performance.now();
    for(const [lane,beam] of lanes){
      const {key,chart,color,returning,roundTrip,launch}=beam;
      const i=labels.findIndex(label=>label.key===key);
      const target=signals[chart],t=(now-launch)/LINK_MS;
      if(!target||i<0||labels[i].ended||labels[i].state==='stale'||t>=1){
        lanes.delete(lane); continue;
      }
      // Follow the actual animated marker even if its label is hidden for
      // collision avoidance. Anchor positions are cached outside draw().
      const [x,y]=spots[i],u=W-2,v=target.y;
      const a=x+(u-x)*.53,b=y+(v-y)*.14;
      const f=roundTrip?1-Math.abs(2*t-1):returning?1-t:t, h=1-f;
      const px=x*h*h+2*a*h*f+u*f*f,py=y*h*h+2*b*h*f+v*f*f;
      const fade=Math.min(1,(1-t)*4);
      c.beginPath(); c.moveTo(x,y); c.quadraticCurveTo(a,b,u,v);
      c.strokeStyle=color;c.lineWidth=1.5;c.globalAlpha=fade*.75;c.stroke();c.globalAlpha=1;
      dot(c,u,v,2.6,color,fade);
      if(dense)glow(c,px,py,14,color,fade*.9);
      dot(c,px,py,3.4,color,fade);dot(c,px,py,1.7,'#fff',fade);
    }
  }
  const glyphs = {running:'▶', waiting:'Ⅱ', error:'!', stale:'◷', idle:'○', completed:'□'};
  const inks = {running:'#6fd7b4', waiting:'#ffa477', error:'#ff8498', completed:'#87befb'};
  const ink = state => inks[state] || '#aaaab5';
  function signal(changes) {
    const now=performance.now();
    for(const [key,event] of changes){
      // A following tool update refreshes the node, not the handoff trail.
      const burst=bursts.get(key) || {};
      if(event.parent) Object.assign(burst,{parent:event.parent,returning:event.returning,launch:now});
      burst.pulse=now;
      bursts.set(key,burst);
    }
  }
  function transitions(c,spots) {
    if(!bursts.size || still)return;
    const now=performance.now();
    labels.forEach(({key,state},i)=>{
      const burst=bursts.get(key);
      if(!burst)return;
      const age=now-burst.pulse;
      if(age>6000){bursts.delete(key);return}
      if(state==='stale')return;
      if(i!==hot&&trackMode(labels[i])!=='ended'&&age<1250){
        const f=age/1250;
        c.beginPath();c.arc(...spots[i],6+22*f,0,TAU);
        c.globalAlpha=1-f;c.strokeStyle=ink(state);c.lineWidth=1.7;c.stroke();c.globalAlpha=1;
      }
      if(!burst.parent)return;
      const t=(now-burst.launch)/1100;
      const j=labels.findIndex(n=>n.key===burst.parent);
      if(j<0||t>=1){delete burst.parent;return}
      const [x,y]=spots[burst.returning?i:j], [u,v]=spots[burst.returning?j:i];
      const a=(x+u)/2+(v-y)*.18,b=(y+v)/2-(u-x)*.18,h=1-t;
      const px=x*h*h+2*a*h*t+u*t*t,py=y*h*h+2*b*h*t+v*t*t;
      const color=state==='error'?ink(state):burst.returning?'#87befb':'#ffcd77';
      c.beginPath();c.moveTo(x,y);c.quadraticCurveTo(a,b,u,v);
      c.strokeStyle=color;c.lineWidth=1.35;c.globalAlpha=h*.8;c.stroke();c.globalAlpha=1;
      glow(c,px,py,12,color,.85);dot(c,px,py,2.3,'#fff');
    });
  }
  // Sample anchor layout only on selection/resize/scroll; never during animation.
  function anchors(){
    feeds=[];signals=[];
    const roster=document.getElementById(live?'roster':'repo-list');
    if(!roster||!canvas.getBoundingClientRect||document.body.classList.contains('full')){lanes.clear();return}
    const bounds=canvas.getBoundingClientRect(),rail=roster.getBoundingClientRect();
    if(!bounds.width||rail.right>bounds.left+2){lanes.clear();return}
    const center=rect=>rect.top+rect.height/2-bounds.top;
    for(const row of roster.children){
      const box=row.getBoundingClientRect();
      if(row.tagName==='BUTTON'&&box.height&&box.top+box.height/2>=rail.top&&box.top+box.height/2<=rail.bottom)
        feeds.push({y:center(box),active:row.getAttribute('aria-pressed')==='true'});
    }
    for(const chart of document.getElementById('graphs').children){
      const box=chart.getBoundingClientRect();
      // Keep indices stable if a chart is hidden or no longer beside the map.
      signals.push(box.left+2>=bounds.right&&box.width&&box.height&&center(box)>=0&&center(box)<=H
        ? {y:center(box),active:chart.classList.contains('active')} : null);
    }
  }
  function align(){anchors();draw(true)}
  function filament(c,start,end,t,active,color){
    const [sx,sy]=start,[ex,ey]=end;
    const dx=ex-sx,dy=ey-sy;
    const count=active?3:1;
    for(let i=0;i<count;i++){
      const offset=i===0?0:i===1?10:-10;
      c.beginPath();c.moveTo(sx,sy);
      c.bezierCurveTo(sx+dx*.38,sy+offset,ex-dx*.33,ey+offset,ex,ey);
      c.lineWidth=active?(i===0?1.5:.8):.65;
      c.strokeStyle=active?(i===0?'#ffda86':'#fbbb5480'):color;c.stroke();
      if(!still&&(active||dense)){
        const f=(t*(active?.72:.33)+Math.abs(sy+ey)*.012+i*.39)%1,h=1-f;
        const x=sx+dx*(3*h*h*f*.38+3*h*f*f*.67+f*f*f);
        const y=sy+dy*(3*h*f*f+f*f*f)+3*h*f*offset;
        if(active)glow(c,x,y,8,'#ffd379',.46);
        dot(c,x,y,active?1.8:1,active?'#ffe6a8':'#d6dae7',active?.98:.62);
      }
    }
  }
  // Only observed agents get a marker, label and click target. The other
  // paths, stars and trails are a decorative backdrop, never telemetry.
  function entries(items) {
    const previous=labels;
    labels=items.slice(0,tracks.length);
    paths=tracks.slice(0,labels.length);
    for(const key of bursts.keys())if(!labels.some(n=>n.key===key))bursts.delete(key);
    if(hot>=paths.length)hot=0;
    while(nodes.length>paths.length)nodes.pop().remove();
    labels.forEach((r,i)=>{
      let n=nodes[i];
      if(!n){
        n=document.createElement('button');
        n.addEventListener('click',()=>choose(i));
        layer.append(n);nodes.push(n);
      }
      if(live){
        n.dataset.key=r.key;
        n.dataset.state=r.state;
        n.dataset.ended=String(trackMode(r)==='ended');
        n.dataset.glyph=glyphs[r.state] || '?';
      }
      n.textContent=r.label;
      n.title=r.id;
      n.setAttribute('aria-label',r.ariaLabel ?? 'Chọn '+r.id);
    });
    // Status tracks live on the cached plate, never rebuilt by an animation tick.
    if(W&&H){
      if(live&&tracks.some((_,i)=>trackMode(previous[i])!==trackMode(labels[i])))background();
      draw(true);
    }
  }
  entries(repos);
  const colors=['#bec5d5','#f5f1f7','#9babbf','#757c97'];
  function random(seed){return ()=>((seed=(Math.imul(seed,1664525)+1013904223)>>>0)/4294967296)}
  function point(p,angle){
    const u=p.a*R*Math.cos(angle),v=p.b*R*Math.sin(angle);
    return [X+(u*Math.cos(p.theta)-v*Math.sin(p.theta))*spread,Y+(u*Math.sin(p.theta)+v*Math.cos(p.theta))*projection];
  }
  function dot(c,x,y,r,color,alpha=1){
    c.globalAlpha=alpha;c.beginPath();c.arc(x,y,r,0,TAU);c.fillStyle=color;c.fill();c.globalAlpha=1;
  }
  function line(c,x,y,a,b,color,w=1){
    c.strokeStyle=color;c.lineWidth=w;c.beginPath();c.moveTo(x,y);c.lineTo(a,b);c.stroke();
  }
  function glow(c,x,y,r,color,alpha,stretch=1){
    c.save();c.translate(x,y);c.scale(1,stretch);
    const g=c.createRadialGradient(0,0,0,0,0,r);g.addColorStop(0,color);g.addColorStop(1,'transparent');
    c.fillStyle=g;c.globalAlpha=alpha;c.fillRect(-r,-r,r*2,r*2);c.restore();
  }
  function ellipse(c,p,color,width){
    c.save();c.translate(X,Y);c.scale(spread,projection);c.beginPath();c.ellipse(0,0,R*p.a,R*p.b,p.theta,0,TAU);
    c.strokeStyle=color;c.lineWidth=width;c.stroke();c.restore();
  }
  function trackMode(item){
    if(!live)return 'neutral';
    if(!item)return 'backdrop';
    // Ending with an error must keep its error glyph, not imply success.
    if(item.ended||item.state==='completed')return 'ended';
    return item.state==='running'?'running':'neutral';
  }
  function background(){
    const c=plate.getContext('2d');c.setTransform(dpr,0,0,dpr,0,0);c.clearRect(0,0,W,H);
    const rand=random(482);
    glow(c,X,Y,R*1.15,'#272942',.55,.74);
    for(let i=0;i<W*H/210;i++){
      const x=rand()*W,y=rand()*H;
      const d=Math.hypot(x-X,y-Y)/R;
      const alpha=Math.max(0,1.45-d)*rand();
      dot(c,x,y,.2+rand()*.75,'#ccd2ed',Math.min(.72,alpha));
    }
    for(let i=0;i<144;i++){
      const a=i*TAU/144,k=i%12===0?10:i%3?3:6;
      const b=R*.80;
      line(c,X+Math.cos(a)*b,Y+Math.sin(a)*b,X+Math.cos(a)*(b+k),Y+Math.sin(a)*(b+k),k===10?'#676674':'#383944',.8);
    }
    for(let j=0;j<3;j++){
      c.beginPath();c.arc(X,Y,R*(.26+j*.26),0,TAU);c.strokeStyle='#a9b0ce18';c.lineWidth=.8;c.stroke();
    }
    for(let n of [-1,1]){
      for(let x=16;x<W/2-25;x+=18)line(c,X+n*x,Y,X+n*x+2,Y,'#515662');
      for(let y=14;y<R*.86;y+=14)line(c,X,Y+n*y,X,Y+n*y+1,'#535769');
    }
    for(let i=0;i<tracks.length;i++){
      const p=tracks[i];
      const mode=trackMode(labels[i]);
      if(mode==='running'){
        ellipse(c,p,'#6fd7b41a',5);
        ellipse(c,p,'#6fd7b4bb',1.35);
      }else ellipse(c,p,mode==='ended'?'#8d9bb429':mode==='backdrop'?'#b8bfd31e':'#b8bfd34a',.75);
      const intensity=mode==='ended'?.18:mode==='backdrop'?.33:.87;
      for(let a=0;a<TAU;a+=.006+rand()*.019){
        const [x,y]=point(p,a);dot(c,x,y,.31+rand()*.71,colors[i%4],rand()*intensity);
      }
    }
    for(let x of [18,W-18])for(let y of [63,H-66]){
      line(c,x-4,y,x+4,y,'#60636b');line(c,x,y-4,x,y+4,'#60636b')
    }
  }
  function resize(){
    W=canvas.clientWidth; H=canvas.clientHeight;if(!W||!H)return;
    dpr=Math.min(2,devicePixelRatio||1,Math.sqrt(2500000/(W*H)));
    X=W/2;Y=H*.49;
    R=Math.max(1,Math.min(.47*W,(H-84)*.65));
    spread=Math.max(1,Math.min(1.84,.407*W/R));
    projection=Math.max(.82,Math.min(1.13,(H-81)/(1.6*R)));
    canvas.width=plate.width=Math.round(W*dpr);
    canvas.height=plate.height=Math.round(H*dpr);
    ctx.setTransform(dpr,0,0,dpr,0,0);background();align()
  }
  function ambience(c,t) {
    // Deterministic on the animation clock; no writes to model or event counts.
    c.save();
    for(let i=0;i<tracks.length;i++){
      if(trackMode(labels[i])==='ended')continue;
      const p=tracks[i], phase=p.seed+t*(.25+i*.019)*p.flip;
      for(let k=0;k<3;k++){
        const a=phase+TAU*k/3;
        c.beginPath();c.moveTo(...point(p,a));
        for(let j=1;j<=18;j++)c.lineTo(...point(p,a-p.flip*j*.014));
        c.strokeStyle=i%3===0?'#ffca7f55':'#b2c9f640';
        c.lineWidth=.8+(i%4)*.2;c.stroke();
      }
    }
    for(let i=0;i<4;i++){
      const f=(t*.29+i*.25)%1;
      c.beginPath();c.arc(X,Y,R*(.11+.69*f),0,TAU);
      c.globalAlpha=(1-f)*.28;c.strokeStyle='#ffd484';c.lineWidth=.8;c.stroke();
    }
    c.restore();
  }
  function draw(force=false){
    if(!W||!H)return;
    const tick=Math.floor(clock/33);
    if(!force&&tick===oldTick)return;
    oldTick=tick;const t=still?3:clock*.001;
    ctx.clearRect(0,0,W,H);ctx.drawImage(plate,0,0,W,H);
    const c=ctx,p=paths[hot];
    if(paths.length){
      for(const [i,input] of feeds.entries()){
        filament(c,[0,input.y],[X,Y],t,live?input.active:i===hot,'#97a6cc56');
      }
      for(const [index,output] of signals.entries()){
        if(!output)continue;
        const ink=['#ffcc665f','#bec3d44f','#bab8f64a','#89c6fd48','#ffb0864f','#ff78944a'][index];
        const active=live?output.active:window.Studio?.metrics[index]?.repo===hot||
          (labels[hot]?.panel==='models'&&(index===2||index===3));
        filament(c,[X,Y],[W,output.y],t,active,ink||'#b7badb48');
      }
    }
    c.globalCompositeOperation='lighter';
    if(dense&&paths.length)ambience(c,t);
    // In live mode gold marks selection only, never an inferred running state.
    if(p&&!live){ellipse(c,p,'#dda24922',8);ellipse(c,p,'#da9b4133',3);ellipse(c,p,'#ffcd77c0',1.35)}
    const spots=[];
    for(let i=0;i<paths.length;i++){
      const a=paths[i],selected=i===hot;
      const mode=trackMode(labels[i]), running=mode==='running', done=mode==='ended';
      const gold=selected&&!live;
      const phase=a.seed+t*(.18+i*.017)*a.flip, pos=point(a,phase);
      spots.push(pos);
      for(let j=0;!done&&j<12;j++){
        let q=phase+j*TAU/12;
        const [x,y]=point(a,q);
        if(j%3===0){
          c.beginPath();c.moveTo(x,y);
          for(let k=1;k<26;k++)c.lineTo(...point(a,q-k*.009*a.flip));
          c.strokeStyle=running?'#6fd7b4a0':gold?'#ffcb8588':'#bfc2d743';
          c.lineWidth=running||gold?1.45:.85;c.stroke();
        }
        dot(c,x,y,running||gold?1.55:.97,running?'#9cffdf':gold?'#ffdf88':'#d7def9',.52);
      }
      const color=live?ink(labels[i].state):'#fff';
      if(running){
        glow(c,...pos,19,color,.84);
        dot(c,...pos,3.8,'#c5ffeb');
      }else if(done){
        dot(c,...pos,2.5,color,.5);
      }else{
        glow(c,...pos,gold?19:8,gold?'#ffb84c':color,gold?.77:.39);
        dot(c,...pos,gold?3.4:live?3:2.2,gold?'#fff1bd':color);
      }
      if(selected&&live&&!done&&afterglow>0&&bursts.has(labels[i].key)){
        glow(c,...pos,37,'#ffcc79',.7*afterglow);
        c.beginPath();c.arc(...pos,9+(1-afterglow)*29,0,TAU);
        c.strokeStyle='rgba(255,210,138,'+afterglow+')';c.stroke();
      }
      if(selected){c.beginPath();c.arc(...pos,7,0,TAU);c.lineWidth=1.25;c.strokeStyle='#ffe7ae';c.stroke()}
    }
    // Fine accretion ring, bright lens flare and central point.
    const rand=random(15);
    for(let i=0;i<280;i++){
      const a=rand()*TAU+t*(i%7*.1),v=rand()**1.9*R*.74;
      dot(c,X+Math.cos(a)*v,Y+Math.sin(a)*v*.23,.25+rand()*.92,'#ffe7ab',rand()*.74);
    }
    glow(c,X,Y,R*.49,'#ff8b3f',.17,.56);
    glow(c,X,Y,R*.24,'#ffbc54',.6,.76);
    glow(c,X,Y,R*.93,'#ffb349',.42,.037);
    glow(c,X,Y,R*.67,'#ffdfa2',.65,.007);
    glow(c,X,Y,R*.13,'#ffdda1',.84,.75);
    glow(c,X,Y,R*.088,'#fff7d9',.99,.66);
    c.globalCompositeOperation='source-over';
    if(live){transitions(c,spots);callTrails(c,spots)}
    const visible=[];
    const order=paths.length?[hot,...paths.map((a,i)=>i).filter(i=>i!==hot)]:[];
    const max=W<330?3:W<440?5:7;
    for(const i of order){
      const n=nodes[i],selected=i===hot;
      const [px,py]=spots[i],w=(labels[i].label.length+2)*7.7+(live?16:0);
      let x=Math.max(w/2+10,Math.min(W-w/2-10,px)),y=Math.max(63,Math.min(H-74,py+(py<Y?-22:22)));
      const skip=!selected&&(Math.hypot(x-X,y-Y)<R*.24||visible.length>=max||visible.some(v=>Math.abs(x-v.x)<(v.w+w)/2+6&&Math.abs(y-v.y)<32));
      n.classList.toggle('active',selected);
      if(n.hidden!==skip)n.hidden=skip;
      if(skip)continue;
      if(selected&&Math.abs(y-Y)<33&&Math.abs(x-X)<50)y=Y-42;
      visible.push({x,y,w});n.style.transform='translate('+x+'px,'+y+'px) translate(-50%,-50%)';
      const mode=trackMode(labels[i]);
      line(c,px,py,x,y,selected?'#ffde83':mode==='running'?inks.running:mode==='ended'?'#626778':'#9398af',.6);
    }
  }
  new ResizeObserver(resize).observe(canvas);resize();
  if(live)document.getElementById('roster')?.addEventListener('scroll',align,{passive:true});
  return {entries,align,signal,link,clearSignals(){
    const active=lanes.size||bursts.size;
    lanes.clear();bursts.clear();
    if(active)draw(true);
  },update(index,ms,reduced,rich=false,flash=0){
    const changed=index!==hot||reduced!==still||rich!==dense;
    if(reduced||rich!==dense)lanes.clear();
    dense=rich;afterglow=reduced?0:flash;
    hot=index;clock=ms;still=reduced;
    if(!still||changed)draw(changed);
  },resize};
};
