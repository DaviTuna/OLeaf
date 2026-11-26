import {useRef,useState} from 'react';
import {ShieldCheck,ChevronDown} from 'lucide-react';
import {Modal,type ModalHandle} from './components';
export function ConnectionHelp({motion,returnFocus,onClose,platform}:{motion:boolean;returnFocus?:HTMLElement;onClose():void;platform?:string}){
 const modal=useRef<ModalHandle>(null),[steps,setSteps]=useState(false);
 const mac=platform==='darwin';
 return <Modal title="Uma orientação antes de começar" description="Prepare sua conexão com o OLeaf."
  origin={null} returnFocus={returnFocus} motion={motion} onClose={onClose} controllerRef={modal}
  className="o-connection-help" artwork={<ShieldCheck className="o-connection-help-icon" size={38} strokeWidth={1.5}/>}>
  <div className="v-modal-body o-connection-help-body">
   {mac?<>
   <h3>Autorize a tela e o áudio no macOS</h3>
   <p>Ao compartilhar, permita que o OLeaf grave a tela e o áudio do aplicativo escolhido.</p>
   <p>Se o macOS solicitar acesso à rede local, permita a conexão com seus amigos.</p>
   </>:<><h3>Permita o OLeaf no Firewall do Windows</h3>
   <p>Se o Windows pedir permissão de acesso à rede, permita o OLeaf na rede privada em que você confia, como a de casa.</p>
   <p><strong>Mantenha o firewall ativado.</strong> Não é necessário desativar a proteção do computador.</p></>}
   <button type="button" className="o-connection-help-expand" aria-expanded={steps} aria-controls="oleaf-firewall-steps" onClick={()=>setSteps(v=>!v)}>
    {steps?'Ocultar instruções':'Ver instruções'}<ChevronDown size={15}/>
   </button>
   {steps&&<ol id="oleaf-firewall-steps">
    {mac?<>
    <li>Abra <strong>Ajustes do Sistema → Privacidade e Segurança</strong>.</li>
    <li>Autorize o OLeaf na seção de gravação da tela e áudio.</li>
    <li>Para usar a câmera, autorize também <strong>Câmera</strong>.</li>
    <li>Se o macOS pedir para reabrir o OLeaf, feche e abra o aplicativo.</li>
    </>:<>
    <li>Abra <strong>Segurança do Windows → Firewall e proteção de rede</strong>.</li>
    <li>Escolha <strong>Permitir um aplicativo pelo firewall → Alterar configurações</strong>.</li>
    <li>Localize o OLeaf ou use <strong>Permitir outro aplicativo</strong> e selecione <strong>OLeaf.exe</strong>.</li>
    <li>Autorize a rede privada confiável que você utiliza e confirme.</li>
    </>}
   </ol>}
   <small>Bloqueios da operadora ou do roteador ainda podem impedir uma conexão direta. Essa permissão não garante conexão em toda rede.</small>
  </div>
  <footer className="v-modal-footer"><button type="button" className="btn primary" data-autofocus onClick={()=>modal.current?.close()}>Entendi, continuar</button></footer>
 </Modal>;
}
