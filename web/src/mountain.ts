import { camps } from './i18n.ts';
import { campAtStep, distanceAtStep, routeSteps } from './route.ts';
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
let step = 0, flagStyle: number | undefined;
let altitude = (metres: number) => String(metres);
export function renderMountain(nextStep: number, style: number | undefined, formatAltitude: typeof altitude, description: string, nextSummitName: string) {
  step = nextStep;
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
if(!W||!H||!height)return;const key = `${W}/${H}/${left}/${top}/${width}/${height}/${portrait.matches}/${step}/${flagStyle}/${altitude(1350)}/${summitName}`;if(key===lastDraw)return;lastDraw=key;svg.setAttribute('viewBox',`0 0 ${W} ${H}`);const g=required('scenery'),r=required('route');g.replaceChildren();r.replaceChildren();const mobile=portrait.matches;const shape=(coords: number[][],fill: string)=>add(g,'path',{d:coords.map((p,i)=>(i?'L':'M')+(p[0]*W).toFixed(1)+' '+(p[1]*H).toFixed(1)).join(' ')+` L${W} ${H} L0 ${H} Z`,fill});add(g,'rect',{width:W,height:H,fill:'url(#sky)'});add(g,'circle',{cx:W*.78,cy:H*.24,r:Math.min(W*.27,170),fill:'url(#sun)'});add(g,'circle',{cx:W*.78,cy:H*.24,r:23,fill:'#f6cf9c',opacity:.75});
shape([[0,.47],[.12,.35],[.23,.44],[.35,.27],[.45,.34],[.53,.19],[.62,.32],[.73,.15],[.81,.24],[.88,.12],[1,.35]],'#647677');
shape([[0,.55],[.10,.46],[.19,.50],[.30,.37],[.42,.47],[.57,.27],[.65,.36],[.75,.24],[.84,.33],[.92,.18],[1,.40]],'#496760');
shape([[0,.75],[.12,.62],[.26,.68],[.36,.49],[.48,.57],[.60,.38],[.70,.45],[.82,.30],[.90,.35],[1,.24]],'url(#ridge)');
// Long cloud bands follow the contours of the ridges.
for(let i=0;i<3;i++){let y=H*(.39+i*.13);add(g,'path',{d:`M${-W*.1} ${y} Q${W*.19} ${y-24} ${W*.38} ${y+1} T${W*.78} ${y-3} T${W*1.1} ${y-10}`,fill:'none',stroke:'#d9dfce','stroke-width':11+i*5,opacity:.09,'stroke-linecap':'round'});}
shape([[0,.87],[.10,.76],[.22,.80],[.36,.68],[.49,.79],[.61,.62],[.76,.67],[.90,.53],[1,.60]],'url(#front)');
// Small cloud-forest silhouettes, deterministic and purely decorative.
for(let i=0;i<Math.floor(W/22);i++){const x=i*24+5,y=H-4-(i*19%29),s=8+(i*7%12);add(g,'path',{d:`M${x} ${y}v${-s*1.5}m${-s*.45} ${s*.6} ${s*.45} ${-s*.8} ${s*.45} ${s*.8}m${-s*.65} ${s*.55} ${s*.65} ${-s} ${s*.65} ${s}`,fill:'none',stroke:i%2?'#102c29':'#3a5b49','stroke-width':1.6,'stroke-linecap':'round','stroke-linejoin':'round',opacity:.75});}
// Make the route endpoint and the silhouette share one summit coordinate.
const pts = camps.map((_, i) => mobile
  ? [left + width * .28 + [0,-18,14,-12,18,-7,5][i], top + height - 18 - i * (height - 66) / 6]
  : [left + 76 + (width - 152) * i / 6, top + height - 46 - i * (height - 94) / 6]);
const summit = pts.at(-1)!;
const [peakX, peakY] = summit.map(value => Math.round(value * 10) / 10);
summit.splice(0, 2, peakX, peakY);
shape(mobile
  ? [[0,.83],[.09,.72],[.17,.50],[.23,Math.min(.68, peakY/H+.17)],[peakX/W,peakY/H],[.40,Math.min(.72, peakY/H+.08)],[.47,.63],[.59,.73],[.74,.77],[1,.79]]
  : [[.54,.86],[.68,.68],[.75,.57],[peakX/W,peakY/H],[.96,Math.min(.82, peakY/H+.24)],[1,.72]], 'url(#ridge)');
const d = pts.map((p, i) => i ? `Q${(pts[i-1][0]+p[0])/2+((i%2)?8:-8)} ${pts[i-1][1]} ${p[0]} ${p[1]}` : `M${p[0]} ${p[1]}`).join(' ');
const path = add(r, 'path', {d, 'data-trail-path': '', fill: 'none', stroke: '#102b2a', 'stroke-width': 9, 'stroke-linecap': 'round'});
add(r, 'path', {d, class: 'route-line', fill: 'none', 'stroke-width': 2, 'stroke-linecap': 'round'});
const distance = distanceAtStep(path, step);
if (step > 0) add(r, 'path', {d, fill: 'none', stroke: '#b0e4be', 'stroke-width': 4, 'stroke-dasharray': `${distance} ${path.getTotalLength()}`, 'stroke-linecap': 'round'});
for (const dot of routeSteps(step)) {
  const { x, y } = path.getPointAtLength(distanceAtStep(path, dot.step));
  const group = dot.current ? add(r, 'g', { 'data-marker': '', 'data-camp': campAtStep(step), 'data-step': step }) : r;
  add(group, 'circle', { cx: x, cy: y, r: dot.current ? 5 : dot.step % 2 ? 3 : 4,
    class: 'route-step', 'data-route-step': dot.step, 'data-current': String(dot.current), 'data-passed': String(dot.step < step) });
}
const camp = campAtStep(step);
pts.forEach(([x,y],i)=>{
const current = i === camp;
if(i===6){
  const flag = flagIcon(flagStyle ?? 0);
  flag.setAttribute('data-summit-flag', '');
  for (const [key, value] of Object.entries({ x: x - 3, y: y - 21, width: 26, height: 23 })) flag.setAttribute(key, String(value));
  r.append(flag);
}
const short = ['San Gerardo', 'Llano Bonito', 'Sin Fe', 'Arrepentidos', 'Crestones', 'Conejos', summitName];
const below = i === 0 || i === 6 || i % 2 === 1;
const label = add(r, 'g', { class: 'camp-label' });
const name = add(label, 'text', {x: mobile ? left + width * .48 : x, y: y + (mobile ? 5 : below ? 30 : -21),
  'text-anchor': mobile ? 'start' : 'middle', 'font-size': 14, 'font-weight': current ? 800 : 650,
  fill: current ? '#ffdcaa' : '#f3f7ef'}, short[i]);
const box = name.getBBox();
label.prepend(node('rect', { x: box.x - 5, y: box.y - 2, width: box.width + 10, height: box.height + 4, rx: 4 }));
});
if (step > 0) return; // The highlighted route dot doubles as the moving marker.
const { x, y } = path.getPointAtLength(distance);
const marker = add(r, 'g', { 'data-marker': '', 'data-camp': camp, 'data-step': step });
add(marker, 'circle', {cx:x,cy:y,r:10,fill:'#172f2c',stroke:'#ffcf91','stroke-width':2});
add(marker, 'circle', {cx:x,cy:y-2,r:2.4,fill:'#ffcf91'});
add(marker, 'path', {d:`M${x} ${y+5}l-4-5h8Z`,fill:'#ffcf91'});
}
