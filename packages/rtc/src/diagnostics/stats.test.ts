import { describe, expect, it } from "vitest";
import type { StatsReportLike } from "../connection-path";
import { summarizePeerStats } from "./stats";

function reports(...values: Array<Record<string, unknown>>): StatsReportLike {
  return new Map(values.map((value, index) => [String(value.id ?? index), value])) as unknown as StatsReportLike;
}

describe("summarizePeerStats", () => {
  it("separates source rate from encoded rate and derives per-frame processing from one interval", () => {
    const source={id:'source',type:'media-source',kind:'video',trackIdentifier:'screen',width:1920,height:1080,framesPerSecond:59};
    const first={id:'out',type:'outbound-rtp',kind:'video',mediaSourceId:'source',bytesSent:1000,timestamp:1000,framesEncoded:30,totalEncodeTime:.3,packetsSent:100,totalPacketSendDelay:.1};
    const previous=summarizePeerStats(reports(source,first),undefined,[]);
    const next=summarizePeerStats(reports(source,{...first,bytesSent:3000,timestamp:2000,framesEncoded:80,totalEncodeTime:.8,packetsSent:200,totalPacketSendDelay:.3}),previous.outboundSample,[]);
    expect(next.videoStreams[0]).toMatchObject({sourceWidth:1920,sourceHeight:1080,sourceFps:59,measuredFps:50,sampleDurationMs:1000,encodeTimeMs:10,packetSendDelayMs:2,sampledAt:2000});
    expect(next.videoStreams[0]?.decodeTimeMs).toBeUndefined();
  });
  it("measures decode, jitter-buffer and packet loss deltas rather than lifetime averages", () => {
    const first={id:'in',type:'inbound-rtp',kind:'video',bytesReceived:1000,timestamp:1000,framesDecoded:20,totalDecodeTime:.2,jitterBufferDelay:1,jitterBufferEmittedCount:20,packetsLost:20,packetsReceived:80};
    const previous=summarizePeerStats(reports(first),undefined,[]);
    const next=summarizePeerStats(reports({...first,timestamp:2000,bytesReceived:9000,framesDecoded:60,totalDecodeTime:.4,jitterBufferDelay:1.8,jitterBufferEmittedCount:60,packetsLost:21,packetsReceived:179}),previous.outboundSample,[]);
    expect(next.videoStreams[0]).toMatchObject({measuredFps:40,decodeTimeMs:5,jitterBufferDelayMs:20,intervalPacketsLost:1,intervalPacketLossPercent:1});
    expect(next.videoStreams[0]?.encodeTimeMs).toBeUndefined();
  });
  it("reports unavailable on first sample or reset and distinguishes a valid zero frame interval", () => {
    const first={id:'in',type:'inbound-rtp',kind:'video',bytesReceived:1000,timestamp:1000,framesDecoded:20,framesReceived:20,totalDecodeTime:.2};
    const previous=summarizePeerStats(reports(first),undefined,[]);
    expect(previous.videoStreams[0]?.measuredFps).toBeUndefined();
    const stopped=summarizePeerStats(reports({...first,timestamp:2000,framesReceived:30}),previous.outboundSample,[]);
    expect(stopped.videoStreams[0]?.measuredFps).toBe(0);
    expect(stopped.videoStreams[0]?.decodeTimeMs).toBeUndefined();
    expect(stopped.videoStreams[0]?.framesReceivedDelta).toBe(10);
    const reset=summarizePeerStats(reports({...first,timestamp:2000,framesDecoded:2,totalDecodeTime:.01,bytesReceived:100}),previous.outboundSample,[]);
    expect(reset.videoStreams[0]?.measuredFps).toBeUndefined();
    expect(reset.videoStreams[0]?.decodeTimeMs).toBeUndefined();
  });
  it("keeps each video counter with its RTP stream when report order changes", () => {
    const source = { id: "source", type: "media-source", trackIdentifier: "screen" };
    const codec = { id: "codec", type: "codec", mimeType: "video/VP9" };
    const a = { id: "a", type: "outbound-rtp", kind: "video", mediaSourceId: "source", codecId: "codec", bytesSent: 1000, timestamp: 100 };
    const b = { id: "b", type: "inbound-rtp", kind: "video", trackIdentifier: "camera", bytesReceived: 9000, timestamp: 100 };
    const first = summarizePeerStats(reports(source, codec, a, b), undefined, []);
    const next = summarizePeerStats(reports(source, codec, { ...b, bytesReceived: 11000, timestamp: 1100 }, { ...a, bytesSent: 2000, timestamp: 1100 }), first.outboundSample, []);
    expect(next.videoStreams).toMatchObject([
      { direction: "inbound", trackIdentifier: "camera", bitrateKbps: 16 },
      { direction: "outbound", trackIdentifier: "screen", codec: "video/VP9", bitrateKbps: 8 },
    ]);
    expect(next.videoStreams[0]?.fps).toBeUndefined();
  });
  it("calculates packet loss percentage across inbound reports", () => {
    const result = summarizePeerStats(reports(
      { id: "audio", type: "inbound-rtp", kind: "audio", packetsLost: 5, packetsReceived: 45 },
      { id: "video", type: "inbound-rtp", kind: "video", packetsLost: 5, packetsReceived: 45 },
    ), undefined, []);

    expect(result.packetsLost).toBe(10);
    expect(result.packetLossPercent).toBe(10);
  });

  it("normalizes Chromium negative packet-loss corrections instead of reporting a negative percentage", () => {
    const result = summarizePeerStats(reports(
      { id: "audio", type: "inbound-rtp", kind: "audio", packetsLost: -2, packetsReceived: 50 },
    ), undefined, []);

    expect(result.packetsLost).toBe(0);
    expect(result.packetLossPercent).toBe(0);
  });
});
