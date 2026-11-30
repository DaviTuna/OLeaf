'use strict';
const fs=require('node:fs'),assert=require('node:assert/strict');
const samples=JSON.parse(fs.readFileSync(process.argv[2],'utf8'));
const first=samples[0],last=samples.at(-1),range=last.actualWidth-first.actualWidth;
assert.ok(range>100,'opening must actually grow');
const errors=samples.filter(s=>s.actualWidth>first.actualWidth+10&&s.actualWidth<last.actualWidth-10).map(s=>Math.abs(s.actualHeight-(first.actualHeight+(s.actualWidth-first.actualWidth)*(last.actualHeight-first.actualHeight)/range)));
const result={samples:samples.length,maxSizeMismatch:Math.max(...errors)};console.log(JSON.stringify(result));
assert.ok(errors.length>10&&result.maxSizeMismatch<4,'width and height must grow together in the actual content layout');
