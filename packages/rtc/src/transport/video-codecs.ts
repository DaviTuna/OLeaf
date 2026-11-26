// Prefer the measured H.264 path while offering every advertised alternative.
// An endpoint without this API (or without a common H.264 profile) may use the
// browser's normal negotiation, including retransmission and FEC codecs.
export function preferH264(pc: RTCPeerConnection): void {
  try {
    const receive = globalThis.RTCRtpReceiver?.getCapabilities?.("video")?.codecs;
    if (!receive?.length) return;
    const codecs = [...receive];
    const h264 = (codec: RTCRtpCodec) => codec.mimeType.toLowerCase() === "video/h264";
    if (!codecs.some(h264)) return;
    const preferred = [...codecs.filter(h264), ...codecs.filter(c => !h264(c))];
    for (const t of pc.getTransceivers()) {
      if (t.sender.track?.kind !== "video") continue;
      try {
        t.setCodecPreferences?.(preferred);
      } catch { /* This transceiver keeps its browser-provided preferences. */ }
    }
  } catch { /* The platform has incomplete capability discovery. */ }
}
