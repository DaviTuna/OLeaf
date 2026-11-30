export function containedVideoRect(width:number,height:number,videoWidth:number,videoHeight:number) {
  if(!videoWidth||!videoHeight)return {x:0,y:0,width,height};
  const scale=Math.min(width/videoWidth,height/videoHeight);
  const w=videoWidth*scale,h=videoHeight*scale;
  return {x:(width-w)/2,y:(height-h)/2,width:w,height:h};
}
