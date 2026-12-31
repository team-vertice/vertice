import { AppActivityIcon } from "@/features/apps/AppActivityIcon";
import { CameraIcon } from "./camera";
import { MicIcon } from "./mic";
import { PhoneIcon } from "./phone";
import { ScreenIcon } from "./screen";

interface Props {
  participantId?: string;
  muted?: boolean;
  deafened?: boolean;
  sharing?: boolean;
  camera?: boolean;
}

/**
 * Status icons with the same drawings as the call buttons: one microphone, one
 * headset, one screen and one camera. Used by the stage card, the peeked room
 * and the room list so all of them stay equivalent.
 */
export function StatusIcons({
  participantId,
  muted,
  deafened,
  sharing,
  camera,
}: Props) {
  return (
    <>
      {sharing ? (
        <span className="status-icon status-icon-screen">
          <ScreenIcon sharing />
        </span>
      ) : null}
      {camera ? (
        <span className="status-icon status-icon-camera">
          <CameraIcon />
        </span>
      ) : null}
      {deafened ? (
        <span className="status-icon status-icon-audio">
          <PhoneIcon isMuted />
        </span>
      ) : muted ? (
        <span className="status-icon status-icon-audio">
          <MicIcon isMuted />
        </span>
      ) : null}
      {participantId ? (
        <AppActivityIcon participantId={participantId} />
      ) : null}
    </>
  );
}
