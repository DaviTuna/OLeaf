export const firstUseKey="oleaf.first-use.v1";
const localProfileKey="oleaf.local-profile.v1";
export function loadLocalName(storage:Pick<Storage,"getItem">):string {
  try {const name=JSON.parse(storage.getItem(localProfileKey)??"null")?.name;return typeof name==="string"&&name.trim().length>0&&name.trim().length<=40?name.trim():"Você";}catch{return "Você";}
}
export function saveLocalName(storage:Pick<Storage,"setItem">,name:string):boolean{
  if(!name.trim()||name.trim().length>40)return false;
  try{storage.setItem(localProfileKey,JSON.stringify({name:name.trim()}));return true;}catch{return false;}
}
export function firstUseComplete(storage:Pick<Storage,"getItem">):boolean {
  try {const value=JSON.parse(storage.getItem(firstUseKey)??"null");return value?.version===1&&value.complete===true;}catch{return false;}
}
export function markFirstUseComplete(storage:Pick<Storage,"setItem">):boolean {
  try{storage.setItem(firstUseKey,JSON.stringify({version:1,complete:true}));return true;}catch{return false;}
}
export function greeting(hour:number):string {
  return hour>=5&&hour<12?"Bom dia":hour>=12&&hour<18?"Boa tarde":"Boa noite";
}
