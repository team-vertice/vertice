import { useEffect, useState } from "react";
import { useTranslation } from "react-i18next";

export interface Dispositivo {
  id: string;
  nome: string;
}

interface Dispositivos {
  microfones: Dispositivo[];
  saidas: Dispositivo[];
}

// O Chromium lista "default" e, no Windows, "communications" como se fossem
// aparelhos: são apelidos de um dos reais, e o painel já tem "Padrão do sistema".
const APELIDOS = new Set(["default", "communications"]);
// Aparelhos virtuais que o próprio Vértice cria para capturar o som do PC
// (desktop/system-audio.js). Escolhido como microfone, transmitiria o áudio do
// sistema no lugar da voz.
const DO_VERTICE = /^Vertice-/;

function separar(
  aparelhos: MediaDeviceInfo[],
  tipo: MediaDeviceKind,
  rotulo: string,
): Dispositivo[] {
  return aparelhos
    .filter(
      (aparelho) =>
        aparelho.kind === tipo &&
        !APELIDOS.has(aparelho.deviceId) &&
        !DO_VERTICE.test(aparelho.label),
    )
    .map((aparelho, indice) => ({
      id: aparelho.deviceId,
      // Sem permissão de microfone ainda, o navegador esconde os nomes.
      nome: aparelho.label || `${rotulo} ${indice + 1}`,
    }));
}

/** Microfones e saídas de som, atualizados quando algo é plugado ou tirado. */
export function useDispositivos(ativo: boolean): Dispositivos {
  const { t } = useTranslation();
  const [dispositivos, setDispositivos] = useState<Dispositivos>({
    microfones: [],
    saidas: [],
  });

  useEffect(() => {
    const midia = navigator.mediaDevices;
    if (!ativo || !midia?.enumerateDevices) return;
    let vivo = true;
    const listar = async () => {
      try {
        const aparelhos = await midia.enumerateDevices();
        if (!vivo) return;
        setDispositivos({
          microfones: separar(
            aparelhos,
            "audioinput",
            t("audio.panel.microphone"),
          ),
          saidas: separar(aparelhos, "audiooutput", t("audio.panel.output")),
        });
      } catch {
        /* sem acesso à lista: fica só o padrão do sistema */
      }
    };
    void listar();
    midia.addEventListener("devicechange", listar);
    return () => {
      vivo = false;
      midia.removeEventListener("devicechange", listar);
    };
  }, [ativo, t]);

  return dispositivos;
}
