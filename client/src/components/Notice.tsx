import "./Notice.css";
import { useEffect } from "react";

interface Props {
  message: string | null;
  onExpire: () => void;
  duration?: number;
}

export function Notice({ message, onExpire, duration = 6000 }: Props) {
  useEffect(() => {
    if (!message) return;
    const id = setTimeout(onExpire, duration);
    return () => clearTimeout(id);
  }, [message, duration, onExpire]);

  if (!message) return null;
  // The class is `toast` because that is where the style of this box on the sheet comes from
  // main: with another name, the warning appeared as loose text at the end of the page.
  return (
    <div
      className="toast visible"
      role="status"
      aria-live="polite"
      data-testid="notice"
    >
      {message}
    </div>
  );
}
