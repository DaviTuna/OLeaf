import {renderToStaticMarkup} from 'react-dom/server';
import type {ReactNode} from 'react';
import {expect,it,vi} from 'vitest';
import {ConnectionHelp} from './ConnectionHelp';
vi.mock('./components',()=>({Modal:({children}:{children:ReactNode})=><div>{children}</div>}));
it('explains Mac capture permissions without Windows executable or firewall instructions',()=>{
 const html=renderToStaticMarkup(<ConnectionHelp platform="darwin" motion={false} onClose={()=>{}}/>);
 expect(html).toContain('macOS');expect(html).toContain('tela e o áudio');
 expect(html).not.toContain('Windows');expect(html).not.toContain('OLeaf.exe');
});
it('keeps the existing Windows guidance for Windows recipients',()=>{
 const html=renderToStaticMarkup(<ConnectionHelp platform="win32" motion={false} onClose={()=>{}}/>);
 expect(html).toContain('Firewall do Windows');expect(html).toContain('Mantenha o firewall ativado');
});
