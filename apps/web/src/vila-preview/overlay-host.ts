import {useLayoutEffect, useState} from 'react';

export function overlayHost(): HTMLElement | null {
  if(typeof document === "undefined")return null;
  return (document.fullscreenElement as HTMLElement | null) ?? document.body;
}
export function useOverlayHost() {
  const [host,setHost]=useState(overlayHost);
  useLayoutEffect(()=>{
    const sync=()=>setHost(overlayHost());
    document.addEventListener('fullscreenchange',sync);
    return ()=>document.removeEventListener('fullscreenchange',sync);
  },[]);
  return host;
}
