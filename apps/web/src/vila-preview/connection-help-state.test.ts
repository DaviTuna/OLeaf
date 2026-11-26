import {expect,it} from 'vitest';
import {connectionHelpKey,shouldShowConnectionHelp,saveConnectionHelpState} from './connection-help-state';
import {preferenceKey} from './appearance';
it('shows first-use help only for a fresh profile or an unfinished notice',()=>{
 expect(shouldShowConnectionHelp({getItem:()=>null})).toBe(true);
 expect(shouldShowConnectionHelp({getItem:key=>key===preferenceKey?'{}':null})).toBe(false);
 expect(shouldShowConnectionHelp({getItem:key=>key===connectionHelpKey?'pending':'{}'})).toBe(true);
});
it('persists acknowledgement without changing preferences and suppresses the next opening',()=>{
 const data=new Map([[preferenceKey,'{"sounds":false}']]);
 const storage={getItem:(key:string)=>data.get(key)??null,setItem:(key:string,value:string)=>{data.set(key,value);}};
 expect(saveConnectionHelpState(storage,'pending')).toBe(true);expect(shouldShowConnectionHelp(storage)).toBe(true);
 expect(saveConnectionHelpState(storage,'seen')).toBe(true);expect(shouldShowConnectionHelp(storage)).toBe(false);
 expect(data.get(preferenceKey)).toBe('{"sounds":false}');
});
it('does not block the app when storage cannot be accessed',()=>{
 expect(shouldShowConnectionHelp({getItem:()=>{throw Error('blocked');}})).toBe(false);
 expect(saveConnectionHelpState({setItem:()=>{throw Error('blocked');}},'seen')).toBe(false);
});
