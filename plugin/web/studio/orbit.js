/* An original 2D orbital renderer. Uses a cached star plate and analytic elliptical projections. */
window.orbitalMap=function(canvas,layer,choose,{repos=[],live=false}={}){
  const ctx=canvas.getContext('2d'),plate=document.createElement('canvas'),TAU=2*Math.PI;
  let W=0,H=0,X,Y,R,dpr,hot=live?0:4,clock=0,still=false,oldTick=-1;
  const tracks=[
    [-58,.36,.85], [35,.48,.95], [-24,.22,.94], [9,.56,1], [-5,.19,.85], [58,.28,.83],
    [25,.2,.97], [-36,.39,.99], [77,.4,.75], [-2,.69,.92], [-71,.19,.77]
  ].map(([deg,b,a],i)=>({a,b,theta:deg*Math.PI/180,seed:i*3.3+.075,flip:i%2===0?1:-1}));
  let paths=[],nodes=[],labels=[],dense=false,afterglow=0;
  // Only observed agents get a marker, label and click target. The other
  // paths, stars and trails are a decorative backdrop, never telemetry.
  function entries(items) {
    labels=items.slice(0,tracks.length);
    paths=tracks.slice(0,labels.length);
    if(hot>=paths.length)hot=0;
    while(nodes.length>paths.length)nodes.pop().remove();
    labels.forEach((r,i)=>{
      let n=nodes[i];
      if(!n){
        n=document.createElement('button');
        n.addEventListener('click',()=>choose(i));
        layer.append(n);nodes.push(n);
      }
      n.textContent=r.label;
      n.setAttribute('aria-label','Chọn '+r.id);
    });
    if(W&&H)draw(true);
  }
  entries(repos);
  const colors=['#bec5d5','#f5f1f7','#9babbf','#757c97'];
  function random(seed){return ()=>((seed=(Math.imul(seed,1664525)+1013904223)>>>0)/4294967296)}
  function point(p,angle){
    const u=p.a*R*Math.cos(angle),v=p.b*R*Math.sin(angle);
    return [X+u*Math.cos(p.theta)-v*Math.sin(p.theta),Y+(u*Math.sin(p.theta)+v*Math.cos(p.theta))*.82];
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
    c.save();c.translate(X,Y);c.scale(1,.82);c.beginPath();c.ellipse(0,0,R*p.a,R*p.b,p.theta,0,TAU);
    c.strokeStyle=color;c.lineWidth=width;c.stroke();c.restore();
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
      ellipse(c,p,'#9da7c034',.95);
      for(let a=0;a<TAU;a+=.008+rand()*.025){
        const [x,y]=point(p,a);dot(c,x,y,.23+rand()*.61,colors[i%4],rand()*.75);
      }
    }
    for(let x of [18,W-18])for(let y of [63,H-66]){
      line(c,x-4,y,x+4,y,'#60636b');line(c,x,y-4,x,y+4,'#60636b')
    }
    // Links to the six readouts. These lines indicate categories, not network connections.
    if(W>480&&!document.body.classList.contains('full'))for(let i=0;i<6;i++){
      c.beginPath();c.moveTo(X,Y);const y=42+(H-42)*(i+.5)/6;
      c.bezierCurveTo(W*.76,Y,W*.84,y,W,y);c.strokeStyle=['#ffcc664d','#bec3d434','#bab8f632','#89c6fd30','#ffb08631','#ff78943d'][i];c.stroke();
    }
  }
  function resize(){
    W=canvas.clientWidth; H=canvas.clientHeight;if(!W||!H)return;
    dpr=Math.min(2,devicePixelRatio||1,Math.sqrt(2500000/(W*H)));
    X=W/2;Y=H*.49;
    R=Math.max(1,Math.min(.47*W,(H-84)*.65));
    canvas.width=plate.width=Math.round(W*dpr);
    canvas.height=plate.height=Math.round(H*dpr);
    ctx.setTransform(dpr,0,0,dpr,0,0);background();draw(true)
  }
  function ambience(c,t) {
    // Deterministic on the animation clock; no writes to model or event counts.
    c.save();
    for(let i=0;i<tracks.length;i++){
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
    if(!live&&!document.body.classList.contains('full')&&innerWidth>720){
      const y=42+(H-42)*(hot+.5)/11;
      const curve=()=>{c.beginPath();c.moveTo(0,y);c.bezierCurveTo(W*.28,y,X-W*.24,Y,X,Y);c.stroke()};
      c.strokeStyle='#ffd58036';c.lineWidth=5;curve();c.lineWidth=1.1;c.strokeStyle='#f9ce7e';curve();
      const metric=[-1,-1,-1,-1,0,2,-1,1,-1,-1,-1][hot];
      if(metric>=0&&innerWidth>990){
        const yy=42+(H-42)*(metric+.5)/6;
        c.beginPath();c.moveTo(X,Y);c.bezierCurveTo(W*.76,Y,W*.84,yy,W,yy);
        c.lineWidth=4;c.strokeStyle='#edb46730';c.stroke();c.lineWidth=1.2;c.strokeStyle='#ffda91';c.stroke();
      }
    }
    c.globalCompositeOperation='lighter';
    if(dense&&paths.length)ambience(c,t);
    if(p){ellipse(c,p,'#dda24922',8);ellipse(c,p,'#da9b4133',3);ellipse(c,p,'#ffcd77c0',1.35)}
    const spots=[];
    for(let i=0;i<paths.length;i++){
      const a=paths[i],selected=i===hot;
      const phase=a.seed+t*(.18+i*.017)*a.flip, pos=point(a,phase);
      spots.push(pos);
      for(let j=0;j<12;j++){
        let q=phase+j*TAU/12;
        const [x,y]=point(a,q);
        if(j%3===0){
          c.beginPath();c.moveTo(x,y);
          for(let k=1;k<26;k++)c.lineTo(...point(a,q-k*.009*a.flip));
          c.strokeStyle=selected?'#ffcb8588':'#bfc2d743';c.lineWidth=selected?1.45:.85;c.stroke();
        }
        dot(c,x,y,selected?1.55:.97,selected?'#ffdf88':'#d7def9',.52);
      }
      glow(c,...pos,selected?19:8,selected?'#ffb84c':'#dadffa',selected?.77:.39);
      dot(c,...pos,selected?3.4:2.2,selected?'#fff1bd':'#fff');
      if(selected&&live&&afterglow>0){
        glow(c,...pos,37,'#ffcc79',.7*afterglow);
        c.beginPath();c.arc(...pos,9+(1-afterglow)*29,0,TAU);
        c.strokeStyle='rgba(255,210,138,'+afterglow+')';c.stroke();
      }
      if(selected){c.beginPath();c.arc(...pos,7,0,TAU);c.strokeStyle='#ffe7ae';c.stroke()}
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
    const visible=[];
    const order=paths.length?[hot,...paths.map((a,i)=>i).filter(i=>i!==hot)]:[];
    const max=W<440?3:6;
    for(const i of order){
      const n=nodes[i],selected=i===hot;
      const [px,py]=spots[i],w=(labels[i].label.length+2)*7.7;
      let x=Math.max(w/2+10,Math.min(W-w/2-10,px)),y=Math.max(63,Math.min(H-74,py+(py<Y?-22:22)));
      const skip=!selected&&(Math.hypot(x-X,y-Y)<R*.24||visible.length>=max||visible.some(v=>Math.abs(x-v.x)<(v.w+w)/2+6&&Math.abs(y-v.y)<32));
      if(n.hidden!==skip)n.hidden=skip;
      if(skip)continue;
      if(selected&&Math.abs(y-Y)<33&&Math.abs(x-X)<50)y=Y-42;
      visible.push({x,y,w});n.classList.toggle('active',selected);n.style.transform='translate('+x+'px,'+y+'px) translate(-50%,-50%)';
      line(c,px,py,x,y,selected?'#ffde83':'#9398af',.6);
    }
  }
  new ResizeObserver(resize).observe(canvas);resize();
  return {entries,update(index,ms,reduced,rich=false,flash=0){
    const changed=index!==hot||reduced!==still||rich!==dense;
    dense=rich;afterglow=reduced?0:flash;
    hot=index;clock=ms;still=reduced;
    if(!still||changed)draw(changed);
  },resize};
};
