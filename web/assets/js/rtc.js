// WebRTC receive side: the bridge offers, we answer.

/** Resolve once ICE gathering finished (or after a short grace period). */
function waitForIce(pc, timeoutMs = 4000) {
  if (pc.iceGatheringState === "complete") return Promise.resolve();
  return new Promise((resolve) => {
    const done = () => {
      pc.removeEventListener("icegatheringstatechange", onChange);
      clearTimeout(timer);
      resolve();
    };
    const onChange = () => {
      if (pc.iceGatheringState === "complete") done();
    };
    const timer = setTimeout(done, timeoutMs);
    pc.addEventListener("icegatheringstatechange", onChange);
  });
}

/**
 * Ask the browser to decode as soon as packets arrive instead of building a
 * jitter buffer. Chromium honours both hints; others ignore them.
 */
function tuneReceivers(pc) {
  for (const receiver of pc.getReceivers()) {
    try {
      receiver.jitterBufferTarget = 0;
    } catch {
      /* Safari / Firefox */
    }
    try {
      receiver.playoutDelayHint = 0;
    } catch {
      /* ignore */
    }
  }
}

export async function answerOffer(offerSdp, { onTrack, onDataChannel, onConnectionState } = {}) {
  const pc = new RTCPeerConnection({
    iceServers: [],
    bundlePolicy: "max-bundle",
    rtcpMuxPolicy: "require",
  });

  pc.onconnectionstatechange = () => {
    onConnectionState?.(pc.connectionState);
  };

  pc.ontrack = (event) => {
    tuneReceivers(pc);
    onTrack?.(event.track, event.streams?.[0] || null);
  };

  pc.ondatachannel = (event) => {
    onDataChannel?.(event.channel);
  };

  await pc.setRemoteDescription({ type: "offer", sdp: offerSdp });
  const answer = await pc.createAnswer();
  await pc.setLocalDescription(answer);
  await waitForIce(pc);

  return { pc, sdp: pc.localDescription.sdp };
}

/** Bytes/packets counters straight from the browser's own RTP statistics. */
export async function readInboundStats(pc) {
  if (!pc || pc.connectionState === "closed") return null;
  let report;
  try {
    report = await pc.getStats();
  } catch {
    return null;
  }
  const out = { bytes: 0, packets: 0, framesDropped: 0, framesDecoded: 0, jitter: 0 };
  report.forEach((entry) => {
    if (entry.type !== "inbound-rtp" || entry.kind !== "video") return;
    out.bytes = entry.bytesReceived || 0;
    out.packets = entry.packetsReceived || 0;
    out.framesDropped = entry.framesDropped || 0;
    out.framesDecoded = entry.framesDecoded || 0;
    out.jitter = entry.jitter || 0;
  });
  return out;
}
