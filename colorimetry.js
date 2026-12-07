import { CIE_START, CIE_END, CIE_XYZ } from './data/cie1931.js';
import { signalCounts, usesOpticalDark } from './spectroscopy.js?v=disconnect-1';

export const COLOR_METHOD = 'cie1931-2deg-relative-v1';
const clamp = (v, lo=0, hi=1) => Math.max(lo, Math.min(hi,v));
// sRGB, D65: W3C CSS Color 4 sample conversion matrix, XYZ Y=1.
export function xyzToLinearRGB([x,y,z]) {
  return [3.2409699419*x-1.5373831776*y-0.4986107603*z,
    -0.9692436363*x+1.8759675015*y+0.0415550574*z,
    0.0556300797*x-0.2039769589*y+1.0569715142*z];
}
export function xyzToLab([x,y,z]) {
  // CIELAB relative to D65 2° white (x=.3127, y=.3290).
  const f = t => t > 216/24389 ? Math.cbrt(t) : (24389/27*t+16)/116;
  const fx=f(x/(.3127/.3290)), fy=f(y), fz=f(z/(.3583/.3290));
  return [116*fy-16,500*(fx-fy),200*(fy-fz)];
}
export function rgbToHSL(rgb) {
  const [r,g,b]=rgb, max=Math.max(...rgb),min=Math.min(...rgb),d=max-min,l=(max+min)/2;
  if(d===0)return [0,0,l*100];
  const h=max===r ? ((g-b)/d+6)%6 : max===g ? (b-r)/d+2 : (r-g)/d+4;
  return [h*60,100*d/(1-Math.abs(2*l-1)),l*100];
}
const gamma = v => v <= .0031308 ? 12.92*v : 1.055*Math.pow(v,1/2.4)-.055;

/** Estimate an emissive spectrum's relative color, never a peak-wavelength lookup.
 * Counts are treated as a relative spectral density, not calibrated radiance.
 * Integrate on the official 1 nm CIE grid with interpolation on the actual
 * wavelength axis. Include detector sample knots so narrow peaks are retained.
 * Negative optical-dark-subtracted noise is clipped to zero before integration.
 * No illuminant is multiplied in: this is the detected light, not reflectance.
 */
export function spectrumColor(frame) {
  const base={version:1,method:COLOR_METHOD,observer:'CIE 1931 2 degree',whitePoint:'D65',
    normalization:'max-linear-srgb',input:usesOpticalDark(frame)?'optical-dark-subtracted-counts':'detector-counts'};
  const unavailable=reason=>({...base,status:'unavailable',reason});
  const w=frame.wavelengths;
  if(!w || w.length<2 || w.length!==frame.intensities?.length)return unavailable('Wavelength calibration required');
  const n=w.length, direction=w[n-1]>w[0]?1:-1;
  for(let i=0;i<n;i++) {
    if(!Number.isFinite(w[i]) || i && (w[i]-w[i-1])*direction<=0)return unavailable('Wavelength axis must be strictly monotonic');
  }
  const wave=i=>w[direction===1?i:n-1-i];
  const lo=Math.max(CIE_START,wave(0)),hi=Math.min(CIE_END,wave(n-1));
  if(lo>=hi)return unavailable('No visible wavelength coverage');
  let counts;
  try {counts=signalCounts(frame);}catch{return unavailable('Invalid detector dark metadata');}
  if(!Array.from(counts).every(Number.isFinite))return unavailable('Invalid intensity data');
  const value=i=>Math.max(0,counts[direction===1?i:n-1-i]);
  // Union of CIE knots and detector samples, limited to visible overlap.
  const knots=[lo,hi];
  for(let nm=Math.ceil(lo);nm<hi;nm++)knots.push(nm);
  for(let i=0;i<n;i++)if(wave(i)>lo && wave(i)<hi)knots.push(wave(i));
  knots.sort((a,b)=>a-b);
  let pixel=0;
  const evaluate=nm=>{
    while(pixel<n-2 && wave(pixel+1)<nm)pixel++;
    const t=(nm-wave(pixel))/(wave(pixel+1)-wave(pixel));
    const power=value(pixel)*(1-t)+value(pixel+1)*t;
    const k=Math.min(CIE_END-CIE_START-1,Math.floor(nm-CIE_START));
    const u=nm-CIE_START-k;
    const cmf=[0,1,2].map(c=>CIE_XYZ[3*k+c]*(1-u)+CIE_XYZ[3*(k+1)+c]*u);
    return {power,cmf};
  };
  let previous=knots[0], a=evaluate(previous);
  const xyz=[0,0,0];
  for(const nm of knots.slice(1)) {
    if(nm===previous)continue;
    const b=evaluate(nm),width=nm-previous;
    // Exact integral of the product of two piecewise-linear functions.
    for(let c=0;c<3;c++)xyz[c]+=width/6*(2*a.power*a.cmf[c]+a.power*b.cmf[c]+b.power*a.cmf[c]+2*b.power*b.cmf[c]);
    previous=nm;a=b;
  }
  const rawRGB=xyzToLinearRGB(xyz),scale=Math.max(...rawRGB);
  const black=!(scale>0);
  const normalized=black?[0,0,0]:xyz.map(v=>v/scale);
  const linear=black?[0,0,0]:rawRGB.map(v=>v/scale);
  const rgb=linear.map(v=>gamma(clamp(v)));
  return {...base,status:black?'no-visible-signal':'ok',rangeNm:[lo,hi],
    partial:lo>CIE_START || hi<CIE_END,
    outOfGamut:linear.some(v=>v < -1e-6 || v > 1+1e-6),
    xyz:normalized,rgba:[...rgb.map(v=>Math.round(v*255)),1],
    lab:xyzToLab(normalized),hsl:rgbToHSL(rgb)};
}

/** A toggle applies to new saves/exports, never mutating an archived frame. */
export function withFrameColor(frame, includeColors) {
  const {color:ignored,...copy}=frame;
  return includeColors ? {...copy,color:spectrumColor(copy)} : copy;
}
export function colorDescription(color) {
  if(!color || color.status==='unavailable')return color?.reason || 'Color unavailable';
  const r=color.rgba,lab=color.lab.map(v=>v.toFixed(2)),hsl=color.hsl.map(v=>v.toFixed(1));
  return `RGBA (${r.join(', ')}) · CIELAB D65 (${lab.join(', ')}) · HSL (${hsl[0]}°, ${hsl[1]}%, ${hsl[2]}%)`;
}
