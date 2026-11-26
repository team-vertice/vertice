import { useEffect, useState } from "react";
import { microphoneLevel } from "@/lib/runtime";

/**
 * Reads the level per animation frame: it is continuous measurement, not store status.
 */
export function useMicrophoneLevel(active: boolean): number {
  const [level, setLevel] = useState(0);

  useEffect(() => {
    if (!active) return;
    let request = 0;
    const measure = () => {
      setLevel(microphoneLevel());
      request = requestAnimationFrame(measure);
    };
    request = requestAnimationFrame(measure);
    return () => cancelAnimationFrame(request);
  }, [active]);

  return level;
}
