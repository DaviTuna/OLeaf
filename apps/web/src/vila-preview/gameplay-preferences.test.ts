import { expect, test } from 'vitest';
import {loadPreferences, savePreferences, normalizePreferences} from './appearance';

test('video statistics are optional and stay hidden for an existing profile',()=>{
 expect(normalizePreferences({theme:'dark',sounds:false}).showStats).toBe(false);
});
test('the statistics preference survives loading and does not change other choices',()=>{
 let saved='';
 const value={...normalizePreferences({sounds:false}),showStats:true};
 expect(savePreferences({setItem:(_key,value)=>{saved=value;}},value)).toBe(true);
 const restored=loadPreferences({getItem:()=>saved});
 expect(restored.showStats).toBe(true);
 expect(restored.sounds).toBe(false);
});
test('local thumbnails remain visible by default for existing profiles',()=>{
 expect(normalizePreferences({sounds:false}).showSelfPreview).toBe(true);
});
test('hiding local thumbnails persists without changing transmission preferences',()=>{
 let saved='';
 const prefs={...normalizePreferences({sounds:false,showStats:true}),showSelfPreview:false};
 expect(savePreferences({setItem:(_key,value)=>{saved=value;}},prefs)).toBe(true);
 const loaded=loadPreferences({getItem:()=>saved});
 expect(loaded.showSelfPreview).toBe(false);expect(loaded.sounds).toBe(false);expect(loaded.showStats).toBe(true);
});
