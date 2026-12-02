import { camps } from './config.ts';

const points = [[28, 414], [61, 349], [105, 288], [128, 224], [177, 166], [216, 106], [270, 43]];

export function mountain(camp: number | null) {
  const marker = camp === null ? '' :
    '<circle class="marker" cx="' + points[camp][0] + '" cy="' + points[camp][1] + '" r="10"/>';
  // Only static camp labels and numeric positions are interpolated into the SVG.
  const labels = camps.map(({ name, altitude }, index) => {
    const [x, y] = points[index];
    const left = index >= 4;
    const labelX = left ? x - 15 : x + 15;
    const summit = index === camps.length - 1 ? ' class="summit"' : '';
    return       '<g' + summit + '><circle cx="' + x + '" cy="' + y + '" r="5"/>' +
      '<text x="' + labelX + '" y="' + (y - 4) + '" text-anchor="' + (left ? 'end' : 'start') + '">' +
      name + '<tspan x="' + labelX + '" dy="17">' + altitude + ' m</tspan></text></g>';
  }).join('');
  return '<svg viewBox="0 0 360 447" role="img" aria-labelledby="mountain-title">' +
    '<title id="mountain-title">Perfil del Chirripó: ' + camps.map(({ name, altitude }) => name + ', ' + altitude + ' metros').join('; ') + '</title>' +
    '<path class="ridge" d="M0 440 L' + points.join(' L') + ' L289 72 L308 153 L360 231 V447 H0 Z"/>' +
    '<path class="route" d="M' + points.join(' L') + '"/>' + marker + labels + '</svg>';
}
