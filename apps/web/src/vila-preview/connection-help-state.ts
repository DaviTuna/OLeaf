import {preferenceKey} from './appearance';
export const connectionHelpKey='oleaf.connection-help.v1';
export function shouldShowConnectionHelp(storage:Pick<Storage,'getItem'>){
 try{
  const state=storage.getItem(connectionHelpKey);
  if(state==='pending')return true;
  if(state==='seen')return false;
  return storage.getItem(preferenceKey)===null;
 }catch{return false;}
}
export function saveConnectionHelpState(storage:Pick<Storage,'setItem'>,state:'pending'|'seen'){
 try{storage.setItem(connectionHelpKey,state);return true;}catch{return false;}
}
