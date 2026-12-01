// Connections with participants.
//
// Rules that came from real bugs and need to survive:
// 1. Only those who offer create transceivers. Whoever responds uses those born from
// setRemoteDescription — creating your own left tracks on ghost
// transceivers and the other side received everything silent.
// 2. The direction is forced to sendrecv when attaching: whoever responds receives
// "recvonly" and without that the audio never comes out.
// 3. Crossed offers: whoever has the smallest ID gives in and rolls back; the other ignores it.
// 4. "disconnected" usually resolves itself; only "failed" (or insistence)
// triggers reset from ICE.
import type { WebRTCSignal } from "@/types/signaling";
import type { Quality, ChannelType } from "@/types/domain";
import { adjustAudioSdp } from "./sdp";
import { usableIceServers } from "./ice";
import {
  applyCameraQuality,
  applySendQuality,
} from "./quality";
import type { CameraQuality } from "./camera-quality";

export interface Peer {
  id: string;
  connection: RTCPeerConnection;
  remoteStream: MediaStream;
  /** Screen video only, so the camera cannot leak into the screen card. */
  screenStream: MediaStream;
  /** Video received from this person's camera (separate from the screen). */
  cameraStream: MediaStream;
  pendingCandidates: RTCIceCandidateInit[];
  offerer: boolean;
  dropTimer: number | null;
  warnedFailure: boolean;
}

export interface LocalTracks {
  microphone: MediaStreamTrack | null;
  streamSound: MediaStreamTrack | null;
  screen: MediaStreamTrack | null;
  camera: MediaStreamTrack | null;
}

/**
 * A track that is actually coming out, as the test scripts read it.
 */
export interface SentTrack {
  type: "microphone" | "screenSound" | "screen" | "camera";
  track: MediaStreamTrack | null;
  /**
 * Bits per second ceiling applied when sending, if applicable.
 */
  maxBitrate: number | null;
}

export interface PeerOptions {
  iceServers: () => RTCIceServer[];
  localTracks: () => LocalTracks;
  quality: () => Quality;
  /** Camera resolution/fps chosen for the second video channel. */
  cameraQuality: () => CameraQuality;
  sendSignal: (to: string, signal: WebRTCSignal) => void;
  myId: () => string | null;
  onRemoteAudio: (peerId: string, track: MediaStreamTrack, type: ChannelType) => void;
  onVideoChange: (peerId: string) => void;
  onCameraChange: (peerId: string) => void;
  onStateChange: (peerId: string, state: RTCPeerConnectionState) => void;
  /**
 * Is the peer a bot? Bots don't receive media: we don't send anything to them.
 */
  isBot: (peerId: string) => boolean;
  /** Presence says whether the peer has a camera on; the channel alone does not. */
  hasRemoteCamera?: (peerId: string) => boolean;
  onFailure: (peerId: string) => void;
}

/**
 * Direction of our m-lines with a pair.
 *
 * With people it is `sendrecv` (they speak and listen). With a **bot** it is `recvonly`: the person
 * continues listening to the radio/seeing the screen that the bot publishes, and the bot **doesn't**
 * receive a microphone, sound from the screen or anyone else's screen — not even if they ask
 * `sendrecv` on the offer, because whoever decides what comes out is our side.
 */
export const peerDirection = (isBot: boolean): RTCRtpTransceiverDirection =>
  isBot ? "recvonly" : "sendrecv";

export class PeerManager {
  private peers = new Map<string, Peer>();

  constructor(private options: PeerOptions) {}

  get(id: string): Peer | undefined {
    return this.peers.get(id);
  }

  list(): Peer[] {
    return [...this.peers.values()];
  }

  /**
 * What's coming out now, with bandwidth capping applied to each track.
 *
 * End-to-end itineraries need this to ensure quality and rate
 * sending, and the transceiver layout is fixed (audio 0 = microphone, audio 1
 * = broadcast sound, video 0 = screen): you can tell the type of each channel
 * without guessing from the track label. If there is more than one participant, the
 * first defines the set — local tracks are the same for everyone.
 */
  sentTracks(): SentTrack[] {
    const byType = new Map<SentTrack["type"], SentTrack>();
    const local = this.options.localTracks();
    for (const peer of this.peers.values()) {
      if (peer.connection.connectionState === "closed") continue;
      const audio = this.channelsOf(peer.connection, "audio");
      const video = this.channelsOf(peer.connection, "video");
      const channels: [SentTrack["type"], RTCRtpTransceiver | undefined][] = [
        ["microphone", audio[0]],
        ["screenSound", audio[1]],
        ["screen", video[0]],
        ["camera", video[1]],
      ];
      for (const [type, channel] of channels) {
        if (!channel || byType.has(type)) continue;
        // The channel is negotiated from the start; only report what is actually
        // being produced now. That keeps the E2E checks meaningful (a talker is
        // not "sending screen" just because the m-line exists).
        const active =
          type === "microphone"
            ? local.microphone
            : type === "screenSound"
              ? local.streamSound
              : type === "screen"
                ? local.screen
                : local.camera;
        if (!active) continue;
        byType.set(type, {
          type,
          track: channel.sender.track,
          maxBitrate: this.sendLimit(channel.sender),
        });
      }
    }
    return [...byType.values()];
  }

  /**
 * Channel labels negotiated with a participant, in the fixed layout.
 *
 * Tells you which channels exist (voice, broadcast, screen), whether they have a signal:
 * one channel can be negotiated and muted while the other side does not produce
 * anything. It's what scripts use to wait for the other side to appear.
 */
  receivedTracks(id: string): string[] {
    const peer = this.peers.get(id);
    if (!peer) return [];
    const audio = this.channelsOf(peer.connection, "audio");
    const video = this.channelsOf(peer.connection, "video");
    const channels: [string, RTCRtpTransceiver | undefined][] = [
      ["voice", audio[0]],
      ["stream", audio[1]],
      ["screen", video[0]],
      ["camera", video[1]],
    ];
    return channels
      .filter(([label, channel]) => {
        const track = channel?.receiver.track;
        if (!track || track.readyState === "ended") return false;
        // The camera transceiver exists from the first negotiation; the
        // presence is what says whether the other side is publishing a camera.
        if (label === "camera" && !this.options.hasRemoteCamera?.(id))
          return false;
        return true;
      })
      .map(([label]) => label);
  }

  /**
 * The ceiling applied to shipping; connection closed or missing parameter becomes null.
 */
  private sendLimit(sender: RTCRtpSender): number | null {
    try {
      return sender.getParameters().encodings?.[0]?.maxBitrate ?? null;
    } catch {
      return null;
    }
  }

  ensure(id: string, offerer: boolean): Peer {
    const existing = this.peers.get(id);
    if (existing) return existing;

    const connection = new RTCPeerConnection({
      iceServers: usableIceServers(this.options.iceServers()),
    });
    const peer: Peer = {
      id,
      connection,
      remoteStream: new MediaStream(),
      screenStream: new MediaStream(),
      cameraStream: new MediaStream(),
      pendingCandidates: [],
      offerer,
      dropTimer: null,
      warnedFailure: false,
    };
    this.peers.set(id, peer);

    connection.onicecandidate = ({ candidate }) => {
      if (candidate)
        this.options.sendSignal(id, {
          type: "candidate",
          candidate: candidate.toJSON(),
        });
    };

    connection.onconnectionstatechange = () => {
      const state = connection.connectionState;
      this.options.onStateChange(id, state);

      if (state === "connected") {
        if (peer.dropTimer) clearTimeout(peer.dropTimer);
        peer.warnedFailure = false;
        if (!this.options.isBot(id))
          void applySendQuality(
            connection,
            this.options.quality(),
            this.channelsOf(connection, "audio"),
          );
        return;
      }
      if (state === "disconnected") {
        if (peer.dropTimer) clearTimeout(peer.dropTimer);
        peer.dropTimer = window.setTimeout(() => {
          if (connection.connectionState === "disconnected") this.reconnect(peer);
        }, 6000);
        return;
      }
      if (state === "failed") this.reconnect(peer);
    };

    connection.ontrack = ({ track, transceiver }) => {
      if (!peer.remoteStream.getTracks().some((item) => item.id === track.id))
        peer.remoteStream.addTrack(track);

      if (track.kind === "audio") {
        // The order of the m-lines is fixed: voice, then broadcast sound.
        const channels = this.channelsOf(connection, "audio");
        const type: ChannelType =
          channels.indexOf(transceiver) === 1 ? "stream" : "voice";
        this.options.onRemoteAudio(id, track, type);
        return;
      }

      const cameras = this.channelsOf(connection, "video");
      const fromCamera = cameras.indexOf(transceiver) === 1;
      if (fromCamera) {
        if (!peer.cameraStream.getTracks().some((item) => item.id === track.id))
          peer.cameraStream.addTrack(track);
        const syncCamera = () => this.options.onCameraChange(id);
        track.addEventListener("unmute", syncCamera);
        track.addEventListener("mute", syncCamera);
        track.addEventListener("ended", () => {
          peer.cameraStream.removeTrack(track);
          syncCamera();
        });
        syncCamera();
        return;
      }
      if (!peer.screenStream.getTracks().some((item) => item.id === track.id))
        peer.screenStream.addTrack(track);
      const sync = () => this.options.onVideoChange(id);
      track.addEventListener("unmute", sync);
      track.addEventListener("mute", sync);
      track.addEventListener("ended", sync);
      sync();
    };

    if (offerer) void this.offer(peer);
    return peer;
  }

  remove(id: string): void {
    const peer = this.peers.get(id);
    if (!peer) return;
    if (peer.dropTimer) clearTimeout(peer.dropTimer);
    peer.connection.close();
    this.peers.delete(id);
  }

  removeAll(): void {
    for (const id of [...this.peers.keys()]) this.remove(id);
  }

  /**
 * Reapplies local tracks to all connections (mute, screen, etc.).
 */
  async updateTracks(): Promise<void> {
    for (const peer of this.peers.values()) await this.attachTracks(peer.connection, peer.id);
  }

  async handleSignal(from: string, signal: WebRTCSignal): Promise<void> {
    const peer = this.ensure(from, false);
    const connection = peer.connection;
    try {
      if (signal.type === "offer") {
        if (connection.signalingState !== "stable") {
          const polite = String(this.options.myId()) < String(from);
          if (!polite) return;
          await connection.setLocalDescription({ type: "rollback" });
        }
        await connection.setRemoteDescription(signal.description);
        await this.flushCandidates(peer);
        await this.attachTracks(connection, peer.id);
        const answer = await connection.createAnswer();
        answer.sdp = answer.sdp
          ? adjustAudioSdp(answer.sdp, this.options.quality().audio)
          : answer.sdp;
        await connection.setLocalDescription(answer);
        this.options.sendSignal(from, {
          type: "answer",
          description: connection.localDescription!,
        });
        return;
      }
      if (signal.type === "answer") {
        if (connection.signalingState !== "have-local-offer") return;
        await connection.setRemoteDescription(signal.description);
        await this.flushCandidates(peer);
        return;
      }
      if (connection.remoteDescription)
        await connection.addIceCandidate(signal.candidate);
      else peer.pendingCandidates.push(signal.candidate);
    } catch (failure) {
      console.error(`Signal ${signal.type} from ${from} rejected:`, failure);
    }
  }

  private async offer(peer: Peer): Promise<void> {
    const connection = peer.connection;
    this.ensureTransceivers(connection, peer.id);
    await this.attachTracks(connection, peer.id);
    const offer = await connection.createOffer();
    offer.sdp = offer.sdp
      ? adjustAudioSdp(offer.sdp, this.options.quality().audio)
      : offer.sdp;
    await connection.setLocalDescription(offer);
    this.options.sendSignal(peer.id, {
      type: "offer",
      description: connection.localDescription!,
    });
  }

  /**
 * Fixed layout: audio 0 = microphone, audio 1 = system sound,
 * video 0 = screen, video 1 = camera.
 */
  private ensureTransceivers(connection: RTCPeerConnection, peerId: string): void {
    if (connection.getTransceivers().length) return;
    const direction = peerDirection(this.options.isBot(peerId));
    connection.addTransceiver("audio", { direction });
    connection.addTransceiver("audio", { direction });
    connection.addTransceiver("video", { direction });
    // Fixed second video channel: camera. The first remains the screen.
    connection.addTransceiver("video", { direction });
  }

  private channelsOf(
    connection: RTCPeerConnection,
    kind: "audio" | "video",
  ): RTCRtpTransceiver[] {
    const all = connection
      .getTransceivers()
      .filter(
        (item) =>
          (item.receiver.track?.kind ?? item.sender.track?.kind) === kind,
      );
    // The associated ones (with mid) are those that are actually in the negotiation.
    const associated = all.filter((item) => item.mid !== null);
    return associated.length ? associated : all;
  }

  private async attachTracks(connection: RTCPeerConnection, peerId: string): Promise<void> {
    const receiveOnly = this.options.isBot(peerId);
    const { microphone, streamSound, screen, camera } = this.options.localTracks();
    const audio = this.channelsOf(connection, "audio");
    const video = this.channelsOf(connection, "video");
    await this.attach(audio[0], microphone, receiveOnly);
    await this.attach(audio[1], streamSound, receiveOnly);
    await this.attach(video[0], screen, receiveOnly);
    await this.attach(video[1], camera, receiveOnly);
    if (camera && !receiveOnly)
      await applyCameraQuality(
        connection,
        video,
        this.options.cameraQuality(),
      );
    if (screen && !receiveOnly)
      await applySendQuality(connection, this.options.quality(), audio);
  }

  private async attach(
    transceiver: RTCRtpTransceiver | undefined,
    track: MediaStreamTrack | null,
    receiveOnly = false,
  ): Promise<void> {
    if (!transceiver) return;
    const direction = peerDirection(receiveOnly);
    if (transceiver.direction !== direction) transceiver.direction = direction;
    // With a bot there is nothing to send: not even the track is attached (the browser
    // would refuse to send it anyway, but this way there is not even a candidate).
    await transceiver.sender.replaceTrack(receiveOnly ? null : (track ?? null));
  }

  private async flushCandidates(peer: Peer): Promise<void> {
    const pending = peer.pendingCandidates;
    peer.pendingCandidates = [];
    for (const candidate of pending)
      await peer.connection
        .addIceCandidate(candidate)
        .catch((error) => console.warn("ICE candidate discarded:", error));
  }

  private reconnect(peer: Peer): void {
    console.warn(`Connection to ${peer.id} dropped; retrying.`);
    try {
      peer.connection.restartIce();
    } catch {
      /*
 * browser without restartIce: the new offer resolves
 */
    }
    const attempt = () => void this.offer(peer).catch(() => undefined);
    // Whoever offered tries first; the other takes over if nothing happens.
    if (peer.offerer) attempt();
    else
      window.setTimeout(() => {
        if (peer.connection.connectionState !== "connected") attempt();
      }, 4000);

    if (!peer.warnedFailure && peer.connection.connectionState === "failed") {
      peer.warnedFailure = true;
      this.options.onFailure(peer.id);
    }
  }
}
