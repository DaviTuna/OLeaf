const clips = {
  join: "01-entrar-na-sala",
  leave: "02-sair-da-sala",
  screenStart: "03-iniciar-tela",
  screenStop: "04-parar-tela",
  cameraStart: "05-ligar-camera",
  cameraStop: "06-desligar-camera",
} as const;
export function playAppSound(event: keyof typeof clips, enabled: boolean) {
  if (!enabled) return;
  const audio = new Audio(
    import.meta.env.BASE_URL + "oleaf/sounds/" + clips[event] + ".wav",
  );
  void audio.play().catch(() => {});
}
