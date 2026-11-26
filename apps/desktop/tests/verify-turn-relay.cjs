// Real TURN proof with generated canvas video and data only. No user devices/windows.
const { app, BrowserWindow } = require('electron');
const { readFileSync } = require('node:fs');
const path = require('node:path');
const { normalizeIceServers } = require('../../../pilot/server.cjs');
app.setPath('userData', path.resolve(__dirname, '../../../.risk/turn-relay-profile'));
const deadline = setTimeout(() => { console.log(JSON.stringify({ success: false, reason: 'timeout' })); app.exit(1); }, 45_000);
app.whenReady().then(async () => {
  const document = JSON.parse(readFileSync(path.resolve(process.argv[2]), 'utf8').replace(/^\uFEFF/, ''));
  const iceServers = normalizeIceServers(Array.isArray(document) ? document : document.iceServers);
  const window = new BrowserWindow({ show: false, skipTaskbar: true, webPreferences: { offscreen: true, backgroundThrottling: false, sandbox: true, contextIsolation: true } });
  await window.loadURL('data:text/html,<title>Generated TURN relay proof</title>');
  const result = await window.webContents.executeJavaScript(`(async () => {
    const config = { iceServers: ${JSON.stringify(iceServers)}, iceTransportPolicy: 'relay' };
    const a = new RTCPeerConnection(config), b = new RTCPeerConnection(config);
    const pendingA = [], pendingB = [], errors = [];
    const forward = (target, pending) => event => { if (event.candidate) { if (target.remoteDescription) target.addIceCandidate(event.candidate).catch(()=>{}); else pending.push(event.candidate); } };
    a.onicecandidate = forward(b, pendingB); b.onicecandidate = forward(a, pendingA);
    a.onicecandidateerror = b.onicecandidateerror = e => errors.push(e.errorCode);
    const canvas = document.createElement('canvas'); canvas.width = 320; canvas.height = 180;
    const paint = canvas.getContext('2d'); let tick = 0;
    const render = () => { paint.fillStyle = ++tick % 2 ? '#349950' : '#2669aa'; paint.fillRect(0,0,320,180); };
    render(); const clock = setInterval(render, 70), stream = canvas.captureStream(15);
    a.addTrack(stream.getVideoTracks()[0], stream);
    let videoFrames = 0, messageVerified = false, resolveSuccess;
    const success = new Promise(resolve => resolveSuccess = resolve);
    const check = () => { if (messageVerified && videoFrames > 0) resolveSuccess(); };
    const video = document.createElement('video'); video.muted = true; document.body.append(video);
    b.ontrack = event => { video.srcObject = new MediaStream([event.track]); video.play().then(()=>video.requestVideoFrameCallback(()=>{videoFrames++;check();})).catch(()=>{}); };
    b.ondatachannel = event => { event.channel.onmessage = message => event.channel.send(message.data); };
    const channel = a.createDataChannel('generated-turn-proof');
    const payload = 'vila-relay-generated-test:' + 'x'.repeat(1024);
    channel.onopen = () => channel.send(payload);
    channel.onmessage = event => { messageVerified = event.data === payload; check(); };
    let timeout;
    try {
      await a.setLocalDescription(await a.createOffer()); await b.setRemoteDescription(a.localDescription);
      for (const candidate of pendingB.splice(0)) await b.addIceCandidate(candidate);
      await b.setLocalDescription(await b.createAnswer()); await a.setRemoteDescription(b.localDescription);
      for (const candidate of pendingA.splice(0)) await a.addIceCandidate(candidate);
      await Promise.race([success, new Promise((_,reject)=>{timeout=setTimeout(()=>reject(new Error('relay_timeout')),32000);})]);
      const stats = await a.getStats(); let pair;
      stats.forEach(s => { if (s.type === 'transport' && s.selectedCandidatePairId) pair = stats.get(s.selectedCandidatePairId); });
      const local = pair && stats.get(pair.localCandidateId), remote = pair && stats.get(pair.remoteCandidateId);
      return { success: local?.candidateType === 'relay' && remote?.candidateType === 'relay', localCandidateType:local?.candidateType, remoteCandidateType:remote?.candidateType, transport:local?.relayProtocol, messageVerified, videoFrames, visibleWindows:0, capturedUserMedia:false };
    } catch { return { success:false, reason:'relay_not_established', candidateErrorCodes:[...new Set(errors)], messageVerified, videoFrames, visibleWindows:0, capturedUserMedia:false }; }
    finally { clearTimeout(timeout); clearInterval(clock); stream.getTracks().forEach(t=>t.stop()); a.close(); b.close(); }
  })()`, true);
  console.log(JSON.stringify(result)); window.destroy(); clearTimeout(deadline); app.exit(result.success ? 0 : 1);
}).catch(() => { console.log(JSON.stringify({ success: false, reason: 'invalid_config_or_runtime' })); clearTimeout(deadline); app.exit(1); });
