// Two bounded samples are necessary for rates/processing deltas. No background polling.
export async function sampleDiagnostics(refresh:()=>Promise<unknown>,pause=(ms:number)=>new Promise<void>(resolve=>setTimeout(resolve,ms)),isActive=()=>true) {
  if(!isActive())return;
  await refresh();
  await pause(1000);
  if(isActive())await refresh();
}
