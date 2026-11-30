import {describe,it,expect} from 'vitest';
import {cropLayout,normalizeFraming,descriptionAllowed,canonicalRoomImageData} from './room-image-crop';
import {readRoomVisualData} from "./rooms";

describe('room image framing',()=>{
  it('preserves image bytes while correcting a mismatched declared format',()=>{
    const sources=[['png',new Uint8Array([137,80,78,71,13,10,26,10,0])],['jpeg',new Uint8Array([255,216,255,224])],['webp',new TextEncoder().encode('RIFF1234WEBP')]] as const;
    for(const [type,bytes]of sources){
      const body=btoa(String.fromCharCode(...bytes));
      for(const declared of ['jpeg','png','webp'])expect(canonicalRoomImageData('data:image/'+declared+';base64,'+body)).toBe('data:image/'+type+';base64,'+body);
    }
  });
  it('rejects unsupported containers and malformed data before decoding',()=>{
    for(const raw of ['data:image/png;base64,R0lGODlh','data:image/jpeg;base64,@@@@','data:image/png;base64,A','https://example.com/photo.png','data:image/svg+xml;base64,PHN2Zz4='])expect(()=>canonicalRoomImageData(raw)).toThrow('válida');
  });
  it("preserva uma fonte de banner completa e seu enquadramento compartilhável",()=>{
    const banner="data:image/webp;base64,"+"A".repeat(200000);
    const result=readRoomVisualData({banner,bannerFraming:{x:.2,y:.9,zoom:1.4}});
    expect(result.banner).toBe(banner);
    expect(result.bannerFraming).toEqual({x:.2,y:.9,zoom:1.4});
    expect(readRoomVisualData({image:banner}).image).toBeUndefined();
  });
  it('covers a square viewport and exposes the full horizontal range without empty edges',()=>{
    const center=cropLayout(1600,900,100,100,{x:.5,y:.5,zoom:1});
    expect(center.sw).toBeCloseTo(900);expect(center.sh).toBeCloseTo(900);expect(center.sx).toBeCloseTo(350);
    expect(cropLayout(1600,900,100,100,{x:0,y:0,zoom:1}).sx).toBe(0);
    expect(cropLayout(1600,900,100,100,{x:1,y:1,zoom:1}).sx).toBeCloseTo(700);
  });
  it('zooms within the source and clamps malformed framing',()=>{
    const rect=cropLayout(800,1200,720,326,{x:1,y:1,zoom:2});
    expect(rect.sx+rect.sw).toBeCloseTo(800);expect(rect.sy+rect.sh).toBeCloseTo(1200);
    expect(normalizeFraming({x:-5,y:4,zoom:99})).toEqual({x:0,y:1,zoom:4});
    expect(normalizeFraming({x:NaN,y:Infinity,zoom:NaN})).toEqual({x:.5,y:.5,zoom:1});
    expect(()=>cropLayout(0,900,100,100,{x:0,y:0,zoom:1})).toThrow();
  });
  it('limits new descriptions without discarding an unchanged legacy description',()=>{
    const legacy='a'.repeat(160);
    expect(descriptionAllowed('a'.repeat(100))).toBe(true);
    expect(descriptionAllowed('a'.repeat(101))).toBe(false);
    expect(descriptionAllowed(legacy,legacy)).toBe(true);
    expect(descriptionAllowed('b'+legacy.slice(1),legacy)).toBe(false);
  });
});
