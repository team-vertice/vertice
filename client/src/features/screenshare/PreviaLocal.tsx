import "./PreviaLocal.css";
import { useEffect, useRef } from "react";
import { useTranslation } from "react-i18next";
import { useJanelaEmFoco } from "@/hooks/useJanelaEmFoco";
import { fluxoDaMinhaTela } from "@/lib/runtime";
import { useTransmissao } from "@/stores/transmissao";

/**
 * Prévia do que você está compartilhando.
 *
 * A imagem só roda com o app em foco: fora dele ninguém está olhando, e decodar
 * a própria tela custaria quadros à transmissão. Em foco, compartilhando esta
 * mesma tela, a prévia se mostra dentro de si — é o espelho esperado, e é o
 * preço de poder conferir o que está indo.
 *
 * Sempre sem som: é o áudio que você mesmo está mandando.
 */
export function PreviaLocal() {
  const { t } = useTranslation();
  const compartilhando = useTransmissao((estado) => estado.compartilhando);
  const emFoco = useJanelaEmFoco();
  const video = useRef<HTMLVideoElement>(null);

  useEffect(() => {
    const elemento = video.current;
    if (!elemento) return;
    if (!emFoco) {
      elemento.pause();
      return;
    }
    const fluxo = fluxoDaMinhaTela();
    if (elemento.srcObject !== fluxo) elemento.srcObject = fluxo;
    // play() nem sempre devolve promessa; encapsular evita estourar quando ela
    // não vem.
    void Promise.resolve(elemento.play()).catch(() => {
      /* sem gesto do usuário ainda: o próximo clique resolve */
    });
  }, [emFoco, compartilhando]);

  if (!compartilhando) return null;

  return (
    <article
      className="remote-media-card is-previa"
      data-testid="previa-local"
      aria-label={t("call.screenshare.previewAria")}
    >
      <video ref={video} autoPlay playsInline muted />
      {!emFoco && (
        <p className="previa-pausada" data-testid="previa-pausada">
          {t("call.screenshare.paused")}
        </p>
      )}
      <div className="media-bar">
        <span className="media-name">
          {t("call.screenshare.youAreSharing")}
        </span>
      </div>
    </article>
  );
}
