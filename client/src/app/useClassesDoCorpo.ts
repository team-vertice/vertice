import { useEffect } from "react";
import { useChamada } from "@/stores/chamada";
import { useChat } from "@/stores/chat";
import { useTransmissao } from "@/stores/transmissao";

/**
 * O layout do palco é governado por classes no <body>: é assim que a folha de
 * estilo sabe encolher a lista de participantes, esticar o vídeo e esconder o
 * cabeçalho conforme o modo. Quem decide continua sendo o estado; este efeito
 * só traduz.
 */
export function useClassesDoCorpo(): void {
  const naSala = useChamada((estado) => Boolean(estado.sala));
  const modo = useTransmissao((estado) => estado.modo);
  // A prévia local conta como vídeo no palco: é ela que aparece quando você
  // compartilha e mais ninguém está transmitindo.
  const transmissoes = useTransmissao((estado) => estado.transmissoes.length);
  const compartilhando = useTransmissao((estado) => estado.compartilhando);
  const temTransmissao = transmissoes > 0 || compartilhando;
  // Destacado, o chat está noutra janela: aqui não há gaveta para empurrar a
  // sala. Fora de uma chamada também empurra — ler o chat de uma sala mostra a
  // sala no centro, e a gaveta não pode cobrir o que está sendo lido.
  const chatAberto = useChat((estado) => estado.aberto && !estado.destacado);
  const ladoDoChat = useChat((estado) => estado.lado);

  useEffect(() => {
    document.body.classList.toggle("in-room", naSala);
  }, [naSala]);

  useEffect(() => {
    document.body.classList.toggle("tem-transmissao", temTransmissao);
  }, [temTransmissao]);

  // A gaveta do chat empurra a sala em vez de cobri-la: os controles da
  // chamada (microfone, sair) não podem sumir enquanto se conversa por texto.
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
