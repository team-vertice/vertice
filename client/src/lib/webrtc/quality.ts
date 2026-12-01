// Broadcast sending limits. Without them, the browser insists on sending more
// than the network can handle and the image freezes.
import { VIDEO } from "@/config";
import type { Quality } from "@/types/domain";
import {
  maxCameraBandwidth,
  type CameraQuality,
} from "./camera-quality";

export function maxBandwidth(quality: Quality): number {
  const base = VIDEO.bandwidthByHeight[quality.altura] ?? 4.5e6;
  return Math.round(
    base * (quality.fps >= 60 ? VIDEO.highFrameRateFactor : 1),
  );
}

export function videoConstraints(quality: Quality): MediaTrackConstraints {
  const constraints: MediaTrackConstraints = {
    frameRate: { max: quality.fps },
  };
  if (quality.altura) {
    constraints.height = { max: quality.altura };
    constraints.width = { max: Math.round((quality.altura * 16) / 9) };
  }
  return constraints;
}

async function adjust(
  sender: RTCRtpSender | undefined,
  values: Partial<RTCRtpEncodingParameters>,
): Promise<void> {
  if (!sender) return;
  try {
    const parameters = sender.getParameters();
    parameters.encodings = parameters.encodings?.length
      ? parameters.encodings
      : [{}];
    Object.assign(parameters.encodings[0]!, values);
    await sender.setParameters(parameters);
  } catch (failure) {
    console.warn("Could not apply the quality limit:", failure);
  }
}

/**
 * Enforces limits per connection. It needs to be redone for each new participant,
 * and again when the connection is ready: before that the browser sometimes
 * refuses setParameters.
 */
export async function applySendQuality(
  connection: RTCPeerConnection,
  quality: Quality,
  audioChannels: RTCRtpTransceiver[],
): Promise<void> {
  const video = connection
    .getSenders()
    .find((item) => item.track?.kind === "video");
  await adjust(video, {
    maxBitrate: maxBandwidth(quality),
    maxFramerate: quality.fps,
  });
  await adjust(audioChannels[1]?.sender, { maxBitrate: quality.audio });
}

/**
 * Same ceiling for the camera sender, which is the second video channel. The
 * screen keeps its own quality on the first one.
 */
export async function applyCameraQuality(
  connection: RTCPeerConnection,
  videoChannels: RTCRtpTransceiver[],
  quality: CameraQuality,
): Promise<void> {
  await adjust(videoChannels[1]?.sender, {
    maxBitrate: maxCameraBandwidth(quality),
    maxFramerate: quality.fps,
  });
}
