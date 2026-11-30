import type {RoomImageSource} from "./room-image-crop";
/** Cancellation never marks a legacy source as migrated. Writes retry at most twice per session. */
export class BannerMigration {
  private done=new Set<string>();
  private failures=new Map<string,number>();
  private pending=new Map<string,Promise<RoomImageSource|null>>();
  shouldTry(key:string){return !this.done.has(key)&&(this.failures.get(key)??0)<2;}
  complete(key:string){this.done.add(key);}
  failed(key:string){this.failures.set(key,(this.failures.get(key)??0)+1);}
  read(key:string,reader:()=>Promise<RoomImageSource|null>){
    const current=this.pending.get(key);if(current)return current;
    const task=reader().finally(()=>{if(this.pending.get(key)===task)this.pending.delete(key);});
    this.pending.set(key,task);return task;
  }
}
