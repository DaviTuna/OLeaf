# Aviso no primeiro uso

Usuário pediu card de explicação na primeira abertura, com exemplo de desligar firewall. A implementação orienta permitir o OLeaf na rede privada confiável e manter a proteção ativa, conforme Microsoft. Nenhuma alteração automática no firewall, roteador ou arquitetura de conexão.

- [x] Aviso acessível com Modal existente; texto curto e instruções locais expansíveis. Continuar/X/Escape fecham.
- [x] Perfil novo vê o card; confirmação persistida impede repetição. Perfis existentes não recebem interrupção de onboarding após atualizar. Aviso pendente reaparece até ser fechado. Storage indisponível não bloqueia o aplicativo.
- [x] Configurações permite consultar a ajuda novamente.
- [x] Testes de elegibilidade/persistência, first-run real em Electron isolado, foco/inert, instruções, dismiss/reload e reabertura manual.
- [x] Typecheck/build/revisão e pacote0.3.12, atualização local com backup sem reiniciar usuário ou serviço; ZIP conferido.

Referência:https://support.microsoft.com/pt-br/windows/security/windows-security/firewall-and-network-protection-in-the-windows-security-app
