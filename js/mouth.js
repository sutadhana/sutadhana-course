/* Mouth diagrams for the Pāḷi phonetics table (grammar guide → consonants):
   a small moving picture beside each row; tap it to see it large on the empty right side. */
(function(){
const P=(x,y)=>[x,y], lerp=(a,b,t)=>a+(b-a)*t, clamp=(x,a=0,b=1)=>Math.max(a,Math.min(b,x));
const ease=t=>t<.5?4*t*t*t:1-Math.pow(-2*t+2,3)/2;
const lerpPts=(A,B,t)=>A.map((p,i)=>[lerp(p[0],B[i][0],t),lerp(p[1],B[i][1],t)]);
function cr(pts,closed){
  const n=pts.length,f=v=>v.toFixed(1),g=i=>closed?pts[(i+n)%n]:pts[Math.max(0,Math.min(n-1,i))];
  let d=`M${f(pts[0][0])},${f(pts[0][1])}`;
  for(let i=0;i<(closed?n:n-1);i++){const p0=g(i-1),p1=g(i),p2=g(i+1),p3=g(i+2);
    d+=`C${f(p1[0]+(p2[0]-p0[0])/6)},${f(p1[1]+(p2[1]-p0[1])/6)} ${f(p2[0]-(p3[0]-p1[0])/6)},${f(p2[1]-(p3[1]-p1[1])/6)} ${f(p2[0])},${f(p2[1])}`}
  return d+(closed?"Z":"");
}

/* tongue: its underside is fixed to the floor of the mouth; only the upper surface and the free tip move */
const FLOOR=[P(236,254),P(229,236),P(216,222),P(194,216),P(160,214),P(132,216)];
const C={
 rest:     {t:[P(95,207),P(104,197),P(118,186),P(136,175),P(156,170),P(178,168),P(200,170),P(218,176),P(231,188),P(238,205),P(240,228),P(238,250)],u:[P(120,218),P(108,219),P(99,216)],jaw:1,lip:0},
 guttural: {t:[P(96,208),P(105,199),P(119,191),P(137,184),P(157,178),P(178,170),P(199,161),P(216,156),P(229,160),P(237,178),P(240,212),P(238,250)],u:[P(120,218),P(108,219),P(100,217)],jaw:1.5,lip:0},
 palatal:  {t:[P(97,209),P(104,196),P(116,179),P(134,162),P(154,150),P(176,147.5),P(198,151),P(216,161),P(229,177),P(237,198),P(240,225),P(238,250)],u:[P(120,218),P(108,219),P(100,217)],jaw:1.5,lip:0},
 retroflex:{t:[P(133,154),P(138,163),P(146,172),P(160,176),P(178,174),P(198,173),P(216,177),P(229,188),P(237,204),P(240,226),P(239,240),P(238,250)],u:[P(123,213),P(117,194),P(124,168)],jaw:1.5,lip:0},
 dental:   {t:[P(87,195),P(97,187),P(112,181),P(132,176),P(154,172),P(176,171),P(198,172),P(216,178),P(230,190),P(237,206),P(240,228),P(238,250)],u:[P(118,217),P(104,213),P(92,204)],jaw:2.5,lip:0},
 a:        {t:[P(97,210),P(106,201),P(120,192),P(138,184),P(158,180),P(179,179),P(200,181),P(218,187),P(230,197),P(237,211),P(240,230),P(238,250)],u:[P(121,219),P(110,220),P(101,218)],jaw:5,lip:0}
};
C.labial={...C.rest,jaw:0,lip:1};
const PIV=[298,140];
function rot(p,deg,w=1){const a=-deg*w*Math.PI/180,dx=p[0]-PIV[0],dy=p[1]-PIV[1];
  return [PIV[0]+dx*Math.cos(a)-dy*Math.sin(a),PIV[1]+dx*Math.sin(a)+dy*Math.cos(a)]}
const G=[
 {id:"guttural",name:"Guttural",pali:"kaṇṭhaja",c:"#2d302e",L:"k kh g gh ṅ",spot:[214,156],
  txt:"The <b>back (root) of the tongue</b> rises at the very back of the mouth, by the throat, and presses against the <b>soft palate</b>. The tip stays down.",
  lab:[["back of the tongue",[214,172],[176,236],"middle"],["soft palate",[246,148],[262,104],"middle"]]},
 {id:"palatal",name:"Palatal",pali:"tāluja",c:"#2d302e",L:"c ch j jh ñ",spot:[170,148],
  txt:"The <b>middle of the tongue</b> rises and presses against the <b>hard palate</b>. The tip stays behind the lower teeth.",
  lab:[["middle of the tongue",[176,164],[176,236],"middle"],["hard palate",[176,145],[176,104],"middle"]]},
 {id:"retroflex",name:"Retroflex",pali:"muddhaja",c:"#2d302e",L:"ṭ ṭh ḍ ḍh ṇ",spot:[134,152],
  txt:"The <b>tip curls up and back</b> and touches the roof, just <b>behind the gum ridge</b>.",
  lab:[["tip curled back",[128,176],[176,236],"middle"],["roof, behind the gum ridge",[140,146],[176,104],"middle"]]},
 {id:"dental",name:"Dental",pali:"dantaja",c:"#2d302e",L:"t th d dh n",spot:[87,194],
  txt:"The <b>tip of the tongue</b> touches the <b>back of the upper front teeth</b>, right at their edge.",
  lab:[["tip of the tongue",[96,197],[150,236],"middle"],["upper teeth",[90,172],[124,104],"middle"]]},
 {id:"labial",name:"Labial",pali:"oṭṭhaja",c:"#2d302e",L:"p ph b bh m",spot:[62,196],
  txt:"<b>Both lips</b> close and press together. The tongue rests.",
  lab:[["lips",[56,196],[40,250],"middle"]]}
];

const HEAD="M96,40 C90,56 84,62 80,74 C70,96 52,114 37,128 C32,135 37,143 50,146 C60,149 66,152 69,157 C65,166 58,175 57,184 C57,190 59,193 63,196 C58,200 57,208 60,214 C65,222 73,227 76,233 C70,245 66,257 70,269 C76,285 96,293 122,295 C150,297 170,302 180,318 L184,340 L320,340 L320,40 Z";
const CHIN="M63,196 C58,200 57,208 60,214 C65,222 73,227 76,233 C70,245 66,257 70,269 C76,285 96,293 122,295 C145,297 160,299 172,303";
const JAW=CHIN+" L236,308 L237,252 C231,236 220,222 196,215 C160,212 122,215 98,224 L90,205 C84,201 76,199 63,196 Z";
const AIR="M50,149 C58,136 66,112 80,94 C102,80 142,78 182,86 C222,94 252,108 268,124 C276,132 279,142 279,155 L280,340 L250,340 L250,298 C247,284 243,270 238,258 C232,250 220,244 196,242 C160,240 122,242 100,246 L76,234 L60,200 L60,192 L80,193 L94,172 C100,164 107,161 114,161 C126,158 134,150 152,148 C175,146 195,148 212,151 L212,143 L58,150 Z";
const PALATE="M56,149 L212,142 L212,152 C195,148 175,146 152,148 C134,150 126,158 114,161 C106,162 99,165 94,172 L84,168 L70,158 Z";
const VEL=[P(212,146),P(232,140),P(256,137),P(276,141),P(279,150),P(258,154),P(234,159),P(212,153)];


let UID=0;
function svgFor(g,vb,labels){const u=g.id+"-"+(UID++);return `<svg viewBox="${vb}" role="img" aria-label="${g.name}" focusable="false">
  <defs>
    <linearGradient id="sk${u}" x1="0" y1="0" x2="1" y2="1"><stop offset="0" stop-color="#f7e0d0"/><stop offset=".6" stop-color="#efc9b2"/><stop offset="1" stop-color="#e2b39a"/></linearGradient>
    <linearGradient id="tg${u}" x1="0" y1="0" x2="0" y2="1"><stop offset="0" stop-color="#f3a2a2"/><stop offset=".45" stop-color="#e07580"/><stop offset="1" stop-color="#c85865"/></linearGradient>
    <linearGradient id="lp${u}" x1="0" y1="0" x2="0" y2="1"><stop offset="0" stop-color="#e49a92"/><stop offset="1" stop-color="#c46d69"/></linearGradient>
    <linearGradient id="bn${u}" x1="0" y1="0" x2="1" y2="1"><stop offset="0" stop-color="#fbf4e5"/><stop offset="1" stop-color="#eadcbc"/></linearGradient>
    <linearGradient id="th${u}" x1="0" y1="0" x2="1" y2="0"><stop offset="0" stop-color="#fffefb"/><stop offset=".7" stop-color="#f3efe6"/><stop offset="1" stop-color="#ddd6c8"/></linearGradient>
    <radialGradient id="gw${u}"><stop offset="0" stop-color="${g.c}" stop-opacity=".55"/><stop offset="1" stop-color="${g.c}" stop-opacity="0"/></radialGradient>
    <pattern id="pp${u}" width="4.5" height="4.5" patternUnits="userSpaceOnUse"><circle cx="1.3" cy="1.3" r=".7" fill="#fff" opacity=".3"/><circle cx="3.6" cy="3.4" r=".55" fill="#b84955" opacity=".22"/></pattern>
    <clipPath id="tc${u}"><path class="tclip"/></clipPath>
    <mask id="mk${u}"><rect x="0" y="0" width="400" height="400" fill="#fff"/><path d="${JAW}" fill="#000" stroke="#000" stroke-width="4"/></mask>
  </defs>
  <path d="${HEAD}" fill="url(#sk${u})" mask="url(#mk${u})"/>
  <path d="${HEAD}" fill="none" stroke="#c99880" stroke-width="1.8" mask="url(#mk${u})"/>
  <path d="M120,230 L250,230 L252,330 L150,330 Z" fill="#e8bda4"/>
  <path d="${AIR}" fill="#e8f1f7"/>
  <path d="M60,192 L80,193 L94,172 C100,164 107,161 114,161 C126,158 134,150 152,148 C175,146 195,148 212,151 M58,150 L50,149 C58,136 66,112 80,94 C102,80 142,78 182,86 C222,94 252,108 268,124 C276,132 279,142 279,155 L280,340 M250,340 L250,298 C247,284 243,270 238,258" fill="none" stroke="#e7aaa4" stroke-width="2"/>
  <g fill="#ecc3b6" stroke="#d6a397" stroke-width=".9" opacity=".85">
    <path d="M118,90 C150,86 190,90 220,102 C218,108 210,110 200,106 C176,99 150,98 128,100 C120,99 116,95 118,90 Z"/>
    <path d="M104,108 C140,104 190,108 232,122 C232,129 224,131 214,127 C186,118 150,116 116,119 C106,118 102,113 104,108 Z"/>
    <path d="M96,128 C140,124 196,128 240,137 C238,142 230,143 222,141 C190,135 150,134 108,138 C98,137 94,133 96,128 Z"/></g>
  <path d="${PALATE}" fill="url(#bn${u})" stroke="#d3c19c"/>
  <path d="M249,295 C250,281 254,268 260,261 C263,270 263,283 259,296 Z" fill="#eab9a9" stroke="#c49081"/>
  <path d="${cr(VEL,true)}" fill="#e29a93" stroke="#b46b65" stroke-width="1.2"/>
  <!-- lower jaw -->
  <g class="jaw">
    <path d="${JAW}" fill="url(#sk${u})"/>
    <path d="${CHIN}" fill="none" stroke="#c99880" stroke-width="1.8"/>
    <path d="M98,224 C122,215 160,212 196,215 C220,222 231,236 237,252" fill="none" stroke="#e7aaa4" stroke-width="2"/>
    <path d="M90,234 C84,247 80,259 81,271 C83,283 94,289 107,289 C117,289 123,284 122,275 C119,262 111,250 104,241 C100,236 97,233 95,230 Z" fill="url(#bn${u})" stroke="#d3c19c"/>
  </g>
  <!-- tongue -->
  <path class="tg" fill="url(#tg${u})"/>
  <g clip-path="url(#tc${u})"><rect x="60" y="120" width="220" height="200" fill="url(#pp${u})"/></g>
  <path class="tedge" fill="none" stroke="#a8404c" stroke-width="1.4" stroke-linejoin="round"/>
  <path class="shine" fill="none" stroke="#fff" stroke-width="2.2" stroke-linecap="round" opacity=".55"/>
  <!-- lower teeth & lip (move with the jaw) -->
  <g class="jaw">
    <path d="M85,226 C86,216 85,207 86,199 C87,197.5 90,197.5 91.5,199 C94,207 96,216 98,226 Z" fill="url(#th${u})" stroke="#a59d90" stroke-width="1"/>
    <path d="M83,229 C86,223 94,222 99,226 L100,236 C95,233 88,233 83,236 Z" fill="#e7a29e" stroke="#cf8d88" stroke-width=".8"/>
    <g class="lo"><path d="M83,199 C84,208 83,216 80,224 C74,228 66,225 61,216 C57,210 57,203 61,200 C66,198 74,198 83,199 Z" fill="url(#sk${u})"/>
      <path d="M83,199 C74,198 66,198 61,200 C57,203 56,209 58,213 C63,212 70,206 78,203 C80,202 82,201 83,199 Z" fill="url(#lp${u})"/>
      <path d="M58,213 C56,209 57,203 61,200 C66,198 74,198 83,199" fill="none" stroke="#a95d5a"/></g>
  </g>
  <!-- upper teeth & lip -->
  <path d="M84.5,168 C83,178 81,188 80.5,198 C82,199.5 85,199.5 86.5,198 C88.5,189 92,179 96.5,169 Z" fill="url(#th${u})" stroke="#a59d90" stroke-width="1"/>
  <path d="M82,171 C86,165 93,164 98,168 L99,160 L83,160 Z" fill="#e7a29e" stroke="#cf8d88" stroke-width=".8"/>
  <g class="up"><path d="M69,157 C65,166 58,175 57,184 C56,190 58,194 63,195 C70,195.5 77,195 83,194 C84,184 84,172 84,163 C80,160 74,158 69,157 Z" fill="url(#sk${u})"/>
    <path d="M57,183 C56,190 58,194 63,195 C70,195.5 77,195 83,194 C78,192 70,190 64,186 C61,184 59,183 57,183 Z" fill="url(#lp${u})"/>
    <path d="M69,157 C65,166 58,175 57,184 C56,190 58,194 63,195 C70,195.5 77,195 83,194" fill="none" stroke="#a95d5a"/></g>
  <circle class="glow" cx="${g.spot[0]}" cy="${g.spot[1]}" r="15" fill="url(#gw${u})" opacity="0"/>
  <circle class="dot" cx="${g.spot[0]}" cy="${g.spot[1]}" r="3.6" fill="${g.c}" stroke="#fff" stroke-width="1.4" opacity="0"/>
  ${labels?`<g class="labs" opacity="0">${g.lab.map(([t,p,q,a])=>`<path d="M${p[0]},${p[1]} L${q[0]},${q[1]}" stroke="${g.c}" stroke-width="1.1"/>
    <text x="${q[0]}" y="${q[1]<p[1]?q[1]-4:q[1]+11}" text-anchor="${a}" font-size="11.5" font-weight="700" fill="${g.c}" paint-order="stroke" stroke="#fff" stroke-width="3.5" stroke-linejoin="round">${t}</text>`).join("")}</g>`:""}
  ${labels?`<text class="syl" x="34" y="300" font-size="20" font-weight="700" fill="${g.c}" opacity="0">${g.L.split(" ")[0]}a</text>`:""}
  </svg>`;}
function mix(A,B,t){return {t:lerpPts(A.t,B.t,t),u:lerpPts(A.u,B.u,t),jaw:lerp(A.jaw,B.jaw,t),lip:lerp(A.lip,B.lip,t)}}
/* one cycle: rest → close → hold → open into the vowel a → rest */
const CYC=4.4;
function stateAt(g,t){
  t%=CYC; const R=C.rest,K=C[g.id],A=C.a; let s,h=0,v=0;
  if(t<.6) s=R;
  else if(t<1.15) s=mix(R,K,ease((t-.6)/.55));
  else if(t<2.25){s=K;h=1}
  else if(t<2.6) s=mix(K,A,ease((t-2.25)/.35));
  else if(t<3.3){s=A;v=1}
  else if(t<3.85) s=mix(A,R,ease((t-3.3)/.55));
  else s=R;
  if(t>=1.0&&t<1.15) h=(t-1)/.15; if(t>=2.25&&t<2.4) h=1-(t-2.25)/.15;
  if(t>=2.45&&t<2.6) v=(t-2.45)/.15; if(t>=3.3&&t<3.5) v=1-(t-3.3)/.2;
  return {s,h,v};
}
function render(c,st,now){
  const {s,h,v}=st;
  const R=p=>rot(p,s.jaw,1);
  const top=s.t.map(R), bot=FLOOR.map(R), und=s.u.map(R);
  const d=cr([...top,...bot,...und],true);
  c.q(".tg").setAttribute("d",d); c.q(".tclip").setAttribute("d",d);
  c.q(".tedge").setAttribute("d",cr([...und.slice().reverse().slice(1).reverse(),...und.slice(-1),...top],false));
  c.q(".shine").setAttribute("d",cr(top.slice(1,9).map(p=>[p[0]+.6,p[1]+2.8]),false));
  c.qa(".jaw").forEach(e=>e.setAttribute("transform",`rotate(${(-s.jaw).toFixed(2)} ${PIV[0]} ${PIV[1]})`));
  c.q(".lo").setAttribute("transform",`translate(0,${(-4.2*s.lip).toFixed(2)})`);
  c.q(".up").setAttribute("transform",`translate(0,${(2.2*s.lip).toFixed(2)})`);
  const pulse=now?.78+.22*Math.sin(now/170):1;
  c.q(".glow").setAttribute("opacity",(h*pulse).toFixed(2));
  c.q(".dot").setAttribute("opacity",h.toFixed(2));
  const lb=c.q(".labs"); if(lb) lb.setAttribute("opacity",(.25+.75*h).toFixed(2));
  const sy=c.q(".syl"); if(sy) sy.setAttribute("opacity",v.toFixed(2));
}

const ROWS={"kaṇṭhaja":0,"tāluja":1,"muddhaja":2,"dantaja":3,"oṭṭhaja":4};
const live=new Set();   // pictures being animated
function mk(el,g){return {el,g,q:s=>el.querySelector(s),qa:s=>el.querySelectorAll(s)}}
const still=matchMedia("(prefers-reduced-motion: reduce)").matches;
let t0=performance.now(),raf=0;
function tick(now){
  raf=0; const t=(now-t0)/1000;
  live.forEach(c=>{ if(!c.el.isConnected){live.delete(c);return}
    if(c.vis!==false) render(c,still?{s:C[c.g.id],h:1,v:0}:stateAt(c.g,t+c.off),now) });
  if(live.size&&!still) raf=requestAnimationFrame(tick);
}
const go=()=>{ if(!raf) raf=requestAnimationFrame(tick) };
const io=new IntersectionObserver(es=>es.forEach(e=>{live.forEach(c=>{if(c.el===e.target)c.vis=e.isIntersecting})}));

/* ---------- the panel ---------- */
let panel=null, cur=null;
function place(){
  if(!panel||panel.hidden)return;
  const tbl=document.querySelector(".gram-body table.mth-tbl");
  const W=innerWidth, H=innerHeight;
  let left=tbl?tbl.getBoundingClientRect().right+28:W;
  if(W-left<340){ panel.classList.add("mth-sheet"); panel.style.left=""; }
  else { panel.classList.remove("mth-sheet"); panel.style.left=Math.round(left)+"px"; }
}
function openPanel(i){
  const g=G[i];
  if(!panel){
    panel=document.createElement("div"); panel.className="mth-panel"; panel.hidden=true;
    panel.setAttribute("role","dialog"); panel.setAttribute("aria-modal","false");
    document.body.appendChild(panel);
    addEventListener("resize",place); addEventListener("keydown",e=>{if(e.key==="Escape")closePanel()});
    addEventListener("hashchange",closePanel);
  }
  if(cur) live.delete(cur);
  const pali={guttural:"kaṇṭhaja",palatal:"tāluja",retroflex:"muddhaja",dental:"dantaja",labial:"oṭṭhaja"}[g.id];

  panel.innerHTML=`<div class="mth-head"><div><b class="mth-p">${pali}</b><span class="mth-e">${g.name.toLowerCase()}</span></div>
    <button type="button" class="mth-x" aria-label="Close">×</button></div>
    <div class="mth-big">${svgFor(g,"26 74 284 252",true)}</div>
    <div class="mth-lt">${g.L.split(" ").map(x=>`<span>${x}</span>`).join("")}</div>
    <div class="mth-nav">${G.map((x,k)=>`<button type="button" data-k="${k}" aria-label="${x.name}" style="--d:${x.c}"${k===i?' aria-current="true"':''}></button>`).join("")}</div>`;
  panel.hidden=false; place();
  requestAnimationFrame(()=>panel.classList.add("on"));
  panel.querySelector(".mth-x").onclick=closePanel;
  panel.querySelectorAll(".mth-nav button").forEach(b=>b.onclick=()=>openPanel(+b.dataset.k));
  document.querySelectorAll(".mth-btn").forEach(b=>b.classList.toggle("on",+b.dataset.k===i));
  cur=mk(panel.querySelector(".mth-big"),g); cur.off=0; live.add(cur); go();
}
function closePanel(){
  if(!panel||panel.hidden)return;
  panel.classList.remove("on"); if(cur){live.delete(cur);cur=null}
  document.querySelectorAll(".mth-btn.on").forEach(b=>b.classList.remove("on"));
  setTimeout(()=>{if(!panel.classList.contains("on"))panel.hidden=true},220);
}

/* ---------- thumbnails in the table ---------- */
function enhance(){
  document.querySelectorAll(".gram-body table:not(.mth-tbl)").forEach(tbl=>{
    const rows=[...tbl.rows]; let hit=0;
    rows.forEach(r=>{const k=ROWS[(r.cells[0]&&r.cells[0].querySelector("p")||{}).textContent?.trim()]; if(k!==undefined)hit++});
    if(hit<5)return;
    tbl.classList.add("mth-tbl");
    rows.forEach(r=>{
      const td=document.createElement("td"); td.className="mth-td";
      const k=ROWS[(r.cells[0].querySelector("p")||{}).textContent?.trim()];
      if(k!==undefined){
        const g=G[k];
        td.innerHTML=`<button type="button" class="mth-btn" data-k="${k}" aria-label="${g.name}: show how it is made">${svgFor(g,"36 112 222 156",false)}<span class="mth-zoom" aria-hidden="true"><svg viewBox="0 0 16 16"><path d="M9.5 2.5h4v4M13.5 2.5 9 7M6.5 13.5h-4v-4M2.5 13.5 7 9" fill="none" stroke="currentColor" stroke-width="1.7" stroke-linecap="round" stroke-linejoin="round"/></svg></span></button>`;
        // on a phone the table scrolls sideways, so a second picture sits under the group's name
        const name=r.cells[0]; const sm=document.createElement("div"); sm.className="mth-in";
        sm.innerHTML=td.innerHTML.replace(/<svg viewBox="36[\s\S]*?<\/svg><span/, svgFor(g,"36 112 222 156",false)+"<span"); name.appendChild(sm);
        [td.firstChild,sm.firstChild].forEach(b=>{
          b.onclick=()=>{ if(b.classList.contains("on")) closePanel(); else openPanel(k); };
          render(mk(b,g),{s:C[g.id],h:1,v:0},0);   // still picture at the closure; only the large one moves
        });
      }
      r.appendChild(td);
    });
  });
}
const main=document.getElementById("main");
if(main) new MutationObserver(()=>{ if(main.querySelector(".gram-body table:not(.mth-tbl)")) enhance(); if(panel&&!panel.hidden&&!main.querySelector(".mth-tbl")) closePanel(); }).observe(main,{childList:true,subtree:true});
enhance();
})();
