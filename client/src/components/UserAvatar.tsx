// Avatar with initials fallback and animated GIF driven by speech.
//
// The GIF is decoded into frames and drawn on a canvas: while the person is
// speaking it loops; when silence comes, it is reset to the first frame and
// frozen. A plain image is just an <img>.
import { useEffect, useRef, useState } from "react";
import { iniciais } from "@/lib/format";
import { enderecoHttpDoServidor } from "@/lib/signaling/client";

const COLORS = ["avatar-lime", "avatar-coral", "avatar-yellow"] as const;

interface Props {
  name: string;
  avatar?: string | null;
  avatarMime?: string | null;
  speaking?: boolean;
  /** Keep a GIF looping even when the person is not speaking (profile card). */
  loop?: boolean;
  colorIndex?: number;
  className?: string;
}

export function UserAvatar({
  name,
  avatar,
  avatarMime,
  speaking = false,
  loop = false,
  colorIndex = 0,
  className = "",
}: Props) {
  const src = avatar?.startsWith("/")
    ? `${enderecoHttpDoServidor()}${avatar}`
    : avatar;
  const gif =
    Boolean(src) &&
    (avatarMime === "image/gif" || /\.gif(?:$|\?)/i.test(src ?? ""));
  const [failed, setFailed] = useState(false);
  const color = COLORS[colorIndex % COLORS.length];

  if (!src || failed) {
    return (
      <span className={`avatar ${color} ${className}`} aria-hidden="true">
        {iniciais(name)}
      </span>
    );
  }

  return (
    <span
      className={`avatar avatar-photo ${color} ${className}`}
      aria-hidden="true"
    >
      {gif ? (
        <GifCanvas
          src={src}
          speaking={speaking}
          loop={loop}
          onFail={() => setFailed(true)}
        />
      ) : (
        <img src={src} alt="" loading="lazy" onError={() => setFailed(true)} />
      )}
    </span>
  );
}

interface Frame {
  bitmap: ImageBitmap;
  duration: number;
}

function GifCanvas({
  src,
  speaking,
  loop,
  onFail,
}: {
  src: string;
  speaking: boolean;
  loop: boolean;
  onFail: () => void;
}) {
  const canvas = useRef<HTMLCanvasElement>(null);
  const [frames, setFrames] = useState<Frame[]>([]);
  const [decodeFailed, setDecodeFailed] = useState(false);
  const supported = typeof globalThis.ImageDecoder !== "undefined";

  useEffect(() => {
    if (!supported) return;
    let cancelled = false;
    let decoder: ImageDecoder | null = null;
    const loaded: Frame[] = [];
    setDecodeFailed(false);
    void (async () => {
      try {
        const response = await fetch(src);
        if (!response.ok) throw new Error("avatar");
        const data = await response.arrayBuffer();
        const Decoder = globalThis.ImageDecoder;
        decoder = new Decoder({ data, type: "image/gif" });
        await decoder.completed;
        // `completed` only means the bytes arrived; the track metadata can
        // still be pending. Reading `selectedTrack` before this gives null,
        // count 0, and a permanently transparent canvas.
        await decoder.tracks.ready;
        const track = decoder.tracks.selectedTrack;
        const count = track?.frameCount ?? 0;
        // A GIF without a decodable frame is better shown by the browser's
        // own <img> fallback than by an invisible canvas.
        if (!track || count < 1) throw new Error("GIF without frames");
        for (let index = 0; index < count; index += 1) {
          const { image } = await decoder.decode({ frameIndex: index });
          const bitmap = await createImageBitmap(image);
          const info = (track as any)?.frameInfo?.(index);
          const duration = image.duration || info?.duration || 100_000;
          image.close();
          loaded.push({ bitmap, duration });
        }
        if (!cancelled) setFrames(loaded);
      } catch {
        if (!cancelled) setDecodeFailed(true);
      }
    })();
    return () => {
      cancelled = true;
      for (const frame of loaded) frame.bitmap.close();
      decoder?.close();
    };
    // `onFail` is stable enough for this effect; the URL is what matters.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [src, supported]);

  useEffect(() => {
    const element = canvas.current;
    if (!element || !frames.length) return;
    const context = element.getContext("2d");
    if (!context) return;
    let index = 0;
    let timer: ReturnType<typeof setTimeout> | null = null;
    const draw = (at: number) => {
      const frame = frames[at];
      if (!frame) return;
      context.clearRect(0, 0, element.width, element.height);
      context.drawImage(frame.bitmap, 0, 0, element.width, element.height);
    };
    const tick = () => {
      draw(index);
      const frame = frames[index]!;
      index = (index + 1) % frames.length;
      timer = setTimeout(tick, Math.max(30, frame.duration / 1000));
    };
    if (speaking || loop) tick();
    else draw(0);
    return () => {
      if (timer) clearTimeout(timer);
    };
  }, [frames, speaking, loop]);

  if (!supported || decodeFailed)
    return (
      <img
        src={src}
        alt=""
        loading="lazy"
        onError={onFail}
      />
    );
  return <canvas ref={canvas} width={96} height={96} />;
}
