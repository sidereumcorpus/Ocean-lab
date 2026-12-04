import test from 'node:test';
import assert from 'node:assert/strict';
import { DatasetPanel } from '../dataset-ui.js';

test('live snapshot captures click-time data while editing is locked',async()=>{
  const elements={sampleLabel:{value:'Sample A'}};
  globalThis.document={getElementById:id=>elements[id]};
  let frame={captureId:'first',intensities:new Uint16Array([12]),timestamp:'original',calibration:{offset:2}};
  let saved;
  const panel=new DatasetPanel({getFrame:()=>frame,canEdit:()=>false,canSave:()=>true,
    update(){},notify(){}});
  panel.update=()=>{};
  panel.datasets=[{id:'dataset',name:'Live snapshots'}];panel.activeId='dataset';
  panel.save=async value=>{await Promise.resolve();saved=value;};
  const pending=panel.captureFrame();
  frame.intensities[0]=999;frame.calibration.offset=99;
  frame={captureId:'second',intensities:new Uint16Array([22])};
  await pending;
  assert.equal(saved.captureId,'first');assert.equal(saved.timestamp,'original');
  assert.equal(saved.intensities[0],12);assert.equal(saved.calibration.offset,2);
  assert.equal(saved.label,'Sample A');assert.equal(panel.busy,false);
});

test('manual and recording saves serialize and recover after a failed write',async()=>{
  const panel=new DatasetPanel({});let running=0,max=0;const seen=[];
  panel._save=async frame=>{
    running++;max=Math.max(max,running);
    await new Promise(resolve=>setTimeout(resolve,2));
    seen.push(frame.intensities[0]);running--;
    if(frame.fail)throw new Error('storage full');
  };
  const frame={intensities:new Uint16Array([1]),fail:true};
  const first=panel.save(frame);frame.intensities[0]=100;
  const second=panel.save({intensities:new Uint16Array([2])});
  await assert.rejects(first,/storage full/);await second;
  assert.equal(max,1);assert.deepEqual(seen,[1,2]);
});

test('disconnect blocks a manual snapshot even if a frame remains',async()=>{
  globalThis.document={getElementById:()=>({value:''})};let saves=0;
  const panel=new DatasetPanel({getFrame:()=>({captureId:'last'}),canSave:()=>false});
  panel.save=async()=>{saves++;};await panel.captureFrame();assert.equal(saves,0);
});
