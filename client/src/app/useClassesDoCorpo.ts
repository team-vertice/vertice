import { useEffect } from "react";
import { useChamada } from "@/stores/chamada";
import { useChat } from "@/stores/chat";
import { useTransmissao } from "@/stores/transmissao";

/**
 * The stage layout is governed by classes in the <body>: this is how the sheet
 * style knows how to shrink the list of participants, stretch the video and hide the
 * header depending on the mode. The state continues to decide; this effect
 * it just translates.
 */
export function useClassesDoCorpo(): void {
  const naSala = useChamada((estado) => Boolean(estado.sala));
  const modo = useTransmissao((estado) => estado.modo);
  // The local preview counts as on-stage video: it is what appears when you
  // shares and no one else is transmitting.
  const transmissoes = useTransmissao((estado) => estado.transmissoes.length);
  const compartilhando = useTransmissao((estado) => estado.compartilhando);
  const temTransmissao = transmissoes > 0 || compartilhando;
  // Highlighted, the chat is in another window: here there is no drawer to push the
  // room. Outside of a call it also pushes — reading a room's chat shows the
  // room in the center, and the drawer cannot cover what is being read.
  const chatAberto = useChat((estado) => estado.aberto && !estado.destacado);
  const ladoDoChat = useChat((estado) => estado.lado);

  useEffect(() => {
    document.body.classList.toggle("in-room", naSala);
  }, [naSala]);

  useEffect(() => {
    document.body.classList.toggle("tem-transmissao", temTransmissao);
  }, [temTransmissao]);

  // The chat drawer pushes the room instead of covering it: the chat controls
  // call (mic, hang out) cannot disappear while chatting via text.
  useEffect(() => {
    document.body.classList.toggle("chat-aberto", chatAberto);
    for (const lado of ["esquerda", "direita", "topo", "baixo"])
      document.body.classList.toggle(`chat-lado-${lado}`, chatAberto && ladoDoChat === lado);
  }, [chatAberto, ladoDoChat]);

  useEffect(() => {
    document.body.classList.remove("view-grade", "view-destaque", "view-transmissao");
    document.body.classList.add(`view-${modo}`);
  }, [modo]);

  useEffect(() => {
    const sincronizar = () =>
      document.body.classList.toggle(
        "em-tela-cheia",
        Boolean(document.fullscreenElement),
      );
    document.addEventListener("fullscreenchange", sincronizar);
    return () => document.removeEventListener("fullscreenchange", sincronizar);
  }, []);
}
