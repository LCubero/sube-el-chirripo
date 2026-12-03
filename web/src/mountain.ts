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
const scene = required('scene');
let lastDraw = '';
let summitName = 'Cumbre';
let camp = 0, flagStyle: number | undefined;
let altitude = (metres: number) => String(metres);
export function renderMountain(nextCamp: number, style: number | undefined, formatAltitude: typeof altitude, description: string, nextSummitName: string) {
  camp = nextCamp;
  summitName = nextSummitName;
  flagStyle = style;
  altitude = formatAltitude;
  required('map-desc').textContent = description;
  draw();
}
portrait.addEventListener('change', draw);
const observer = new ResizeObserver(draw);
observer.observe(scene);
observer.observe(svgElement);

function draw(){const svg = svgElement; const area=scene.getBoundingClientRect(), stage=svg.getBoundingClientRect();
// Match the portrait viewport exactly so SVG font sizes and gaps stay in CSS pixels.
const W=portrait.matches ? stage.width : Math.round(svg.clientWidth), H=portrait.matches ? stage.height : Math.round(svg.clientHeight);
const left=area.left-stage.left, top=area.top-stage.top, width=area.width, height=area.height;
if(!W||!H||!height)return;const key = `${W}/${H}/${left}/${top}/${width}/${height}/${portrait.matches}/${camp}/${flagStyle}/${altitude(1350)}/${summitName}`;if(key===lastDraw)return;lastDraw=key;svg.setAttribute('viewBox',`0 0 ${W} ${H}`);const g=required('scenery'),r=required('route');g.replaceChildren();r.replaceChildren();const mobile=portrait.matches;const shape=(coords: number[][],fill: string)=>add(g,'path',{d:coords.map((p,i)=>(i?'L':'M')+(p[0]*W).toFixed(1)+' '+(p[1]*H).toFixed(1)).join(' ')+` L${W} ${H} L0 ${H} Z`,fill});add(g,'rect',{width:W,height:H,fill:'url(#sky)'});add(g,'circle',{cx:W*.78,cy:H*.24,r:Math.min(W*.27,170),fill:'url(#sun)'});add(g,'circle',{cx:W*.78,cy:H*.24,r:23,fill:'#f6cf9c',opacity:.75});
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
const pts = camps.map((_, i) => mobile
  ? [left + width * .28 + [0,-18,14,-12,18,-7,5][i], top + height - 18 - i * (height - 66) / 6]
  : [left + 76 + (width - 152) * i / 6, top + height - 46 - i * (height - 94) / 6]);
const d=pts.map((p,i)=>i?`Q${(pts[i-1][0]+p[0])/2+((i%2)?8:-8)} ${pts[i-1][1]} ${p[0]} ${p[1]}`:`M${p[0]} ${p[1]}`).join(' ');add(r,'path',{d,'data-trail-path':'',fill:'none',stroke:'#102b2a','stroke-width':9,'stroke-linecap':'round'});add(r,'path',{d,fill:'none',stroke:'#e9c79a','stroke-width':3,'stroke-dasharray':'4 7','stroke-linecap':'round'});if(camp>0){const done=pts.slice(0,camp+1).map((p,i)=>i?`Q${(pts[i-1][0]+p[0])/2+((i%2)?8:-8)} ${pts[i-1][1]} ${p[0]} ${p[1]}`:`M${p[0]} ${p[1]}`).join(' ');add(r,'path',{d:done,fill:'none',stroke:'#b0e4be','stroke-width':4,'stroke-linecap':'round'});}
pts.forEach(([x,y],i)=>{const current=i===camp,passed=i<camp;const color=current?'#ffcf91':passed?'#a9e2bd':'#c5d9cf';const dot=add(r,'g',current?{'data-marker':'','data-camp':i}:{});if(current){add(dot,'circle',{cx:x,cy:y,r:15,fill:'#172f2c',stroke:'#ffcf91','stroke-width':2});add(dot,'circle',{cx:x,cy:y-2,r:3.3,fill:'#ffcf91'});add(dot,'path',{d:`M${x} ${y+7}l-5-6h10Z`,fill:'#ffcf91'});}else{add(dot,'circle',{cx:x,cy:y,r:7,fill:passed?'#a9e2bd':'#193b36',stroke:color,'stroke-width':2});if(passed)add(dot,'path',{d:`M${x-3} ${y}l2 2 4-4`,stroke:'#234c3b','stroke-width':1.5,fill:'none','stroke-linecap':'round'});}
if(i===6){
  if (flagStyle === undefined) {
    add(r,'path',{'data-summit-flag':'',d:`M${x} ${y-17}v-24l20 5-20 6`,fill:'#d9e5d8',stroke:'#203c38','stroke-width':1.5,'stroke-linejoin':'round'});
  } else {
    const flag = flagIcon(flagStyle);
    flag.setAttribute('data-summit-flag', '');
    for (const [key, value] of Object.entries({ x: x + (mobile ? -3 : 34), y: y - 40, width: 26, height: 23 })) flag.setAttribute(key, String(value));
    r.append(flag);
  }
}
const short = ['San Gerardo', 'Llano Bonito', 'Sin Fe', 'Arrepentidos', 'Crestones', 'Conejos', summitName];
const below = i === 0 || i % 2 === 1;
const label = add(r, 'g', { class: 'camp-label' });
const name = add(label, 'text', {x: mobile ? left + width * .48 : x, y: y + (mobile ? 5 : below ? 30 : -21),
  'text-anchor': mobile ? 'start' : 'middle', 'font-size': 14, 'font-weight': current ? 800 : 650,
  fill: current ? '#ffdcaa' : '#f3f7ef'}, short[i]);
const box = name.getBBox();
label.prepend(node('rect', { x: box.x - 5, y: box.y - 2, width: box.width + 10, height: box.height + 4, rx: 4 }));
});
}
