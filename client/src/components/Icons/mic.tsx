import { FiMic, FiMicOff } from "react-icons/fi";
interface MicIconProps {
  isMuted: boolean;
}

export function MicIcon({ isMuted }: MicIconProps) {
  return isMuted ? <FiMicOff /> : <FiMic />;
}
