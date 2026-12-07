import test from 'node:test';
import assert from 'node:assert/strict';
import { spectrumColor, xyzToLab, xyzToLinearRGB, rgbToHSL, withFrameColor } from '../colorimetry.js';
import { normalizeFrame, encodeBackup, decodeBackup, datasetCSV } from '../datasets.js';
import { CIE_XYZ } from '../data/cie1931.js';
const spectrum=(fn,w=Array.from({length:471},(_,i)=>360+i))=>({
  captureId:'color-test',label:'Lamp',timestamp:'2026-12-07T12:00:00.000Z',
  source:'simulated',serial:'DEMO',profile:'demo',mode:'raw',integration:100000,
  wavelengths:Float64Array.from(w),intensities:Uint16Array.from(w,nm=>fn(nm))});
const near=(a,b,tolerance=1e-7)=>assert.ok(Math.abs(a-b)<tolerance,`${a} != ${b}`);
const dataset={name:'Colors',notes:'',createdAt:'2026-12-07T12:00:00.000Z'};

test('official 1 nm CIE table retains its published column sums',()=>{
  assert.equal(CIE_XYZ.length,471*3);
  for(const [c,sum] of [106.865469489595,106.8569171011719,106.892251278636].entries()) {
    let actual=0;for(let i=c;i<CIE_XYZ.length;i+=3)actual+=CIE_XYZ[i];near(actual,sum,1e-9);
  }
});
test('D65 white maps to neutral Lab and equal linear sRGB; HSL primaries and gray match',()=>{
  const xyz=[.3127/.329,1,.3583/.329];
  xyzToLab(xyz).forEach((v,i)=>near(v,[100,0,0][i]));
  xyzToLinearRGB(xyz).forEach(v=>near(v,1));
  assert.deepEqual(rgbToHSL([1,0,0]),[0,100,50]);
  assert.deepEqual(rgbToHSL([0,1,0]),[120,100,50]);
  assert.deepEqual(rgbToHSL([0,0,1]),[240,100,50]);
  assert.deepEqual(rgbToHSL([.5,.5,.5]),[0,0,50]);
});
test('green line uses full visible spectrum, ignores a large ultraviolet peak, and flags gamut clipping',()=>{
  const w=Array.from({length:701},(_,i)=>180+i);
  const frame=spectrum(nm=>nm===180?65535:nm===530?10000:0,w);
  const color=spectrumColor(frame);
  assert.equal(color.status,'ok');assert.equal(color.rgba[1],255);
  assert.ok(color.rgba[0]<30 && color.rgba[2]<30);assert.equal(color.rgba[3],1);
  assert.equal(color.outOfGamut,true);assert.equal(color.partial,false);
  assert.ok(color.hsl[0]>110 && color.hsl[0]<130);
  const withoutUV=spectrumColor(spectrum(nm=>nm===530?10000:0,w));
  assert.deepEqual(color,withoutUV);
});
test('brightness normalization preserves color under exposure changes; reversed axes agree',()=>{
  const frame=spectrum(nm=>nm>=450 && nm<=650?100:0);
  const a=spectrumColor(frame),b=spectrumColor({...frame,intensities:frame.intensities.map(v=>v*10)});
  a.xyz.forEach((v,i)=>near(v,b.xyz[i]));assert.deepEqual(a.rgba,b.rgba);
  const reversed=spectrumColor({...frame,wavelengths:frame.wavelengths.slice().reverse(),intensities:frame.intensities.slice().reverse()});
  assert.deepEqual(a,reversed);
});
test('nonuniform grid integration is independent of detector sample spacing for a linear spectrum',()=>{
  const coarse=spectrumColor(spectrum(nm=>nm-300,[360,400,450,555,650,700,830]));
  const fine=spectrumColor(spectrum(nm=>nm-300));
  coarse.xyz.forEach((v,i)=>near(v,fine.xyz[i],1e-10));
});
test('dark-subtracted negative noise becomes black without NaN or invented color',()=>{
  const frame={...spectrum(()=>5),profile:'usb4000',source:'hardware',detector:{opticalDarkMean:10}};
  const c=spectrumColor(frame);
  assert.equal(c.status,'no-visible-signal');assert.deepEqual(c.rgba,[0,0,0,1]);
  assert.deepEqual(c.lab,[0,0,0]);assert.equal(c.input,'optical-dark-subtracted-counts');
  assert.ok(!JSON.stringify(c).includes('null'));
});
test('missing, invalid, UV-only and partial wavelength grids are identified',()=>{
  assert.equal(spectrumColor({...spectrum(()=>10),wavelengths:null}).status,'unavailable');
  for(const w of [[400,400,500],[500,400,450],[400,NaN,500],[180,200,250]]) {
    assert.equal(spectrumColor(spectrum(()=>10,w)).status,'unavailable');
  }
  const partial=spectrumColor(spectrum(()=>10,[450,500,600]));
  assert.equal(partial.partial,true);assert.deepEqual(partial.rangeNm,[450,600]);
});
test('new save toggle controls metadata without mutating original spectra',()=>{
  const frame=spectrum(()=>100),on=withFrameColor(frame,true),off=withFrameColor(on,false);
  assert.equal(frame.color,undefined);assert.equal(on.color.status,'ok');
  assert.equal(off.color,undefined);assert.deepEqual(off.intensities,frame.intensities);
});
test('optional color metadata round-trips and imports cannot inject derived values',()=>{
  const frame=withFrameColor(spectrum(()=>100),true);
  const decoded=decodeBackup(encodeBackup(dataset,[frame])).frames[0];
  assert.deepEqual(decoded.color,frame.color);
  assert.deepEqual(normalizeFrame({...frame,color:{...frame.color,rgba:['bad'],lab:[Infinity]}}).color,frame.color);
  assert.throws(()=>normalizeFrame({...frame,color:{version:99,method:'unknown'}}),/color/);
});
test('CSV and JSON toggles include old-frame conversion or omit all color fields',()=>{
  const old=spectrum(()=>100),saved=withFrameColor(old,true);
  for(const frame of [old,saved]) {
    const csv=datasetCSV(dataset,[frame],{includeColors:true});
    assert.ok(csv.includes('color_L_star'));assert.ok(csv.includes('cie1931-2deg-relative-v1'));
    const lines=csv.split('\r\n');assert.equal(lines[0].split(',').length,lines[1].split(',').length);
    assert.ok(!datasetCSV(dataset,[frame],{includeColors:false}).includes('color_'));
    assert.ok(JSON.parse(encodeBackup(dataset,[frame],{includeColors:true})).frames[0].color);
    assert.equal(JSON.parse(encodeBackup(dataset,[frame],{includeColors:false})).frames[0].color,undefined);
  }
  assert.equal(old.color,undefined);assert.ok(saved.color);
});
test('unavailable colors export blank numeric fields with a reason/status, never NaN',()=>{
  const f={...spectrum(()=>100),wavelengths:null};
  const csv=datasetCSV(dataset,[f],{includeColors:true});
  assert.ok(csv.includes('unavailable'));assert.ok(!csv.includes('NaN'));
  const round=decodeBackup(encodeBackup(dataset,[f],{includeColors:true}));
  assert.equal(round.frames[0].color.reason,'Wavelength calibration required');
});
