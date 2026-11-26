import { useEffect } from "react";
import { useCall } from "@/stores/call";
import { CHAT_SIDE_CLASS, useChat } from "@/stores/chat";
import { useStreaming } from "@/stores/streaming";

/**
 * The stage layout is governed by classes in the <body>: this is how the sheet
 * style knows how to shrink the list of participants, stretch the video and hide the
 * header depending on the mode. The state continues to decide; this effect
 * only translates it.
 */
export function useBodyClasses(): void {
  const inRoom = useCall((state) => Boolean(state.room));
  const mode = useStreaming((state) => state.mode);
  // The local preview counts as on-stage video: it is what appears when you
  // share and no one else is transmitting.
  const streams = useStreaming((state) => state.streams.length);
  const sharing = useStreaming((state) => state.sharing);
  const hasStream = streams > 0 || sharing;
  // Detached, the chat is in another window: here there is no drawer to push the
  // room. Outside of a call it also pushes — reading a room's chat shows the
  // room in the center, and the drawer cannot cover what is being read.
  const chatOpen = useChat((state) => state.open && !state.detached);
  const chatSide = useChat((state) => state.lado);

  useEffect(() => {
    document.body.classList.toggle("in-room", inRoom);
  }, [inRoom]);

  useEffect(() => {
    document.body.classList.toggle("has-stream", hasStream);
  }, [hasStream]);

  // The chat drawer pushes the room instead of covering it: the chat controls
  // call (mic, hang out) cannot disappear while chatting via text.
  useEffect(() => {
    document.body.classList.toggle("chat-open", chatOpen);
    for (const [side, name] of Object.entries(CHAT_SIDE_CLASS))
      document.body.classList.toggle(`chat-side-${name}`, chatOpen && chatSide === side);
  }, [chatOpen, chatSide]);

  useEffect(() => {
    document.body.classList.remove("view-grid", "view-spotlight", "view-stream");
    document.body.classList.add(`view-${mode}`);
  }, [mode]);

  useEffect(() => {
    const sync = () =>
      document.body.classList.toggle(
        "fullscreen",
        Boolean(document.fullscreenElement),
      );
    document.addEventListener("fullscreenchange", sync);
    return () => document.removeEventListener("fullscreenchange", sync);
  }, []);

  // Compact layout: portrait phones and short/landscape screens. The drawer and
  // the top bar are driven by this class, not by scattered width breakpoints.
  useEffect(() => {
    const media = window.matchMedia(
      "(max-width: 860px), (max-height: 560px) and (max-width: 1000px)",
    );
    const sync = () =>
      document.body.classList.toggle("layout-mobile", media.matches);
    sync();
    media.addEventListener("change", sync);
    return () => media.removeEventListener("change", sync);
  }, []);
}
