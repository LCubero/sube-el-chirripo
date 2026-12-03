import { camps } from './i18n.ts';
import { flagIcon } from './flags.ts';

const NS = 'http://www.w3.org/2000/svg';
function node<K extends keyof SVGElementTagNameMap>(tag: K, attrs: Record<string, string | number>, text?: string) {
  const element = document.createElementNS(NS, tag);
  for (const [key, value] of Object.entries(attrs)) element.setAttribute(key, String(value));
  if (text !== undefined) element.textContent = text;
  return element;
}
function add<K extends keyof SVGElementTagNameMap>(parent: Element, tag: K, attrs: Record<string, string | number>, text?: string) {
  const element = node(tag, attrs, text);
  parent.append(element);
  return element;
}
const required = (id: string) => document.getElementById(id)!;
const svgElement = document.querySelector<SVGSVGElement>('#landscape')!;
const portrait = matchMedia('(width < 1024px)');
const scene = required('scene'), banner = required('banner');
const game = document.querySelector('.game')!, stats = document.querySelector('.stats')!;
const legend = document.querySelector('.legend')!, trailArea = document.querySelector('.trail-area')!;
let lastDraw = '';
let camp = 0, flagStyle: number | undefined;
let altitude = (metres: number) => String(metres);
export function renderMountain(nextCamp: number, style: number | undefined, formatAltitude: typeof altitude, description: string) {
  camp = nextCamp;
  flagStyle = style;
  altitude = formatAltitude;
  required('map-desc').textContent = description;
  draw();
}
function arrange() {
  if (portrait.matches) { scene.after(banner); game.after(stats); stats.after(legend); }
  else { scene.append(banner); game.before(stats); (trailArea.querySelector('.trails') ?? trailArea).after(legend); }
  draw();
}
portrait.addEventListener('change', arrange);
new ResizeObserver(draw).observe(scene);
arrange();

function draw(){const svg = svgElement; const W=Math.round(svg.clientWidth),H=Math.round(svg.clientHeight);if(!W||!H)return;const key = `${W}/${H}/${portrait.matches}/${camp}/${flagStyle}/${altitude(1350)}`;if(key===lastDraw)return;lastDraw=key;svg.setAttribute('viewBox',`0 0 ${W} ${H}`);const g=required('scenery'),r=required('route');g.replaceChildren();r.replaceChildren();const mobile=portrait.matches;const shape=(coords: number[][],fill: string)=>add(g,'path',{d:coords.map((p,i)=>(i?'L':'M')+(p[0]*W).toFixed(1)+' '+(p[1]*H).toFixed(1)).join(' ')+` L${W} ${H} L0 ${H} Z`,fill});add(g,'rect',{width:W,height:H,fill:'url(#sky)'});add(g,'circle',{cx:W*.78,cy:H*.24,r:Math.min(W*.27,170),fill:'url(#sun)'});add(g,'circle',{cx:W*.78,cy:H*.24,r:23,fill:'#f6cf9c',opacity:.75});
shape([[0,.47],[.12,.35],[.23,.44],[.35,.27],[.45,.34],[.53,.19],[.62,.32],[.73,.15],[.81,.24],[.88,.12],[1,.35]],'#647677');
shape([[0,.55],[.10,.46],[.19,.50],[.30,.37],[.42,.47],[.57,.27],[.65,.36],[.75,.24],[.84,.33],[.92,.18],[1,.40]],'#496760');
shape([[0,.75],[.12,.62],[.26,.68],[.36,.49],[.48,.57],[.60,.38],[.70,.45],[.82,.30],[.90,.35],[1,.24]],'url(#ridge)');
// Long cloud bands follow the contours of the ridges.
for(let i=0;i<3;i++){let y=H*(.39+i*.13);add(g,'path',{d:`M${-W*.1} ${y} Q${W*.19} ${y-24} ${W*.38} ${y+1} T${W*.78} ${y-3} T${W*1.1} ${y-10}`,fill:'none',stroke:'#d9dfce','stroke-width':11+i*5,opacity:.09,'stroke-linecap':'round'});}
shape([[0,.87],[.10,.76],[.22,.80],[.36,.68],[.49,.79],[.61,.62],[.76,.67],[.90,.53],[1,.60]],'url(#front)');
// Small cloud-forest silhouettes, deterministic and purely decorative.
for(let i=0;i<Math.floor(W/22);i++){const x=i*24+5,y=H-4-(i*19%29),s=8+(i*7%12);add(g,'path',{d:`M${x} ${y}v${-s*1.5}m${-s*.45} ${s*.6} ${s*.45} ${-s*.8} ${s*.45} ${s*.8}m${-s*.65} ${s*.55} ${s*.65} ${-s} ${s*.65} ${s}`,fill:'none',stroke:i%2?'#102c29':'#3a5b49','stroke-width':1.6,'stroke-linecap':'round','stroke-linejoin':'round',opacity:.75});}
// The portrait keeps the sunrise layers and adds a near peak behind the climbing route.
if(mobile)shape([[0,.83],[.09,.72],[.17,.50],[.25,.33],[.33,.15],[.40,.22],[.47,.44],[.59,.57],[.74,.67],[1,.69]],'url(#ridge)');
let pts: number[][];if(mobile){const center=W*.31;pts=camps.map((_,i)=>[Math.round(center+[12,-24,20,-18,26,-10,4][i]),H-52-i*72]);}else{const pad=76;pts=camps.map((_,i)=>[pad+(W-pad*2)*i/6,H-78-i*(H-226)/6+(i%2?9:-2)]);}
const d=pts.map((p,i)=>i?`Q${(pts[i-1][0]+p[0])/2+((i%2)?8:-8)} ${pts[i-1][1]} ${p[0]} ${p[1]}`:`M${p[0]} ${p[1]}`).join(' ');add(r,'path',{d,'data-trail-path':'',fill:'none',stroke:'#102b2a','stroke-width':9,'stroke-linecap':'round'});add(r,'path',{d,fill:'none',stroke:'#e9c79a','stroke-width':3,'stroke-dasharray':'4 7','stroke-linecap':'round'});if(camp>0){const done=pts.slice(0,camp+1).map((p,i)=>i?`Q${(pts[i-1][0]+p[0])/2+((i%2)?8:-8)} ${pts[i-1][1]} ${p[0]} ${p[1]}`:`M${p[0]} ${p[1]}`).join(' ');add(r,'path',{d:done,fill:'none',stroke:'#b0e4be','stroke-width':4,'stroke-linecap':'round'});}
pts.forEach(([x,y],i)=>{const current=i===camp,passed=i<camp;const color=current?'#ffcf91':passed?'#a9e2bd':'#c5d9cf';const dot=add(r,'g',current?{'data-marker':''}:{});if(current){add(dot,'circle',{cx:x,cy:y,r:15,fill:'#172f2c',stroke:'#ffcf91','stroke-width':2});add(dot,'circle',{cx:x,cy:y-2,r:3.3,fill:'#ffcf91'});add(dot,'path',{d:`M${x} ${y+7}l-5-6h10Z`,fill:'#ffcf91'});}else{add(dot,'circle',{cx:x,cy:y,r:7,fill:passed?'#a9e2bd':'#193b36',stroke:color,'stroke-width':2});if(passed)add(dot,'path',{d:`M${x-3} ${y}l2 2 4-4`,stroke:'#234c3b','stroke-width':1.5,fill:'none','stroke-linecap':'round'});}
if(i===6){
  if (flagStyle === undefined) {
    add(r,'path',{'data-summit-flag':'',d:`M${x} ${y-17}v-24l20 5-20 6`,fill:'#d9e5d8',stroke:'#203c38','stroke-width':1.5,'stroke-linejoin':'round'});
  } else {
    const flag = flagIcon(flagStyle);
    flag.setAttribute('data-summit-flag', '');
    for (const [key, value] of Object.entries({ x: x - 3, y: y - 40, width: 26, height: 23 })) flag.setAttribute(key, String(value));
    r.append(flag);
  }
}
const lines=camps[i].lines;
// Put the summit text below the trail, opposite the flag. Leave room for the
// incoming curve and the larger current-camp marker on the lower labels.
const below = i === 6 || i % 2 === 1;
const tx = mobile ? Math.round(W*.31)+54 : x;
const ty = mobile ? y-lines.length*10 : y+(below ? 52 : -(lines.length*16+34));
const anchor = mobile ? 'start' : 'middle';
const label=add(r,'g',mobile?{'class':'camp-label'}:{});
const t=add(label,'text',{x:tx,y:ty,'text-anchor':anchor,'font-size':14,'font-weight':current?750:650,fill:current?'#ffdcaa':'#f3f7ef','paint-order':'stroke','stroke':'#183530','stroke-width':3,'stroke-linejoin':'round'});lines.forEach((l,k)=>add(t,'tspan',{x:tx,dy:k?(mobile?20:16):0},l));add(t,'tspan',{x:tx,dy:mobile?20:16,'font-size':14,'font-weight':550,fill:current?'#ffdcaa':'#d1e4d8'},altitude(camps[i].altitude));
if(mobile){const box=t.getBBox();const plate=node('rect',{x:box.x-8,y:box.y-4,width:box.width+16,height:box.height+8,rx:8,fill:'#172b31',stroke:current?'#ffcf91':'#65867a'});label.prepend(plate);}
});
}
