import assert from 'node:assert/strict';
import {readFile} from 'node:fs/promises';
const source = await readFile(new URL('./geometry.js', import.meta.url), 'utf8');
const {scaleBox, cropRegion} = await import(`data:text/javascript;base64,${Buffer.from(source).toString('base64')}`);
assert.deepEqual(scaleBox([110.2,80.5,146.8,102.1],640,480,320,240),[55.1,40.25,73.4,51.05]);
assert.deepEqual(scaleBox([10,20,30,40],100,200,500,500),[50,50,150,100]);
assert.deepEqual(cropRegion([1.2,2.1,20.8,30.2],640,480),[0,0,53,63]);
assert.deepEqual(cropRegion([620,460,640,480],640,480),[588,428,52,52]);
console.log('4 coordinate scaling / bounded crop checks passed.');
