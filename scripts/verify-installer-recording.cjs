'use strict';
const fs=require('node:fs'),assert=require('node:assert/strict');
const file=process.argv[2],report=JSON.parse(fs.readFileSync(file,'utf8'));
const samples=report.samples,seconds=samples.at(-1).time-samples[0].time;
const gaps=samples.slice(1).map((s,i)=>s.time-samples[i].time);
const transition=samples.filter(s=>s.time>=2.5&&s.time<=4.2);
const transitionGaps=transition.slice(1).map((s,i)=>s.time-transition[i].time).sort((a,b)=>a-b);
const result={samples:samples.length,actualCaptureFPS:(samples.length-1)/seconds,maxGapSeconds:Math.max(...gaps),transitionP95Seconds:transitionGaps[Math.floor(transitionGaps.length*.95)],encodedFrames:report.frames};
const painted=transition.filter(s=>s.width>600).map(s=>s.surfaceCoverage).filter(x=>Number.isFinite(x));result.paintedSurfaceFrames=painted.length;result.completeSurfaceRatio=painted.filter(x=>x>=.875).length/painted.length;
const middle=samples.filter(s=>s.time>=2.8&&s.time<=3.8),changed=middle.filter((s,i)=>!i||s.width!==middle[i-1].width||s.height!==middle[i-1].height);const movementGaps=changed.slice(1).map((s,i)=>s.time-changed[i].time);result.nativeResizeFPS=(changed.length-1)/(changed.at(-1).time-changed[0].time);result.maxNativeResizeGap=Math.max(...movementGaps);
if(process.argv[3]){const r=require('node:child_process').spawnSync(process.argv[4]||'ffmpeg',['-hide_banner','-ss','2.8','-t','1','-i',process.argv[3],'-an','-vf','mpdecimate','-f','null','-'],{encoding:'utf8',windowsHide:true});assert.equal(r.status,0,r.stderr);const frames=[...r.stderr.matchAll(/frame=\s*(\d+)/g)];result.presentedImageFPS=Number(frames.at(-1)?.[1]);}
console.log(JSON.stringify(result));
assert.ok(result.actualCaptureFPS>=50,'capture must produce at least 50 real samples/sec, not duplicated CFR frames');
assert.ok(result.maxGapSeconds<.1,'capture must not freeze for 100ms or more');
assert.ok(result.transitionP95Seconds<.05,'opening transition must remain above 20 real updates/sec at p95');
assert.ok(painted.length>20&&result.completeSurfaceRatio>=.9,'the resized native window must actually paint its enlarged surface, not leave the backdrop visible');
assert.ok(result.nativeResizeFPS>=40&&result.maxNativeResizeGap<.1,'the actual native bounds must change smoothly, not just the capture clock');
if(process.argv[3])assert.ok(result.presentedImageFPS>=45,'the encoded video must contain at least 45 changed images during the central second of expansion');
