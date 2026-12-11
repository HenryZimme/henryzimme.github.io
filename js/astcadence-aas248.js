/* ── real data ─────────────────────────────────────────────────────────── */
// asteroid 5745: coeffs = [m0, a1,b1, a2,b2, a3,b3, a4,b4]  (4-term Fourier)
// strongly bimodal lightcurve (A2/A1 = 13.0, amp = 0.82 mag, RMS = 0.034); P = 4.087 h
// in the cross-validation, uniform N=8 fails on 100% of seeds; optimized succeeds on 100%
// note that there is a strong observational bias in this corpus, for a debiased sample use
// the Masiero+ (2009) TALCS data (email him, it's not available online) to debias
let COEFFS=[16.281164,0.028503766,0.0082109707,-0.045571083,-0.38347533,
              -0.0034659032,-0.0019526051,-0.073798858,0.0037193281];
let P_TRUE=4.087;                  // hours (current object)
const NIGHT=8.0; let SIGMA=0.04;
// real CMA-ES optimized cadences (hours within night), short-period bin
const OPT={
  8 :{t:[0,0.6178,1.3936,2.7067,3.8330,6.0118,6.8462,8.0000], ar:0.590},
  9 :{t:[0,0.6518,1.1289,3.3735,4.1571,5.9142,6.2759,7.5443,8.0000], ar:0.524},
  10:{t:[0,1.1051,1.5405,2.6623,3.4383,5.9040,6.5359,6.9400,7.4344,8.0000], ar:0.508},
};
const uniform=n=>Array.from({length:n},(_,i)=>i*NIGHT/(n-1));
// uniform-baseline holdout A_R (short bin) for the HUD readout — matches the headline table
const AR_UNIFORM = {8:0.693, 9:0.631, 10:0.574};

/* ── math ──────────────────────────────────────────────────────────────── */
const TAU=2*Math.PI;
function truthMag(ph){let m=COEFFS[0];for(let k=1;k<=4;k++)
  m+=COEFFS[2*k-1]*Math.cos(TAU*k*ph)+COEFFS[2*k]*Math.sin(TAU*k*ph);return m;}
// zero-mean light-curve template (the known shape) for matched-template periodogram
let TMEAN=0;
function recomputeTMEAN(){let s=0,M=2000;for(let i=0;i<M;i++)s+=truthMag(i/M);TMEAN=s/M;}
recomputeTMEAN();
const shape=ph=>truthMag(ph)-TMEAN;
// deterministic noise for the single displayed realization (fixed seed)
const SEED=20260616;
function mulberry32(a){return function(){a|=0;a=a+0x6D2B79F5|0;let t=Math.imul(a^a>>>15,1|a);
  t=t+Math.imul(t^t>>>7,61|t)^t;return((t^t>>>14)>>>0)/4294967296;};}
function gauss(r){let u=0,v=0;while(!u)u=r();while(!v)v=r();return Math.sqrt(-2*Math.log(u))*Math.cos(TAU*v);}
function observe(times){const r=mulberry32(SEED);return times.map(t=>{
  const ph=((t)/P_TRUE)%1; return{t,ph,mag:truthMag(ph)+SIGMA*gauss(r)};});}

// solve symmetric KxK normal equations (Gaussian elimination)
function solveSym(A,b){const n=b.length,M=A.map((r,i)=>r.concat(b[i]));
  for(let c=0;c<n;c++){let p=c;for(let r=c+1;r<n;r++)if(Math.abs(M[r][c])>Math.abs(M[p][c]))p=r;
    [M[c],M[p]]=[M[p],M[c]];const d=M[c][c]||1e-12;
    for(let r=0;r<n;r++){if(r===c)continue;const f=M[r][c]/d;for(let k=c;k<=n;k++)M[r][k]-=f*M[c][k];}}
  return M.map((r,i)=>r[n]/(r[i][i]||1e-12)).map((_,i)=>M[i][n]/(M[i][i]||1e-12));}
// blind 2nd-order Fourier periodogram (matches production recover_period_falc):
// at each trial P, fit m(t) = c0 + c1·cos(2π t/P) + c2·sin(2π t/P) + c3·cos(4π t/P) + c4·sin(4π t/P)
// 5 free parameters, N=8 obs → 3 dof; alias structure now visible because the fit is BLIND to the truth shape
function powAt(obs,P){const n=obs.length;let mm=0;for(const o of obs)mm+=o.mag;mm/=n;
  const omg=TAU/P;
  const AtA=[[0,0,0,0,0],[0,0,0,0,0],[0,0,0,0,0],[0,0,0,0,0],[0,0,0,0,0]],Atb=[0,0,0,0,0];
  for(const o of obs){
    const row=[1,Math.cos(omg*o.t),Math.sin(omg*o.t),Math.cos(2*omg*o.t),Math.sin(2*omg*o.t)];
    for(let r=0;r<5;r++){Atb[r]+=row[r]*o.mag;for(let c=0;c<5;c++)AtA[r][c]+=row[r]*row[c];}
  }
  const x=solveSym(AtA,Atb);if(!x)return 0;
  let rss=0,tss=0;
  for(const o of obs){const yp=x[0]+x[1]*Math.cos(omg*o.t)+x[2]*Math.sin(omg*o.t)+x[3]*Math.cos(2*omg*o.t)+x[4]*Math.sin(2*omg*o.t);
    rss+=(o.mag-yp)**2;tss+=(o.mag-mm)**2;}
  if(tss<1e-12)return 0;return Math.max(0,1-rss/tss);}
// Period grid: PMIN=2.2h matches the asteroid spin-barrier cutoff used in production (alias_rate_model);
// PMAX=8.0h spans the full short-period bin [2.2, 8] h used in production (alias_rate_model).
// The 2.2h floor naturally excludes spurious sub-spin-barrier
// half-period aliases (e.g. 2.04h for the 4.087h rotator 5745) that no physical asteroid could exhibit.
const PMIN=2.2,PMAX=8.0,NGRID=520;
const periods=Array.from({length:NGRID},(_,i)=>PMIN+(PMAX-PMIN)*i/(NGRID-1));
const PK_FLOOR=0.30;   // min variance-explained for a peak to count as a candidate period

function pipeline(times){
  const obs=observe(times);
  const power=periods.map(P=>powAt(obs,P));
  // Boltzmann posterior p(P) ∝ exp(−RSS(P)/T*), T* = 2σ²: the Gaussian profile posterior and the
  // production optimization target. TSS is constant across the grid, so RSS(P) = TSS·(1 − VE(P));
  // the peak is normalised to 1 for display.
  let mm=0; for(const o of obs) mm+=o.mag; mm/=obs.length;
  let tss=0; for(const o of obs) tss+=(o.mag-mm)*(o.mag-mm);
  const Tstar=2*SIGMA*SIGMA; let veMax=0; for(const v of power) if(v>veMax) veMax=v;
  const post=power.map(v=>Math.exp(-tss*(veMax-v)/Tstar));
  // detect competing peaks: local maxima above floor, merged within 0.18 h
  let idx=[];for(let i=1;i<power.length-1;i++)
    if(power[i]>=power[i-1]&&power[i]>power[i+1]&&power[i]>PK_FLOOR)idx.push(i);
  idx.sort((a,b)=>power[b]-power[a]);
  const keep=[];for(const i of idx){if(keep.some(j=>Math.abs(periods[j]-periods[i])<0.18))continue;keep.push(i);}
  // entropy of the Boltzmann posterior over the contending peaks → effective number of candidate periods
  const w=keep.map(i=>post[i]),Z=w.reduce((a,b)=>a+b,0)||1;
  const p=w.map(v=>v/Z);let H=0;for(const pi of p)if(pi>1e-12)H-=pi*Math.log(pi);
  const eH=keep.length?Math.exp(H):1;
  let ai=0;for(let i=1;i<power.length;i++)if(power[i]>power[ai])ai=i;
  const peaks=keep.map(i=>({P:periods[i],pw:power[i]}));
  return{obs,power,post,H,argP:periods[ai],peaks};
}

/* ── canvas helpers ────────────────────────────────────────────────────── */
const css=v=>getComputedStyle(document.documentElement).getPropertyValue(v).trim();
function fit(c){const dpr=Math.min(devicePixelRatio||1,2);
  c._h=c._h||c.height;
  const w=c.getBoundingClientRect().width;
  c.style.height=c._h+'px';
  c.width=w*dpr; c.height=c._h*dpr;
  const x=c.getContext('2d');x.setTransform(dpr,0,0,dpr,0,0);
  return{x,w,h:c._h};}

const C={pg:document.getElementById('pg'),night:document.getElementById('night'),
  fold:document.getElementById('fold')};

function drawPeriodogram(power,peaks,foldP,argP,col,post){
  const{x,w,h}=fit(C.pg);x.clearRect(0,0,w,h);
  const padL=44,padR=10,padT=14,padB=40,gw=w-padL-padR,gh=h-padT-padB;
  const X=i=>padL+gw*(periods[i]-PMIN)/(PMAX-PMIN);
  const Xp=P=>padL+gw*(P-PMIN)/(PMAX-PMIN);
  const Y=v=>padT+gh*(1-v);
  // baseline
  x.strokeStyle='rgba(226,221,212,.14)';x.lineWidth=1;
  x.beginPath();x.moveTo(padL,Y(0));x.lineTo(w-padR,Y(0));x.stroke();
  // true period marker
  x.strokeStyle=css('--gold');x.globalAlpha=.55;x.setLineDash([3,4]);x.lineWidth=1;
  x.beginPath();x.moveTo(Xp(P_TRUE),padT-4);x.lineTo(Xp(P_TRUE),Y(0));x.stroke();
  x.setLineDash([]);x.globalAlpha=1;
  x.fillStyle=css('--gold');x.font="500 10px 'JetBrains Mono',monospace";x.textAlign='center';
  x.fillText('true P',Xp(P_TRUE),padT-6);
  // curve
  x.beginPath();for(let i=0;i<power.length;i++){const px=X(i),py=Y(power[i]);i?x.lineTo(px,py):x.moveTo(px,py);}
  x.strokeStyle=col;x.lineWidth=1.8;x.stroke();
  // Boltzmann posterior p(P) ∝ exp(−RSS/T*), T* = 2σ² — the optimization target, drawn as a dotted
  // cyan line so it is a distinct mark type from the solid variance-explained curve (a non-colour
  // channel, for colour-vision accessibility). Sharp where the recovery is confident; split into
  // multiple spikes (true + alias) where the cadence leaves the period ambiguous.
  if(post){
    let pmax=0; for(const v of post) if(v>pmax) pmax=v; pmax=pmax||1;
    x.beginPath();for(let i=0;i<post.length;i++){const px=X(i),py=Y(post[i]/pmax);i?x.lineTo(px,py):x.moveTo(px,py);}
    x.strokeStyle='#6fd9d4';x.lineWidth=2;x.lineCap='round';x.setLineDash([1,5]);x.stroke();
    x.setLineDash([]);x.lineCap='butt';
  }
  // contender peak markers
  if(peaks)for(const pk of peaks){const px=Xp(pk.P),py=Y(pk.pw);
    x.fillStyle=col;x.globalAlpha=.9;x.beginPath();x.arc(px,py,2.6,0,TAU);x.fill();x.globalAlpha=1;}
  // recovered peak (argmax): emphasized marker coloured by correctness — signals where THIS cadence points
  {
    const correct = Math.abs(argP-P_TRUE) < 0.12;
    const recCol  = correct ? css('--green') : css('--red');
    const rx = Xp(argP);
    let bi=0,bd=1e9; for(let i=0;i<periods.length;i++){const d=Math.abs(periods[i]-argP);if(d<bd){bd=d;bi=i;}}
    const ry = Y(power[bi]);
    if(!correct){                                   // dashed drop line for the wrong peak
      x.strokeStyle=recCol;x.globalAlpha=.5;x.setLineDash([3,4]);x.lineWidth=1;
      x.beginPath();x.moveTo(rx,padT-2);x.lineTo(rx,Y(0));x.stroke();
      x.setLineDash([]);x.globalAlpha=1;
    }
    x.beginPath();x.arc(rx,ry,6.5,0,TAU);x.strokeStyle=recCol;x.globalAlpha=.4;x.lineWidth=1.5;x.stroke();x.globalAlpha=1;
    x.beginPath();x.arc(rx,ry,4,0,TAU);x.fillStyle=recCol;x.fill();
    if(!correct){                                   // label nudged below when it would collide with 'true P'
      const near = Math.abs(rx - Xp(P_TRUE)) < 48;
      x.fillStyle=recCol;x.font="600 10px 'JetBrains Mono',monospace";x.textAlign='center';
      x.fillText('alias', rx, near ? padT+11 : padT-6);
    }
  }
  // fold marker (selected period)
  x.strokeStyle=css('--blue');x.lineWidth=1.4;
  x.beginPath();x.moveTo(Xp(foldP),padT);x.lineTo(Xp(foldP),Y(0));x.stroke();
  x.fillStyle=css('--blue');x.beginPath();x.arc(Xp(foldP),padT+3,3,0,TAU);x.fill();
  // axis ticks + labels
  x.fillStyle='rgba(226,221,212,.5)';x.font="10px 'JetBrains Mono',monospace";
  x.textAlign='center';
  for(let P=3;P<=7;P++)x.fillText(P+'h',Xp(P),h-12);
  x.fillText('trial period (hours)',w/2,h-1);
  x.textAlign='right';
  for(const v of [0,0.5,1.0])x.fillText(v.toFixed(1),padL-2,Y(v)+3);
  x.save();x.translate(padL-30,padT+gh/2);x.rotate(-Math.PI/2);
  x.textAlign='center';x.fillText('variance explained',0,0);x.restore();
  C.pg._Xp=Xp;C.pg._padT=padT;C.pg._Yb=Y(0);
}

function drawNight(times,col){
  const{x,w,h}=fit(C.night);x.clearRect(0,0,w,h);
  const padX=14,bw=w-2*padX,cy=h/2-6;
  x.strokeStyle='rgba(226,221,212,.18)';x.lineWidth=1;
  x.beginPath();x.moveTo(padX,cy);x.lineTo(w-padX,cy);x.stroke();
  for(const t of times){const px=padX+bw*t/NIGHT;
    x.strokeStyle=col;x.lineWidth=2;x.beginPath();x.moveTo(px,cy-13);x.lineTo(px,cy+13);x.stroke();
    x.fillStyle=col;x.beginPath();x.arc(px,cy-13,2.4,0,TAU);x.fill();}
  // tick marks + labels at 0, 4, 8 h
  x.fillStyle='rgba(226,221,212,.45)';x.font="9.5px 'JetBrains Mono',monospace";
  x.textAlign='center';
  for(const t of [0,4,8]){const px=padX+bw*t/NIGHT;
    x.strokeStyle='rgba(226,221,212,.3)';x.beginPath();x.moveTo(px,cy+15);x.lineTo(px,cy+18);x.stroke();
    x.fillText(t+'h',px,cy+28);}
}

function drawFold(obs,P,col){
  const{x,w,h}=fit(C.fold);x.clearRect(0,0,w,h);
  const padL=38,padR=8,padT=8,padB=22,gw=w-padL-padR,gh=h-padT-padB;
  let lo=Infinity,hi=-Infinity;for(let i=0;i<=80;i++){const m=truthMag(i/80);if(m<lo)lo=m;if(m>hi)hi=m;}
  const pad=(hi-lo)*0.18;lo-=pad;hi+=pad;
  const X=ph=>padL+gw*ph, Y=m=>padT+gh*(m-lo)/(hi-lo);
  x.beginPath();for(let i=0;i<=120;i++){const ph=i/120,m=truthMag(ph);i?x.lineTo(X(ph),Y(m)):x.moveTo(X(ph),Y(m));}
  x.strokeStyle='rgba(226,221,212,.5)';x.lineWidth=1.3;x.stroke();
  for(const o of obs){const ph=((o.t)/P)%1;
    x.fillStyle=css('--blue');x.beginPath();x.arc(X(ph),Y(o.mag),3,0,TAU);x.fill();
    x.strokeStyle='rgba(7,9,26,.8)';x.lineWidth=1;x.stroke();}
  const cols=5,A=[],b=[];for(const o of obs){const ph=((o.t)/P)%1,row=[1];
    for(let k=1;k<=2;k++){row.push(Math.cos(TAU*k*ph));row.push(Math.sin(TAU*k*ph));}A.push(row);b.push(o.mag);}
  const AtA=Array.from({length:cols},()=>Array(cols).fill(0)),Atb=Array(cols).fill(0);
  for(let i=0;i<obs.length;i++)for(let r=0;r<cols;r++){Atb[r]+=A[i][r]*b[i];for(let c=0;c<cols;c++)AtA[r][c]+=A[i][r]*A[i][c];}
  const xx=solveSym(AtA,Atb);
  x.beginPath();for(let i=0;i<=120;i++){const ph=i/120;let m=xx[0];
    for(let k=1;k<=2;k++)m+=xx[2*k-1]*Math.cos(TAU*k*ph)+xx[2*k]*Math.sin(TAU*k*ph);
    i?x.lineTo(X(ph),Y(m)):x.moveTo(X(ph),Y(m));}
  x.strokeStyle=css('--gold');x.lineWidth=1.6;x.globalAlpha=.95;x.stroke();x.globalAlpha=1;
  // axis labels
  x.fillStyle='rgba(226,221,212,.45)';x.font="9.5px 'JetBrains Mono',monospace";
  // y ticks: brighter on top → smaller mag at top. show 2 ticks
  x.textAlign='right';
  const lo_disp=lo+pad, hi_disp=hi-pad;       // back out to model mag range
  x.fillText(lo_disp.toFixed(2),padL-3,Y(lo_disp)+3);
  x.fillText(hi_disp.toFixed(2),padL-3,Y(hi_disp)+3);
  x.save();x.translate(padL-30,padT+gh/2);x.rotate(-Math.PI/2);
  x.textAlign='center';x.fillText('V mag',0,0);x.restore();
  // x ticks
  x.textAlign='center';
  for(const ph of [0,0.5,1]){x.fillText(ph.toFixed(1),X(ph),padT+gh+11);}
  x.fillText('rotation phase',padL+gw/2,h-3);
}

/* ── state & render ────────────────────────────────────────────────────── */
let N=8, mode='uniform', foldP=P_TRUE, anim=null, curPeaks=[];
const reduce=matchMedia('(prefers-reduced-motion: reduce)').matches;
const pgLive=document.getElementById('pg-live');
const hudEh=document.getElementById('hud-eh'),
      hudArg=document.getElementById('hud-arg'),
      hudAr=document.getElementById('hud-ar'),
      hudArCi=document.getElementById('hud-ar-ci'),
      nightSub=document.getElementById('nightsub'),
      foldSub=document.getElementById('foldsub');

function timesFor(m,n){return m==='uniform'?uniform(n):m==='custom'?customTimes.slice():OPT[n].t.slice();}
function modeColor(m){return m==='uniform'?css('--red'):m==='custom'?'#a98cd0':css('--green');}
function lerpTimes(a,b,t){return a.map((v,i)=>v+(b[i]-v)*t);}

function renderTimes(times,m){
  const col = modeColor(m);
  document.documentElement.style.setProperty('--leg-curve', col);
  const P=pipeline(times);
  curPeaks=P.peaks;
  drawPeriodogram(P.power,P.peaks,foldP,P.argP,col,P.post);
  drawNight(times,col);
  drawFold(P.obs,foldP,col);
  hudEh.textContent=P.H.toFixed(2);
  hudEh.style.color=col;
  hudArg.textContent=P.argP.toFixed(2)+' h';
  nightSub.textContent = m==='uniform'
    ? `${times.length} pts · even ${(NIGHT/(times.length-1)).toFixed(2)} h spacing`
    : (m==='custom' ? `${times.length} pts · custom` : `${times.length} pts · CMA-ES`);
  const atTrue = Math.abs(foldP-P_TRUE)<0.06;
  foldSub.innerHTML = atTrue
    ? `folded at <span style="color:var(--gold)">${foldP.toFixed(2)} h</span>, the true period. Points lock to the lightcurve shape.`
    : `folded at <span style="color:var(--red)">${foldP.toFixed(2)} h</span>, an alias of ${P_TRUE.toFixed(2)} h. Points scatter; no coherent shape recovered.`;
  return P;
}

function snap(m){foldP=P_TRUE;renderTimes(timesFor(m,N),m);}

function morphTo(m){
  if(anim)cancelAnimationFrame(anim);
  const from=mode, a=timesFor(from,N), b=timesFor(m,N);
  mode=m; foldP=P_TRUE;
  if(reduce){snap(m);return;}
  const dur=1500,t0=performance.now();
  const ease=t=>t<.5?4*t*t*t:1-Math.pow(-2*t+2,3)/2;
  (function step(now){const k=Math.min(1,(now-t0)/dur),e=ease(k);
    renderTimes(lerpTimes(a,b,e),m);
    if(k>=1){anim=null;}else anim=requestAnimationFrame(step);})(t0);
}

/* ── corpus + object selector ───────────────────────────────────────────────── */
const CORPUS_FALLBACK = {
  "default":"5745",
  "asteroids":[
    {"id":"5745","name":"1991 AN","period":4.087,"sigma":0.04,"coeffs":[16.2811636,0.0285038,0.008211,-0.0455711,-0.3834753,-0.0034659,-0.0019526,-0.0737989,0.0037193],"arU":{"8":1.0,"9":0.53,"10":0.3},"arO":{"8":0.0,"9":0.0,"10":0.02}},
    {"id":"2511","name":"Patterson","period":4.144,"sigma":0.04,"coeffs":[16.6567907,0.0299897,-0.0110949,0.1329018,0.357672,0.0013955,-0.0096949,-0.039707,0.0377514],"arU":{"8":0.92,"9":0.86,"10":0.07},"arO":{"8":0.02,"9":0.0,"10":0.21}},
    {"id":"65733","name":"1993 PC","period":4.185,"sigma":0.04,"coeffs":[16.2239434,0.028787,-0.0072687,0.2829571,-0.2387903,-0.0112653,0.0110574,-0.0015641,-0.0483316],"arU":{"8":0.73,"9":0.34,"10":0.71},"arO":{"8":0.03,"9":0.0,"10":0.0}},
    {"id":"852","name":"Wladilena","period":4.613,"sigma":0.04,"coeffs":[14.5422752,0.0417678,0.0348323,0.0006018,-0.0828188,0.0239833,-0.0134262,0.0144974,-0.0113255],"arU":{"8":0.83,"9":0.38,"10":0.44},"arO":{"8":0.68,"9":0.48,"10":0.33}},
    {"id":"6870","name":"Pauldavies","period":4.487,"sigma":0.04,"coeffs":[16.8314645,-0.0458052,-0.0457754,0.1579157,0.1670717,0.0059002,-0.0113991,-0.0408813,-0.012837],"arU":{"8":0.29,"9":0.32,"10":0.47},"arO":{"8":0.65,"9":0.71,"10":0.27}}
  ]
};
let curObjId='5745';
function applyObject(o){
  COEFFS=o.coeffs.slice(); P_TRUE=o.period; SIGMA=(o.sigma!=null)?o.sigma:0.04;
  curObjId=o.id; recomputeTMEAN(); foldP=P_TRUE;
}
function buildObjSelector(corpus){
  const btn=document.getElementById('objbtn'), lbl=document.getElementById('objbtn-label'),
        menu=document.getElementById('objmenu'), dd=document.getElementById('objdd');
  const byId=id=>corpus.asteroids.find(a=>a.id===id);
  const fmt=o=>`${o.id} · ${o.name} · ${o.period.toFixed(2)} h`;
  menu.innerHTML='';
  corpus.asteroids.forEach(o=>{const li=document.createElement('li');
    li.id='objopt-'+o.id; li.dataset.id=o.id; li.setAttribute('role','option'); li.tabIndex=-1;
    li.textContent=fmt(o); menu.appendChild(li);});
  const items=()=>[...menu.children];
  function setOpen(open){ menu.hidden=!open; btn.setAttribute('aria-expanded',String(open));
    if(open){ const cur=menu.querySelector('[aria-selected="true"]')||menu.firstChild; cur&&cur.focus(); } }
  function choose(id,render){ const o=byId(id); if(!o)return;
    lbl.textContent=fmt(o); items().forEach(li=>li.setAttribute('aria-selected',String(li.dataset.id===id)));
    applyObject(o); if(render!==false){ snap(mode); updateAR(); updatePopView(); } }
  btn.onclick=()=>setOpen(menu.hidden);
  btn.addEventListener('keydown',e=>{ if(e.key==='ArrowDown'||e.key==='Enter'||e.key===' '){e.preventDefault(); setOpen(true);} });
  menu.addEventListener('click',e=>{ const li=e.target.closest('li'); if(!li)return; choose(li.dataset.id); setOpen(false); btn.focus(); });
  menu.addEventListener('keydown',e=>{ const it=items(); let i=it.indexOf(document.activeElement);
    if(e.key==='ArrowDown'){e.preventDefault(); (it[Math.min(it.length-1,i+1)]||it[0]).focus();}
    else if(e.key==='ArrowUp'){e.preventDefault(); (it[Math.max(0,i-1)]||it[0]).focus();}
    else if(e.key==='Enter'||e.key===' '){e.preventDefault(); choose(document.activeElement.dataset.id); setOpen(false); btn.focus();}
    else if(e.key==='Escape'){e.preventDefault(); setOpen(false); btn.focus();} });
  document.addEventListener('click',e=>{ if(!dd.contains(e.target)) setOpen(false); });
  choose(corpus.default||corpus.asteroids[0].id, false);
}
function initCorpus(corpus){ buildObjSelector(corpus); buildPopView(corpus); snap('uniform'); updateAR(); updatePopView(); }

// corpus dumbbell: stored uniform/optimized (authoritative) plus the live custom cadence.
// one object is shown by default; the button computes the custom cadence across all five.
let POPCORPUS=null, popMode='single', hasCustom=false;
const customARCache=new Map();
function buildPopView(corpus){ POPCORPUS=corpus; }
function customARFor(obj){
  const sig=`${obj.id}|${N}|${customTimes.map(t=>t.toFixed(3)).join(',')}`;
  if(customARCache.has(sig)) return customARCache.get(sig);
  const k=aliasFails(obj.coeffs,obj.period,customTimes,AR_NTRIALS,obj.sigma,AR_SEED,AR_NGRID);
  const p=k/AR_NTRIALS; customARCache.set(sig,p); return p;
}
function customValueFor(obj){                              // reuse the HUD's value for the selected object
  if(obj.id===curObjId){ const c=arCache.get(arKey('custom',N)); if(c) return c.p; }
  return customARFor(obj);
}
function popObjs(){ const a=POPCORPUS.asteroids; return popMode==='all'?a:a.filter(o=>o.id===curObjId); }
function updatePopView(){
  const host=document.getElementById('popsvg'); if(!host||!POPCORPUS) return;
  const all=POPCORPUS.asteroids; if(!all.length || !all[0].arU){ host.innerHTML=''; return; }
  const objs=popObjs(), key=String(N);
  const cust={}; if(hasCustom) objs.forEach(o=>{ cust[o.id]=customValueFor(o); });
  const W=560, top=12, rowH=30, axisH=30, L=58, R=W-18, span=R-L;
  const baseY=top+objs.length*rowH, H=baseY+axisH;
  const xf=a=>L+Math.max(0,Math.min(1,a))*span;
  const bad=css('--red'), good=css('--green'), vio='#a98cd0';
  let s=`<svg viewBox="0 0 ${W} ${H}" xmlns="http://www.w3.org/2000/svg" style="width:100%;height:auto;display:block" font-family="'JetBrains Mono',monospace">`;
  [0,0.25,0.5,0.75,1].forEach(t=>{const x=xf(t);
    s+=`<line x1="${x}" y1="${top-2}" x2="${x}" y2="${baseY}" stroke="rgba(226,221,212,0.06)"/>`;
    s+=`<line x1="${x}" y1="${baseY}" x2="${x}" y2="${baseY+4}" stroke="rgba(226,221,212,0.28)"/>`;
    s+=`<text x="${x}" y="${baseY+15}" fill="rgba(226,221,212,0.45)" font-size="9" text-anchor="middle">${t}</text>`;});
  s+=`<text x="${(L+R)/2}" y="${H-1}" fill="rgba(226,221,212,0.4)" font-size="9" text-anchor="middle">alias rate A_R  ·  lower is better</text>`;
  objs.forEach((o,i)=>{
    const u=o.arU[key], v=o.arO[key]; if(u==null||v==null) return;
    const y=top+i*rowH+rowH/2, sel=o.id===curObjId;
    if(sel && popMode==='all') s+=`<rect x="0" y="${y-rowH/2}" width="${W}" height="${rowH}" fill="rgba(196,162,88,0.08)"/>`;
    s+=`<text x="${L-10}" y="${y+3}" text-anchor="end" font-size="10" fill="${sel?'#c4a258':'rgba(226,221,212,0.6)'}">${o.id}</text>`;
    s+=`<line x1="${L}" y1="${y}" x2="${R}" y2="${y}" stroke="rgba(226,221,212,0.06)"/>`;
    s+=`<line x1="${xf(u)}" y1="${y}" x2="${xf(v)}" y2="${y}" stroke="rgba(226,221,212,0.32)" stroke-width="1.6"/>`;
    s+=`<circle cx="${xf(u)}" cy="${y}" r="4" fill="${bad}"/>`;
    s+=`<circle cx="${xf(v)}" cy="${y}" r="4.5" fill="${good}"/>`;
    if(hasCustom && cust[o.id]!=null) s+=`<circle cx="${xf(cust[o.id])}" cy="${y}" r="3.4" fill="${vio}" stroke="#0b0e1f" stroke-width="0.8"/>`;
  });
  s+=`</svg>`;
  host.innerHTML=s;
  const lc=document.getElementById('pop-leg-custom'); if(lc) lc.hidden=!hasCustom;
  const pn=document.getElementById('pop-n'); if(pn) pn.textContent='N = '+N;
  const btn=document.getElementById('pop-all'); if(btn) btn.textContent = popMode==='all'?'show selected only':'compute all five';
}
function setPopAll(on){
  const btn=document.getElementById('pop-all');
  if(on && hasCustom){                                     // heavy path: custom cadence across all five
    if(btn){ btn.setAttribute('aria-busy','true'); btn.textContent='computing…'; }
    requestAnimationFrame(()=>requestAnimationFrame(()=>{
      popMode='all'; POPCORPUS.asteroids.forEach(customValueFor);   // warm the cache
      if(btn) btn.removeAttribute('aria-busy');
      updatePopView();
    }));
  } else { popMode = on?'all':'single'; updatePopView(); }
}

/* ── live alias-rate engine: production 2nd-order FALC port, f ∈ [24/20, 24/2.2] ─
   mirrors phase2_alias.alias_rate_model — synthetic draws from the 4-term truth
   model, FALC RSS recovery, success = |Δp|/p < 0.05. Reproduces the corpus
   arU/arO within the Wilson CI; the displayed [2.2,8] h periodogram above is a
   zoom of the same spectrum. */
const MOBILE = matchMedia('(pointer: coarse)').matches || innerWidth < 760;
const AR_NGRID = MOBILE?1000:1500, AR_NTRIALS = MOBILE?64:128, AR_SEED=8675309;
function inv5(A){const n=5,M=A.map((r,i)=>r.concat(Array.from({length:n},(_,j)=>i===j?1:0)));
  for(let c=0;c<n;c++){let p=c;for(let r=c+1;r<n;r++)if(Math.abs(M[r][c])>Math.abs(M[p][c]))p=r;
    [M[c],M[p]]=[M[p],M[c]];const d=M[c][c]||1e-12;for(let k=0;k<2*n;k++)M[c][k]/=d;
    for(let r=0;r<n;r++){if(r===c)continue;const f=M[r][c];for(let k=0;k<2*n;k++)M[r][k]-=f*M[c][k];}}
  return M.map(r=>r.slice(n));}
function aliasFails(coeffs,period,obs,ntr,sigma,seed,ng){
  const N=obs.length, jd=obs.map(t=>t/24), pd=period/24;
  const clean=jd.map(t=>{const phi=(t%pd)/pd;let m=coeffs[0];
    for(let k=1;k<=4;k++)m+=coeffs[2*k-1]*Math.cos(TAU*k*phi)+coeffs[2*k]*Math.sin(TAU*k*phi);return m;});
  const fmin=24/20,fmax=24/2.2,freqs=new Float64Array(ng);
  for(let i=0;i<ng;i++)freqs[i]=fmin+(fmax-fmin)*i/(ng-1);
  const Dall=new Array(ng),Inv=new Array(ng);
  for(let g=0;g<ng;g++){const f=freqs[g],D=new Array(N);
    for(let n=0;n<N;n++){const a=TAU*f*jd[n];D[n]=[1,Math.cos(a),Math.sin(a),Math.cos(2*a),Math.sin(2*a)];}
    Dall[g]=D;const M=[[0,0,0,0,0],[0,0,0,0,0],[0,0,0,0,0],[0,0,0,0,0],[0,0,0,0,0]];
    for(let n=0;n<N;n++)for(let i=0;i<5;i++)for(let j=0;j<5;j++)M[i][j]+=D[n][i]*D[n][j];
    for(let i=0;i<5;i++)M[i][i]+=1e-10;Inv[g]=inv5(M);}
  const r=mulberry32(seed>>>0);let fails=0;
  for(let t=0;t<ntr;t++){const mag=new Float64Array(N);for(let n=0;n<N;n++)mag[n]=clean[n]+sigma*gauss(r);
    let best=Infinity,bg=0;
    for(let g=0;g<ng;g++){const D=Dall[g],IV=Inv[g],Dtm=[0,0,0,0,0];
      for(let n=0;n<N;n++)for(let i=0;i<5;i++)Dtm[i]+=D[n][i]*mag[n];
      const c=[0,0,0,0,0];for(let i=0;i<5;i++){let s=0;for(let j=0;j<5;j++)s+=IV[i][j]*Dtm[j];c[i]=s;}
      let rss=0;for(let n=0;n<N;n++){let yp=0;for(let i=0;i<5;i++)yp+=D[n][i]*c[i];const e=mag[n]-yp;rss+=e*e;}
      if(rss<best){best=rss;bg=g;}}
    if(Math.abs(24/freqs[bg]-period)/period>=0.05)fails++;}
  return fails;}
function wilson(k,n){if(n<=0)return[NaN,NaN];const z=1.96,p=k/n,z2=z*z,den=1+z2/n,
  ctr=(p+z2/(2*n))/den,rad=z*Math.sqrt(p*(1-p)/n+z2/(4*n*n))/den;return[Math.max(0,ctr-rad),Math.min(1,ctr+rad)];}
const arCache=new Map(); let arReqId=0;
function arKey(m,n){return m==='custom'
  ? `${curObjId}|custom|${customTimes.map(t=>t.toFixed(3)).join(',')}`
  : `${curObjId}|${m}|${n}`;}
function arColor(p){const h=Math.round((1-p)*132); return `hsl(${h},60%,62%)`;}  // p→1 red (fails), p→0 green (works)
function showAR(r){
  hudAr.classList.remove('pending');
  hudAr.textContent=r.p.toFixed(2);
  hudAr.style.color=arColor(r.p);
  hudArCi.textContent=`[${r.lo.toFixed(2)}, ${r.hi.toFixed(2)}]`;
  if(!reduce){ hudAr.classList.remove('bump'); void hudAr.offsetWidth; hudAr.classList.add('bump'); }
}
function updateAR(){
  const key=arKey(mode,N), times=timesFor(mode,N);
  if(arCache.has(key)){showAR(arCache.get(key));return;}
  hudAr.classList.add('pending');hudAr.textContent='···';hudArCi.textContent='';
  const id=++arReqId;
  requestAnimationFrame(()=>requestAnimationFrame(()=>{
    if(id!==arReqId)return;                            // superseded by a newer request
    const k=aliasFails(COEFFS,P_TRUE,times,AR_NTRIALS,SIGMA,AR_SEED,AR_NGRID);
    const ci=wilson(k,AR_NTRIALS), r={p:k/AR_NTRIALS,lo:ci[0],hi:ci[1]};
    arCache.set(key,r); if(id===arReqId){ showAR(r); if(POPCORPUS) updatePopView(); }
  }));
}

/* ── drag night points → custom cadence ─────────────────────────────────────── */
let customTimes=uniform(8), dragIdx=-1;
function nightGeom(){const rect=C.night.getBoundingClientRect();return {rect,padX:14,bw:rect.width-28};}
function nightXToT(clientX){const {rect,padX,bw}=nightGeom();
  return Math.max(0,Math.min(NIGHT,(clientX-rect.left-padX)/bw*NIGHT));}
function nearestPoint(clientX){const {rect,padX,bw}=nightGeom(),x=clientX-rect.left,t=timesFor(mode,N);
  let bi=-1,bd=14;for(let i=0;i<t.length;i++){const d=Math.abs(padX+bw*t[i]/NIGHT-x);if(d<bd){bd=d;bi=i;}}return bi;}
C.night.addEventListener('pointerdown',ev=>{
  const i=nearestPoint(ev.clientX); if(i<0)return;
  if(mode!=='custom'){customTimes=timesFor(mode,N).slice(); mode='custom';
    document.querySelectorAll('#seg button').forEach(b=>b.setAttribute('aria-pressed',String(b.dataset.mode==='custom')));}
  dragIdx=i; try{C.night.setPointerCapture(ev.pointerId);}catch(e){}
  const dh=document.getElementById('draghint'); if(dh)dh.classList.add('dim');
  ev.preventDefault();});
C.night.addEventListener('pointermove',ev=>{
  if(dragIdx<0)return;
  customTimes[dragIdx]=nightXToT(ev.clientX);
  foldP=P_TRUE; renderTimes(customTimes,'custom');      // visual only — no MC during drag
  ev.preventDefault();});
function endDrag(ev){if(dragIdx<0)return; dragIdx=-1;
  try{C.night.releasePointerCapture(ev.pointerId);}catch(e){}
  hasCustom=true; customARCache.clear(); popMode='single';
  updateAR();}                                           // recompute alias rate on release
C.night.addEventListener('pointerup',endDrag);
C.night.addEventListener('pointercancel',endDrag);

/* controls */
document.querySelectorAll('#seg button').forEach(btn=>btn.onclick=()=>{
  document.querySelectorAll('#seg button').forEach(b=>b.setAttribute('aria-pressed',String(b===btn)));
  const m=btn.dataset.mode;
  if(m==='custom'){mode='custom';snap('custom');}
  else morphTo(m);
  updateAR();});
document.querySelectorAll('#nobs button').forEach(btn=>btn.onclick=()=>{
  document.querySelectorAll('#nobs button').forEach(b=>b.setAttribute('aria-pressed',String(b===btn)));
  N=+btn.dataset.n; customTimes=uniform(N); hasCustom=false; customARCache.clear(); popMode='single'; snap(mode); updateAR(); updatePopView();});
const popAllBtn=document.getElementById('pop-all');
if(popAllBtn) popAllBtn.onclick=()=>setPopAll(popMode!=='all');

/* click periodogram to fold */
C.pg.addEventListener('click',ev=>{
  const r=C.pg.getBoundingClientRect(),px=ev.clientX-r.left;
  const Xp=C.pg._Xp;if(!Xp)return;
  let best=P_TRUE,bd=1e9;for(const P of periods){const d=Math.abs(Xp(P)-px);if(d<bd){bd=d;best=P;}}
  foldP=best; renderTimes(timesFor(mode,N),mode);
  announceFold();});

/* keyboard: arrow keys move between detected peaks, Enter/Space folds there */
function announceFold(){
  if(pgLive){
    const atTrue = Math.abs(foldP-P_TRUE)<0.06;
    pgLive.textContent = `Folded at ${foldP.toFixed(2)} hours${atTrue?' (the true period)':''}.`;
  }
  // pulse the fold tile so it's clear the click below the chart drove the panel below
  const ft=document.getElementById('fold-tile');
  if(ft){ ft.classList.remove('pulse'); void ft.offsetWidth; ft.classList.add('pulse'); }
}
C.pg.addEventListener('keydown',ev=>{
  const k=ev.key;
  if(k!=='ArrowLeft'&&k!=='ArrowRight'&&k!=='Enter'&&k!==' ')return;
  ev.preventDefault();
  // build a sorted list of selectable periods: detected peaks plus the true period
  const sel=[...new Set([P_TRUE,...curPeaks.map(p=>p.P)])].sort((a,b)=>a-b);
  if(!sel.length)return;
  // find current index (nearest to foldP)
  let ci=0,cd=1e9;sel.forEach((P,i)=>{const d=Math.abs(P-foldP);if(d<cd){cd=d;ci=i;}});
  if(k==='ArrowLeft') ci=Math.max(0,ci-1);
  else if(k==='ArrowRight') ci=Math.min(sel.length-1,ci+1);
  foldP=sel[ci];
  renderTimes(timesFor(mode,N),mode);
  // pulse the fold tile
  const ft=document.getElementById('fold-tile');
  if(ft){ ft.classList.remove('pulse'); void ft.offsetWidth; ft.classList.add('pulse'); }
  // announce position among peaks
  if(pgLive){
    const atTrue = Math.abs(foldP-P_TRUE)<0.06;
    pgLive.textContent = `Peak ${ci+1} of ${sel.length}, period ${foldP.toFixed(2)} hours${atTrue?', the true period':''}. Press Enter to fold here.`;
  }
});

/* boot: load corpus → open on uniform (the ambiguous case); advancing is the reader's move */
addEventListener('resize',()=>renderTimes(timesFor(mode,N),mode));
window.addEventListener('load',()=>{
  fetch('data/astcadence_corpus.json').then(r=>r.ok?r.json():Promise.reject())
    .then(initCorpus).catch(()=>initCorpus(CORPUS_FALLBACK));
});

/* back-to-top: handled by writing-nav.js (shared, 400px threshold) */

/* sticky section nav: appears once you scroll past the hero, highlights active section */
(function(){
  const nav=document.getElementById('section-nav'); if(!nav) return;
  nav.hidden=false;
  const links=[...nav.querySelectorAll('a[data-section]')];
  const ids=links.map(a=>a.dataset.section);
  const targets=ids.map(id=>document.getElementById(id)).filter(Boolean);
  // appear when the sandbox section has scrolled off the bottom (past the population view)
  const sandboxEl=document.getElementById('sim-section');
  const setVisible=()=>{
    const bottom = sandboxEl ? sandboxEl.getBoundingClientRect().bottom : 800;
    nav.dataset.visible = bottom < 80 ? 'true' : 'false';
  };
  setVisible(); addEventListener('scroll', setVisible, {passive:true});
  // active highlight: section closest to top of viewport (allowing for nav height)
  const setActive=()=>{
    let active=null, bestDist=Infinity;
    const probe=120;
    for(const t of targets){
      const r=t.getBoundingClientRect();
      if(r.top<=probe){
        const d=probe-r.top;
        if(d<bestDist){bestDist=d; active=t.id;}
      }
    }
    if(!active && targets[0]) active=targets[0].id;
    links.forEach(a=>{
      if(a.dataset.section===active) a.setAttribute('aria-current','true');
      else a.removeAttribute('aria-current');
    });
  };
  setActive(); addEventListener('scroll', setActive, {passive:true});
  // sandbox is the first section: scroll to the true page top, not to its offset
  const top=links.find(a=>a.dataset.section==='sim-section');
  if(top) top.addEventListener('click',e=>{
    e.preventDefault();
    scrollTo({top:0, behavior: matchMedia('(prefers-reduced-motion: reduce)').matches ? 'auto' : 'smooth'});
    history.replaceState(null,'','#sim-section');
  });
})();
