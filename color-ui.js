import { spectrumColor, colorDescription } from './colorimetry.js?v=color-1';
const cache=new WeakMap();
export function frameColor(frame) {
  if(!cache.has(frame))cache.set(frame,spectrumColor(frame));
  return cache.get(frame);
}
function paint(swatch,color) {
  const available=color && color.status!=='unavailable';
  // The placeholder gradient is a background image, painted above the color.
  // Remove it for a valid result (including black); restore it when unavailable.
  swatch.style.backgroundImage=available?'none':'';
  swatch.style.backgroundColor=available?`rgba(${color.rgba.join(',')})`:'';
  swatch.classList.toggle('unavailable',!available);
  swatch.setAttribute('aria-label',colorDescription(color));
}
export function renderLiveColor(frame) {
  const $=id=>document.getElementById(id);
  const c=frame?frameColor(frame):null;
  paint($('liveColorSwatch'),c);
  const available=c && c.status!=='unavailable';
  $('colorRGBA').textContent=available?c.rgba.join(', '):'—';
  $('colorLab').textContent=available?c.lab.map(v=>v.toFixed(2)).join(', '):'—';
  $('colorHSL').textContent=available?`${c.hsl[0].toFixed(1)}°, ${c.hsl[1].toFixed(1)}%, ${c.hsl[2].toFixed(1)}%`:'—';
  const selected=$('colorFormat')?.value||'rgba';
  const value=$('colorValue');
  if(value)value.textContent=$(selected==='lab'?'colorLab':selected==='hsl'?'colorHSL':'colorRGBA').textContent;
  $('colorStatus').textContent=!c?'Estimated light color · capture a spectrum'
    :!available?c.reason:c.status==='no-visible-signal'?'No positive visible signal · black preview'
    :'Estimated · relative brightness'+(c.partial?' · partial visible coverage':'')+(c.outOfGamut?' · screen gamut clipped':'');
}
export function createColorPreview(frame) {
  const c=frameColor(frame);
  // Native details works with mouse, touch and keyboard, without row action locks.
  const details=document.createElement('details');details.className='capture-color';
  const summary=document.createElement('summary');summary.title=colorDescription(c);
  summary.setAttribute('aria-label','Show estimated spectrum color: '+colorDescription(c));
  const swatch=document.createElement('span');swatch.className='color-swatch';paint(swatch,c);
  summary.append(swatch);
  const info=document.createElement('div');info.className='saved-color-values';info.textContent=colorDescription(c)+
    (c.partial?' · partial visible coverage':'')+(c.outOfGamut?' · screen gamut clipped':'');
  details.append(summary,info);return details;
}
