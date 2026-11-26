import {useRef,useState} from 'react';
import {ShieldCheck,ChevronDown} from 'lucide-react';
import {Modal,type ModalHandle} from './components';
export function ConnectionHelp({motion,returnFocus,onClose}:{motion:boolean;returnFocus?:HTMLElement;onClose():void}){
 const modal=useRef<ModalHandle>(null),[steps,setSteps]=useState(false);
 return <Modal title="Uma orientação antes de começar" description="Prepare sua conexão com o OLeaf."
  origin={null} returnFocus={returnFocus} motion={motion} onClose={onClose} controllerRef={modal}
  className="o-connection-help" artwork={<ShieldCheck className="o-connection-help-icon" size={38} strokeWidth={1.5}/>}>
  <div className="v-modal-body o-connection-help-body">
   <h3>Permita o OLeaf no Firewall do Windows</h3>
   <p>Se o Windows pedir permissão de acesso à rede, permita o OLeaf na rede privada em que você confia, como a de casa.</p>
   <p><strong>Mantenha o firewall ativado.</strong> Não é necessário desativar a proteção do computador.</p>
   <button type="button" className="o-connection-help-expand" aria-expanded={steps} aria-controls="oleaf-firewall-steps" onClick={()=>setSteps(v=>!v)}>
    {steps?'Ocultar instruções':'Ver instruções'}<ChevronDown size={15}/>
   </button>
   {steps&&<ol id="oleaf-firewall-steps">
    <li>Abra <strong>Segurança do Windows → Firewall e proteção de rede</strong>.</li>
    <li>Escolha <strong>Permitir um aplicativo pelo firewall → Alterar configurações</strong>.</li>
    <li>Localize o OLeaf ou use <strong>Permitir outro aplicativo</strong> e selecione <strong>OLeaf.exe</strong>.</li>
    <li>Autorize a rede privada confiável que você utiliza e confirme.</li>
   </ol>}
   <small>Bloqueios da operadora ou do roteador ainda podem impedir uma conexão direta. Essa permissão não garante conexão em toda rede.</small>
  </div>
  <footer className="v-modal-footer"><button type="button" className="btn primary" data-autofocus onClick={()=>modal.current?.close()}>Entendi, continuar</button></footer>
 </Modal>;
}
