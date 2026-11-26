import {useEffect,useRef,useState} from 'react';
import {sampleDiagnostics} from './diagnostic-sampling';
import {oleafVersion} from './version';
import {sampleLocalVideo,type LocalVideoSample} from './local-video-sampling';
import type {PeerSnapshot} from './peer-session';
import type {Room} from './rooms';
import type {Quality} from './quality';

type Source={label:string;trackId:string;track?:MediaStreamTrack;requested?:Quality;local?:boolean;capture?:{
 width?:number;height?:number;frameRate?:number;state:string;enabled:boolean;muted:boolean;
}};
const metric=(value:number|undefined,unit='')=>value===undefined || !Number.isFinite(value)?'Indisponível':`${Math.round(value*10)/10}${unit}`;
export function ConnectionDiagnostics({diagnostics,room,sources,refresh}:{
 diagnostics:PeerSnapshot['diagnostics'];room:Room;sources:Source[];refresh?():Promise<unknown>;
}){
 const [busy,setBusy]=useState(false),[message,setMessage]=useState(''),[collectedAt,setCollectedAt]=useState('');
 const [localSamples,setLocalSamples]=useState<Record<string,LocalVideoSample>>({});
 const latestSources=useRef(sources),abort=useRef<AbortController|null>(null);latestSources.current=sources;
 const collecting=useRef(false),mounted=useRef(false),latestRefresh=useRef(refresh);
 latestRefresh.current=refresh;
 const report=diagnostics.filter(d=>!d.roomId || d.roomId===room.id).map(d=>({
   person:room.people.find(p=>p.id===d.peerId)?.name ?? 'Participante',
   state:d.connectionState,
   iceState:d.iceConnectionState,
   controlState:d.dataChannelState,signalingState:d.signalingState,
   path:d.selectedConnectionPath?.kind ?? 'Indisponível',
   rttMs:d.roundTripTimeMs,jitterMs:d.jitterMs,packetLoss:d.packetsLost,
   streams:d.videoStreams?.map(v=>{
     const source=sources.find(s=>s.trackId===v.trackIdentifier);
     return {source:source?.label ?? (v.direction==='outbound'?'Vídeo enviado':'Vídeo recebido'),
       requested:v.direction==='outbound'?source?.requested:undefined,...v};
   }) ?? [],
 }));
 const update=async()=>{
  if(collecting.current)return;
  collecting.current=true;setBusy(true);setMessage('');
  const controller=new AbortController();abort.current=controller;
  try{
   const local=latestSources.current.filter(s=>s.local);
   const measurements=local.map(async s=>{
    const players=[...document.querySelectorAll('video')].filter(v=>(v.srcObject as MediaStream|null)?.getVideoTracks?.().some(t=>t.id===s.trackId));
    players.sort((a,b)=>b.clientWidth*b.clientHeight-a.clientWidth*a.clientHeight);
    return [s.trackId,await sampleLocalVideo(s.track,players[0],controller.signal)] as const;
   });
   const [,samples]=await Promise.all([sampleDiagnostics(()=>latestRefresh.current?.() ?? Promise.resolve(),undefined,()=>mounted.current),Promise.all(measurements)]);
   if(mounted.current&&!controller.signal.aborted){setLocalSamples(Object.fromEntries(samples));setCollectedAt(new Date().toLocaleTimeString());}
  }
  catch{if(mounted.current)setMessage('Não foi possível atualizar o diagnóstico.');}
  finally{collecting.current=false;if(mounted.current)setBusy(false);}
 };
 useEffect(()=>{mounted.current=true;void update();return()=>{mounted.current=false;abort.current?.abort();};},[]);
 const localSources=sources.filter(s=>s.local).map(s=>({source:s.label,requested:s.requested,capture:s.capture,measured:localSamples[s.trackId],
   uploadBudget:s.requested?{receiverCount:report.length,perReceiverMbps:s.requested.bitrate,aggregateMbps:s.requested.bitrate*report.length}:undefined}));
 return <section className="o-diagnostics" aria-label="Diagnóstico da conexão">
   <div className="o-diagnostics-actions"><button className="btn ghost sm" disabled={busy} onClick={()=>void update()}>{busy?'Atualizando…':'Atualizar'}</button>
   <button className="btn ghost sm" disabled={busy} onClick={()=>{void navigator.clipboard.writeText(JSON.stringify({version:oleafVersion,copiedAt:new Date().toISOString(),localSources,connections:report},null,2)).then(()=>setMessage('Relatório copiado.')).catch(()=>setMessage('Não foi possível copiar.'));}}>Copiar relatório</button></div>
   <small>{busy?'Medindo um intervalo de aproximadamente 1 segundo…':collectedAt?`Última medição: ${collectedAt}`:'Medição ainda indisponível.'}</small>
   {localSources.map((s,i)=><article key={'local:'+i}><strong>Captura local · {s.source}</strong>
     <div className="o-diagnostic-facts"><span>Configuração da fonte <b>{s.capture?.width && s.capture?.height?`${s.capture.width} × ${s.capture.height}`:'Indisponível'}</b></span>
       <span>Taxa configurada da fonte <b>{metric(s.capture?.frameRate,' FPS')}</b></span><span>Estado da faixa <b>{s.capture?.state ?? 'Indisponível'}</b></span>
       <span>Faixa ativa <b>{s.capture?.enabled===undefined?'Indisponível':s.capture.enabled?'Sim':'Não'}</b></span><span>Sinal informado pela faixa <b>{s.capture?.muted===undefined?'Indisponível':s.capture.muted?'Interrupção':'Sem interrupção'}</b></span>
       <span>FPS entregues pela captura <b>{metric(s.measured?.capturedFps)}</b></span><span>FPS exibidos na prévia <b>{metric(s.measured?.displayedFps)}</b></span><span>Intervalo da captura <b>{metric(s.measured?.sampleDurationMs,' ms')}</b></span></div>
     <small>A taxa configurada não comprova os quadros capturados. A amostra local mede quadros entregues e exibidos, inclusive sem receptores. Uma imagem parada pode entregar poucos quadros.</small>
     {s.uploadBudget && <small>Teto solicitado por receptor: {s.uploadBudget.perReceiverMbps} Mbps. Até {s.uploadBudget.aggregateMbps} Mbps para {s.uploadBudget.receiverCount} conexões de mídia, antes de áudio e retransmissões; fontes suspensas podem consumir menos.</small>}
   </article>)}
   {message && <small role="status">{message}</small>}
   {!report.length && <p>Nenhuma conexão de mídia disponível para medir.</p>}
   {report.map((d,i)=><article key={i}>
     <strong>{d.person}</strong>
     <div className="o-diagnostic-facts"><span>Conexão <b>{({'connected':'Conectada','connecting':'Conectando','disconnected':'Interrompida','failed':'Falhou','closed':'Encerrada','new':'Iniciando'} as Record<string,string>)[d.state] ?? 'Indisponível'}</b></span><span>Rota <b>{({'vpn-direct':'VPN direta','lan-direct':'Rede local','internet-direct':'Internet direta','turn-relay':'Retransmissão','unknown':'Indisponível'} as Record<string,string>)[d.path] ?? 'Indisponível'}</b></span>
       <span>Canal de controle <b>{({open:'Aberto',connecting:'Abrindo',closing:'Fechando',closed:'Fechado',unavailable:'Indisponível'} as Record<string,string>)[d.controlState] ?? 'Indisponível'}</b></span>
       <span>Negociação <b>{d.signalingState==='stable'?'Estável':d.signalingState}</b></span>
       <span>Estado ICE <b>{d.iceState}</b></span>
       <span>Latência <b>{metric(d.rttMs,' ms')}</b></span><span>Variação <b>{metric(d.jitterMs,' ms')}</b></span>
       <span>Pacotes perdidos no total <b>{metric(d.packetLoss)}</b></span></div>
     {!d.streams.length && <small>Estatísticas de vídeo ainda indisponíveis.</small>}
     {d.streams.map((s,j)=><div className="o-diagnostic-stream" key={j}>
       <strong>{s.direction==='outbound'?'Envio':'Recepção'} · {s.source}</strong>
       {s.direction==='outbound' && s.active===false && <small>Envio suspenso para este receptor.</small>}
       {s.direction==='inbound' && s.measuredFps===0 && (s.framesReceivedDelta??0)>0 && <small role="status">Foram recebidos quadros sem novas decodificações neste intervalo. Meça novamente; se persistir, use Reconectar esta transmissão no menu da origem afetada.</small>}
       {s.requested && <small>Solicitado: {s.requested.resolution===2160?'4K':s.requested.resolution+'p'} · {s.requested.fps} FPS · até {s.requested.bitrate} Mbps</small>}
       <div className="o-diagnostic-facts">
         <span>Resolução <b>{s.width&&s.height?`${s.width} × ${s.height}`:'Indisponível'}</b></span>
         <span>FPS efetivos <b>{metric(s.measuredFps ?? s.fps)}</b></span><span>Bitrate efetivo <b>{metric(s.bitrateKbps,' kbps')}</b></span>
         <span>Fonte medida <b>{s.sourceWidth && s.sourceHeight?`${s.sourceWidth} × ${s.sourceHeight}`:'Indisponível'}</b></span><span>FPS medidos da fonte <b>{metric(s.sourceFps)}</b></span>
         <span>Intervalo medido <b>{metric(s.sampleDurationMs,' ms')}</b></span>
         <span>Codificação por quadro <b>{metric(s.encodeTimeMs,' ms')}</b></span><span>Decodificação por quadro <b>{metric(s.decodeTimeMs,' ms')}</b></span>
         <span>Fila de reprodução <b>{metric(s.jitterBufferDelayMs,' ms')}</b></span><span>Fila de envio por pacote <b>{metric(s.packetSendDelayMs,' ms')}</b></span>
         <span>Perda no intervalo <b>{metric(s.intervalPacketLossPercent,'%')}</b></span>
         <span>Codec <b>{s.codec ?? 'Indisponível'}</b></span><span>Processamento <b>{s.implementation ?? 'Indisponível'}</b></span>
         <span>Eficiência declarada <b>{s.powerEfficient===undefined?'Indisponível':s.powerEfficient?'Sim':'Não'}</b></span>
         <span>Quadros descartados <b>{metric(s.framesDropped)}</b></span><span>Congelamentos <b>{metric(s.freezeCount)}</b></span>
         <span>Limitação <b>{({cpu:'Processamento',bandwidth:'Rede',none:'Nenhuma informada',other:'Outra'} as Record<string,string>)[s.qualityLimitationReason??''] ?? s.qualityLimitationReason ?? 'Indisponível'}</b></span>
       </div>
     </div>)}
   </article>)}
 </section>;
}
