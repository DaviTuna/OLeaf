/** Publication can outlive browser focus/activation. Desktop writes through its owner-only IPC. */
export async function copyInvitation(text:string):Promise<void>{
  if(window.vilaWindow?.copyInvitation){
    await window.vilaWindow.copyInvitation(text);
    return;
  }
  await navigator.clipboard.writeText(text);
}
