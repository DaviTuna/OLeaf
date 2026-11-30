import {normalizeFraming} from "./room-image-crop";
import type {RoomVisualData} from "./rooms";
export function RoomBanner({visual,className=""}:{visual:RoomVisualData;className?:string}){
  if(!visual.banner)return null;
  const frame=normalizeFraming(visual.bannerFraming??{});
  return <img className={className} src={visual.banner} alt="" draggable={false} decoding="async" style={{objectPosition:`${frame.x*100}% ${frame.y*100}%`,transform:`scale(${frame.zoom})`,transformOrigin:`${frame.x*100}% ${frame.y*100}%`}}/>;
}
