import {renderToStaticMarkup} from 'react-dom/server';
import {it,expect} from 'vitest';
import {CallView} from './CallView';
import type {Room} from './rooms';
const room:Room={id:'r',name:'Nome real',description:'Descrição verdadeira',kind:'screen',code:'ABCDEFGH',capacity:32,ownerId:'me',createdAt:1,updatedAt:1,people:[],label:'Sala',canManage:true,visual:{banner:'data:image/png;base64,AA=='}};
function markup(value=room,extra={}){return renderToStaticMarkup(<CallView room={value} joined={false} roomBusy={false} onLeave={()=>{}} onRooms={()=>{}} onShare={()=>{}} onStop={()=>{}} onInvite={()=>{}} onEdit={()=>{}} capture={{stream:null,source:null,pending:false,error:'',route:null}} {...extra}/>);}
it('renders the real optional description without preview labels or invented helpers',()=>{
  const html=markup();expect(html).toContain('Descrição verdadeira');expect(html).not.toContain('Prévia da sala');
  expect(markup({...room,description:''})).not.toContain('Veja quem');
});
it('shows the full-panel backdrop only while no actual media is displayed',()=>{
  expect(markup()).toContain('class="o-room-backdrop"');
  const live=markup(room,{joined:true,capture:{stream:{} as MediaStream,source:null,pending:false,error:'',route:null}});
  expect(live).not.toContain('class="o-room-backdrop"');expect(live).toContain('<video');
});
it('does not claim an empty room while the membership state is unknown',()=>{
  expect(markup()).toContain('Ninguém na sala agora');
  const offline=markup({...room,connectionError:'Conexão indisponível'});
  expect(offline).not.toContain('Ninguém na sala agora');expect(offline).toContain('Aguardando conexão');
});
