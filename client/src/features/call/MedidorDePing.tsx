import "./MedidorDePing.css";
import { useTranslation } from "react-i18next";
import { useChamada } from "@/stores/chamada";

/** Faixas de qualidade em milissegundos, do melhor para o pior. */
const FAIXAS = [
  { ate: 80, nome: "boa", rotuloKey: "ping.good" },
  { ate: 200, nome: "media", rotuloKey: "ping.medium" },
  { ate: Infinity, nome: "ruim", rotuloKey: "ping.bad" },
] as const;

export function MedidorDePing() {
  const { t } = useTranslation();
  const latencia = useChamada((estado) => estado.latencia);
  const situacao = useChamada((estado) => estado.situacao);

  if (latencia === null)
    return (
      <span
        className="ping ping--sem-medida"
        title={t("ping.noMeasure")}
        data-testid="ping"
      >
        <i />
        --
      </span>
    );

  const faixa = FAIXAS.find((item) => latencia <= item.ate) ?? FAIXAS[2];
  const desatualizada = situacao !== "conectado";

  return (
    <span
      className={`ping ping--${faixa.nome} ${desatualizada ? "is-parada" : ""}`}
      title={t("ping.detail", {
        quality: t(faixa.rotuloKey),
        ms: latencia,
      })}
      data-testid="ping"
      data-ms={latencia}
      data-qualidade={faixa.nome}
    >
      <i />
      {/* Na mesma máquina a volta é mais rápida que um milissegundo; "0 ms"
          pareceria medida quebrada. */}
      {latencia < 1 ? "<1 ms" : `${latencia} ms`}
    </span>
  );
}
