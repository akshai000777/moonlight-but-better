// What to tell the user when the video path never opens.
//
// Split out of app.js so the wording is testable: this text is the only thing
// a user on a phone sees when UDP is blocked, and "something went wrong" costs
// them an evening. Everything here is pure - no DOM, no globals.

/**
 * @param {{ice?: string, connection?: string, transport?: string, secure?: boolean, tailscale?: boolean}} facts
 * @returns {{title: string, detail: string, note: string}}
 */
export function describeMediaFailure(facts = {}) {
  const ice = facts.ice || "unknown";
  const connection = facts.connection || "unknown";
  const secure = facts.secure !== false;

  // ICE never completed: the browser could not reach the bridge's media ports.
  // Signalling is TCP on 8770, media is UDP on whatever the bridge gathered, so
  // the two can disagree - which is precisely the failure that looks like
  // "connected but no picture".
  if (ice === "checking" || ice === "new" || ice === "unknown") {
    return {
      title: "The video path never opened",
      detail: `ICE stayed "${ice}" (connection: ${connection}). The page reached the bridge, so signalling works; the video did not.`,
      note:
        "Windows Firewall must allow UDP for the bridge, not just TCP 8770. " +
        "On the PC, in the bridge folder: .\\node.exe bridge\\bin\\moonlight-web.js --doctor --fix — or allow " +
        "the bridge under " +
        "Windows Security → Firewall → Allow an app. If you are using Tailscale, check both " +
        "devices are online in the same tailnet.",
    };
  }

  if (ice === "failed") {
    return {
      title: "The bridge refused the video connection",
      detail: `ICE failed (connection: ${connection}). Nothing on this network path accepted the media ports.`,
      note:
        "Check the bridge console for \"peer state: failed\". A second firewall, a VPN split tunnel " +
        "or a router that blocks client-to-client traffic on the Wi-Fi will all do this.",
    };
  }

  if (connection === "connected") {
    // Connected but no picture: the track never made it into the page.
    return {
      title: "Connected, but no picture arrived",
      detail: "The peer connection came up and the browser still has no video track.",
      note: secure
        ? "Reload the page once. If it repeats, the bridge console will show how many RTP packets it sent - zero means the encoder never started."
        : "iOS needs an https page (or localhost) for some WebRTC features. Reload over https and try again.",
    };
  }

  return {
    title: "The video path did not come up",
    detail: `ICE: ${ice}, connection: ${connection}.`,
    note: "Reload and try again. If it repeats, copy the bridge console output - it names the failing stage.",
  };
}

/**
 * Should the "Negotiating video…" overlay be on screen?
 *
 * Driven by evidence, not by a state string. `RTCPeerConnection.connectionState`
 * is the field that is supposed to answer this, and on the phone that reported
 * "connected" on the bridge while the page still believed it was negotiating -
 * media was arriving at 15 Mbps behind the overlay. Anything that proves the
 * path is up hides it: ICE connected, a delivered track, or bytes on the wire.
 *
 * @param {{ice?: string, connection?: string, bytesReceived?: number, trackReceived?: boolean}} facts
 */
export function shouldShowVeil(facts = {}) {
  const { ice, connection, bytesReceived = 0, trackReceived = false } = facts;
  if (bytesReceived > 0) return false;
  if (trackReceived) return false;
  if (ice === "connected" || ice === "completed") return false;
  if (connection === "connected") return false;
  return true;
}

/** One line for the HUD: what the media path is doing right now. */
export function describeMediaState({ ice, connection } = {}) {
  if (connection === "connected" && (ice === "connected" || ice === "completed")) return "live";
  if (connection === "failed" || ice === "failed") return "failed";
  if (connection === "connecting" || ice === "checking") return "negotiating";
  return "idle";
}
