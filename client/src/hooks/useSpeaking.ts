import { useEffect, useState } from "react";
import { AUDIO } from "@/config";
import { SELF, forgetSpeaker, whoIsSpeaking } from "@/lib/audio/speech";
import { useAudio } from "@/stores/audio";
import { useCall } from "@/stores/call";

const same = (a: ReadonlySet<string>, b: ReadonlySet<string>) =>
  a.size === b.size && [...a].every((item) => b.has(item));

/**
 * Set of who is speaking, with "I" for the person themselves.
 *
 * Reading is continuous, but the state only changes when someone starts or stops reading.
 * talk: without this the entire room would render ten times per second for nothing.
 */
export function useSpeaking(): ReadonlySet<string> {
  const participantes = useCall((state) => state.participantes);
  const muted = useAudio((state) => state.muted);
  const [speaking, setSpeaking] = useState<ReadonlySet<string>>(new Set());

  useEffect(() => {
    const ids = participantes.map((person) => person.id);
    const read = () => {
      const now = whoIsSpeaking(ids, !muted);
      setSpeaking((previous) => (same(previous, now) ? previous : now));
    };
    const timer = window.setInterval(read, AUDIO.speechInterval);
    return () => clearInterval(timer);
  }, [participantes, muted]);

  useEffect(() => forgetSpeaker, []);

  return speaking;
}

export { SELF };
