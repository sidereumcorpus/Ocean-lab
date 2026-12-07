import test from 'node:test';
import assert from 'node:assert/strict';
import { renderLiveColor, createColorPreview } from '../color-ui.js';
import { DatasetPanel } from '../dataset-ui.js';
const frame=()=>({profile:'demo',wavelengths:Float64Array.of(360,450,550,650,830),
  intensities:Uint16Array.of(0,500,1000,100,0)});
function element(tag='div') {
  return {tag,style:{},attributes:{},classList:{toggle(){}},children:[],
    append(...children){this.children.push(...children);},setAttribute(k,v){this.attributes[k]=v;}};
}
test('live readout shows all three spaces, clears on disconnect, and labels unavailable calibration',()=>{
  const elements=Object.fromEntries(['liveColorSwatch','colorRGBA','colorLab','colorHSL','colorStatus'].map(id=>[id,element()]));
  globalThis.document={getElementById:id=>elements[id]};
  renderLiveColor(frame());
  assert.match(elements.liveColorSwatch.style.backgroundColor,/rgba/);
  assert.equal(elements.liveColorSwatch.style.backgroundImage,'none');
  for(const id of ['colorRGBA','colorLab','colorHSL'])assert.notEqual(elements[id].textContent,'—');
  renderLiveColor(null);assert.equal(elements.colorRGBA.textContent,'—');
  assert.equal(elements.liveColorSwatch.style.backgroundColor,'');
  assert.equal(elements.liveColorSwatch.style.backgroundImage,'');
  renderLiveColor({...frame(),wavelengths:null});
  assert.match(elements.colorStatus.textContent,/calibration/);
});
test('archived frames without stored color metadata get accessible expandable previews',()=>{
  globalThis.document={createElement:tag=>element(tag)};
  const f=frame(),preview=createColorPreview(f);
  assert.equal(f.color,undefined);assert.equal(preview.tag,'details');
  const [summary,info]=preview.children;
  assert.match(summary.attributes['aria-label'],/RGBA/);
  assert.equal(summary.children[0].style.backgroundImage,'none');
  assert.match(info.textContent,/CIELAB D65/);assert.match(info.textContent,/HSL/);
});
test('save queue snapshots the color inclusion preference for each manual/recording write',async()=>{
  let include=true;const saved=[];
  const panel=new DatasetPanel({includeColors:()=>include});
  panel._save=async snapshot=>{await Promise.resolve();saved.push(snapshot);};
  const f=frame();const first=panel.save(f);include=false;const second=panel.save(f);
  await Promise.all([first,second]);
  assert.ok(saved[0].color);assert.equal(saved[1].color,undefined);assert.equal(f.color,undefined);
});

test('black visible spectrum hides the placeholder; missing calibration restores it',()=>{
  globalThis.document={createElement:tag=>element(tag)};
  const black=createColorPreview({...frame(),intensities:new Uint16Array(5)});
  assert.equal(black.children[0].children[0].style.backgroundColor,'rgba(0,0,0,1)');
  assert.equal(black.children[0].children[0].style.backgroundImage,'none');
  const unavailable=createColorPreview({...frame(),wavelengths:null});
  assert.equal(unavailable.children[0].children[0].style.backgroundImage,'');
});
