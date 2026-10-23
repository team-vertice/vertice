import "./MedidorDePing.css";
import { useChamada } from "@/stores/chamada";

/** Faixas de qualidade em milissegundos, do melhor para o pior. */
const FAIXAS = [
  { ate: 80, nome: "boa", rotulo: "conexão boa" },
  { ate: 200, nome: "media", rotulo: "conexão média" },
  { ate: Infinity, nome: "ruim", rotulo: "conexão ruim" },
] as const;

export function MedidorDePing() {
  const latencia = useChamada((estado) => estado.latencia);
  const situacao = useChamada((estado) => estado.situacao);

  if (latencia === null)
    return (
      <span
        className="ping ping--sem-medida"
        title="Ainda sem medida do tempo de resposta"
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
      title={`${faixa.rotulo} — ${latencia} ms até o servidor`}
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
