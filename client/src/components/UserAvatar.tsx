// Avatar with initials fallback and animated GIF driven by speech.
//
// The GIF is decoded into frames and drawn on a canvas: while the person is
// speaking it loops; when silence comes, it is reset to the first frame and
// frozen. A plain image is just an <img>.
import { useEffect, useRef, useState } from "react";
import { initials } from "@/lib/format";
import { serverHttpAddress } from "@/lib/signaling/client";

const COLORS = ["avatar-lime", "avatar-coral", "avatar-yellow"] as const;

interface Props {
  name: string;
  avatar?: string | null;
  avatarMime?: string | null;
  speaking?: boolean;
  /** Opt-in escape hatch for a decorative GIF that should always loop. */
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
    ? `${serverHttpAddress()}${avatar}`
    : avatar;
  const gif =
    Boolean(src) &&
    (avatarMime === "image/gif" || /\.gif(?:$|\?)/i.test(src ?? ""));
  const [failed, setFailed] = useState(false);
  const color = COLORS[colorIndex % COLORS.length];

  if (!src || failed) {
    return (
      <span className={`avatar ${color} ${className}`} aria-hidden="true">
        {initials(name)}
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
          fallback={initials(name)}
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
  fallback,
  onFail,
}: {
  src: string;
  speaking: boolean;
  loop: boolean;
  fallback: string;
  onFail: () => void;
}) {
  const canvas = useRef<HTMLCanvasElement>(null);
  const posterCanvas = useRef<HTMLCanvasElement>(null);
  const [frames, setFrames] = useState<Frame[]>([]);
  const [poster, setPoster] = useState<ImageBitmap | null>(null);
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

  // Without ImageDecoder (or when a GIF fails to decode) the old fallback was
  // an <img>, which loops forever and ignores `speaking`. Decode the first
  // frame to a bitmap so the silent state can stay frozen; the <img> is only
  // mounted while the person is actually talking.
  useEffect(() => {
    if (supported && !decodeFailed) return;
    let cancelled = false;
    let bitmap: ImageBitmap | null = null;
    void (async () => {
      try {
        const response = await fetch(src);
        if (!response.ok) throw new Error("avatar");
        const blob = await response.blob();
        bitmap = await createImageBitmap(blob);
        if (cancelled) bitmap.close();
        else setPoster(bitmap);
      } catch {
        /* keep the initials fallback */
      }
    })();
    return () => {
      cancelled = true;
      setPoster(null);
      if (bitmap) bitmap.close();
    };
  }, [src, supported, decodeFailed]);

  useEffect(() => {
    if (!poster || speaking || loop) return;
    const element = posterCanvas.current;
    if (!element) return;
    const context = element.getContext("2d");
    if (!context) return;
    context.clearRect(0, 0, element.width, element.height);
    context.drawImage(poster, 0, 0, element.width, element.height);
  }, [poster, speaking, loop]);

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

  if (!supported || decodeFailed) {
    if (speaking || loop)
      return (
        <img
          src={src}
          alt=""
          loading="lazy"
          onError={onFail}
        />
      );
    if (poster)
      return <canvas ref={posterCanvas} width={96} height={96} />;
    return <span className="avatar__fallback">{fallback}</span>;
  }
  return <canvas ref={canvas} width={96} height={96} />;
}
