type DragEvent = {
  button: number; pointerId: number; screenX: number; screenY: number;
  target: { closest(selector: string): unknown } | EventTarget | null;
  currentTarget: {setPointerCapture(id:number):void;releasePointerCapture(id:number):void};
  preventDefault():void;
};
export function createMiniDrag(popup: Pick<Window,'screenX'|'screenY'|'closed'|'moveTo'>) {
  let drag: {id:number;x:number;y:number;left:number;top:number;moving:boolean;host:DragEvent['currentTarget']} | null=null;
  const cancel=()=>{
    const previous=drag;drag=null;
    if(previous)try{previous.host.releasePointerCapture(previous.id);}catch{}
  };
  return {
    down(event:DragEvent){
      if(event.button!==0 || drag || popup.closed)return;
      const target=event.target as {closest?(selector:string):unknown}|null;
      if(target?.closest?.('button,input,select,textarea,a,[role="button"],[data-no-drag]'))return;
      drag={id:event.pointerId,x:event.screenX,y:event.screenY,left:popup.screenX,top:popup.screenY,moving:false,host:event.currentTarget};
      try{event.currentTarget.setPointerCapture(event.pointerId);}catch{}
      event.preventDefault();
    },
    move(event:DragEvent){
      if(!drag || event.pointerId!==drag.id || popup.closed)return;
      const x=event.screenX-drag.x,y=event.screenY-drag.y;
      if(!drag.moving && Math.hypot(x,y)<4)return;
      drag.moving=true;
      popup.moveTo(Math.round(drag.left+x),Math.round(drag.top+y));
    },
    up(event:DragEvent){if(event.pointerId===drag?.id)cancel();},
    cancel,
  };
}
