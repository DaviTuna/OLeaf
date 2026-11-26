import {renderToStaticMarkup} from 'react-dom/server';
import {describe,expect,it} from 'vitest';
import {ConnectionDiagnostics} from './ConnectionDiagnostics';
import type {Room} from './rooms';
import type {PeerConnectionDiagnostics} from '@risk/rtc';
const room:Room={id:'r',name:'Sala',description:'',kind:'screen',capacity:4,code:'ABCDEFGH',ownerId:'me',createdAt:1,updatedAt:1,canManage:true,label:'Sala',people:[{id:'p',name:'Lia',initials:'LI',color:'gold'}]};
const peer:PeerConnectionDiagnostics={roomId:'r',peerId:'p',connectionState:'connected',iceConnectionState:'connected',signalingState:'stable',pendingIceCandidates:0,dataChannelState:'open',transferDataChannelState:'unavailable',selectedConnectionPath:{kind:'unknown',label:'Indisponível'}};
describe('source diagnostics',()=>{
 it('distinguishes a stable negotiation from an ICE transport still checking',()=>{
  const html=renderToStaticMarkup(<ConnectionDiagnostics room={room} sources={[]} diagnostics={[{...peer,connectionState:'connecting',iceConnectionState:'checking',signalingState:'stable',dataChannelState:'connecting'}]}/>);
  expect(html).toContain('Estado ICE');expect(html).toContain('checking');expect(html).toContain('Estável');
 });
 it('shows missing metrics as unavailable and names an ambiguous decoding stall without declaring a network failure',()=>{
  const html=renderToStaticMarkup(<ConnectionDiagnostics room={room} sources={[]} diagnostics={[{...peer,videoStreams:[{direction:'inbound',measuredFps:0,framesReceivedDelta:3,sampleDurationMs:1000}]}]}/>);
  expect(html).toContain('Lia');expect(html).toContain('sem novas decodificações');expect(html).toContain('Indisponível');expect(html).not.toContain('Falha na conexão');
 });
 it('keeps another room out and distinguishes configured capture FPS from measured processing',()=>{
  const html=renderToStaticMarkup(<ConnectionDiagnostics room={room} sources={[{label:'Sua tela',trackId:'s',local:true,capture:{width:1920,height:1080,frameRate:60,state:'live',enabled:true,muted:false}}]} diagnostics={[{...peer,roomId:'other',peerId:'unknown'},{...peer,videoStreams:[{direction:'outbound',encodeTimeMs:4,measuredFps:30,sourceFps:59}]}]}/>);
  expect(html).toContain('1920 × 1080');expect(html).toContain('Taxa configurada da fonte');expect(html).toContain('Codificação por quadro');expect(html).toContain('4 ms');expect(html).not.toContain('Participante');
 });
});
