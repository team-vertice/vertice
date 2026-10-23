import "./PainelDeEfeitos.css";
import "@/components/Painel.css";
import { useEffect, useRef, useState } from "react";
import { usePainelFlutuante } from "@/hooks/usePainelFlutuante";
import { abrirMicrofone } from "@/lib/audio/gravacaoDoMicrofone";
import { comecarGravacao, type Gravacao } from "@/lib/chat/gravador";
import {
  ajustarImagem,
  decodificar,
  DURACAO_MAXIMA_S,
  recortar,
  TAMANHO_MAXIMO,
  tocarTrecho,
  trechoInicial,
  type Trecho,
} from "@/lib/efeitos/audio";
import { criarEfeito, removerEfeito, tocarEfeito } from "@/lib/efeitos/cliente";
import { useChamada } from "@/stores/chamada";
import { useAudio } from "@/stores/audio";
import { useEfeitos } from "@/stores/efeitos";
import { EditorDeTrecho } from "./EditorDeTrecho";
import { IconeDoEfeito } from "./IconeDoEfeito";

interface Props {
  /** Retângulo do botão que abriu o painel; nulo quando ele está fechado. */
  ancora: DOMRect | null;
  aoFechar: () => void;
}

const SUGESTOES = [
  "🔊",
  "👏",
  "😂",
  "🎺",
  "💥",
  "🔔",
  "😱",
  "🎉",
  "👀",
  "💀",
  "🥁",
  "❤️",
];

function Novo({ aoVoltar }: { aoVoltar: () => void }) {
  const [icone, setIcone] = useState<string>("🔊");
  const [texto, setTexto] = useState("");
  // O áudio escolhido inteiro; o que vai para o servidor é só o trecho.
  const [original, setOriginal] = useState<Blob | null>(null);
  const [buffer, setBuffer] = useState<AudioBuffer | null>(null);
  const [trecho, setTrecho] = useState<Trecho | null>(null);
  const [ouvindo, setOuvindo] = useState(false);
  const parar = useRef<(() => void) | null>(null);
  const [gravando, setGravando] = useState<Gravacao | null>(null);
  const [restante, setRestante] = useState(DURACAO_MAXIMA_S);
  const [ocupado, setOcupado] = useState(false);
  const [erro, setErro] = useState<string | null>(null);
  const emCurso = useRef<Gravacao | null>(null);

  // Fechar o painel no meio de uma gravação não pode deixar o microfone aceso.
  useEffect(
    () => () => {
      emCurso.current?.cancelar();
      parar.current?.();
    },
    [],
  );

  function esquecerAudio() {
    parar.current?.();
    setOriginal(null);
    setBuffer(null);
    setTrecho(null);
  }

  async function usarAudio(blob: Blob) {
    esquecerAudio();
    try {
      const decodificado = await decodificar(blob);
      setOriginal(blob);
      setBuffer(decodificado);
      setTrecho(trechoInicial(decodificado.duration));
    } catch {
      setErro("Não consegui ler esse áudio.");
    }
  }

  function ouvir() {
    if (ouvindo) return parar.current?.();
    if (!buffer || !trecho) return;
    setOuvindo(true);
    parar.current = tocarTrecho(buffer, trecho, () => setOuvindo(false));
  }

  async function terminar(gravacao: Gravacao) {
    if (emCurso.current !== gravacao) return;
    emCurso.current = null;
    setGravando(null);
    await usarAudio(await gravacao.parar());
  }

  async function gravar() {
    setErro(null);
    try {
      const gravacao = await comecarGravacao(abrirMicrofone);
      emCurso.current = gravacao;
      setGravando(gravacao);
      esquecerAudio();
      setRestante(DURACAO_MAXIMA_S);
      const inicio = Date.now();
      const relogio = window.setInterval(() => {
        const falta =
          DURACAO_MAXIMA_S - Math.floor((Date.now() - inicio) / 1000);
        setRestante(Math.max(0, falta));
        // Passou dos 10 s ou foi parado por outro caminho: encerra sozinho.
        if (falta <= 0 || emCurso.current !== gravacao) {
          clearInterval(relogio);
          void terminar(gravacao);
        }
      }, 200);
    } catch {
      setErro("Não consegui abrir o microfone para gravar.");
    }
  }

  async function escolherImagem(arquivo: File | undefined) {
    if (!arquivo) return;
    setErro(null);
    try {
      setIcone(await ajustarImagem(arquivo));
    } catch {
      setErro("Não consegui ler essa imagem.");
    }
  }

  async function escolherArquivo(arquivo: File | undefined) {
    if (!arquivo) return;
    setErro(null);
    await usarAudio(arquivo);
  }

  async function salvar() {
    if (!original || !buffer || !trecho || !texto.trim() || !icone.trim())
      return;
    setOcupado(true);
    // Áudio inteiro que já cabe segue como está; senão, só o trecho, em WAV.
    const inteiro = trecho.inicio < 0.01 && trecho.fim > buffer.duration - 0.01;
    const audio =
      inteiro &&
      original.type.startsWith("audio/") &&
      original.size <= TAMANHO_MAXIMO
        ? original
        : await recortar(buffer, trecho);
    const motivo = await criarEfeito(audio, texto.trim(), icone.trim());
    setOcupado(false);
    if (motivo) setErro(motivo);
    else aoVoltar();
  }

  const pronto =
    Boolean(trecho) && texto.trim() !== "" && icone.trim() !== "" && !ocupado;
  const comImagem = icone.startsWith("data:image/");

  return (
    <div className="efeitos-novo" data-testid="efeitos-novo">
      <div className="efeitos-campo">
        <span className="efeitos-rotulo">Ícone</span>
        <div className="efeitos-linha">
          <div className="efeitos-grande" aria-hidden="true">
            <IconeDoEfeito icone={icone} />
          </div>
          <div
            className="efeitos-icones"
            role="group"
            aria-label="Ícones sugeridos"
          >
            {SUGESTOES.map((s) => (
              <button
                key={s}
                type="button"
                className={s === icone ? "ativo" : ""}
                aria-pressed={s === icone}
                onClick={() => setIcone(s)}
              >
                {s}
              </button>
            ))}
          </div>
        </div>
        <div className="efeitos-linha">
          {comImagem ? (
            <button
              type="button"
              className="efeitos-botao"
              data-testid="efeito-icone-imagem"
              onClick={() => setIcone("🔊")}
            >
              Tirar a imagem
            </button>
          ) : (
            <input
              className="efeitos-texto-campo"
              aria-label="Outro emoji"
              placeholder="Outro emoji…"
              data-testid="efeito-icone"
              value={icone}
              maxLength={8}
              onChange={(e) => setIcone(e.target.value)}
            />
          )}
          <label className="efeitos-botao">
            Usar imagem
            <input
              type="file"
              accept="image/png,image/jpeg,image/webp,image/gif"
              hidden
              data-testid="efeito-icone-arquivo"
              onChange={(e) => {
                void escolherImagem(e.target.files?.[0]);
                e.target.value = "";
              }}
            />
          </label>
        </div>
      </div>

      <label className="efeitos-campo">
        <span className="efeitos-rotulo">Nome</span>
        <input
          className="efeitos-texto-campo"
          placeholder="Ex.: Aplausos"
          data-testid="efeito-texto"
          value={texto}
          maxLength={40}
          onChange={(e) => setTexto(e.target.value)}
        />
      </label>

      <div className="efeitos-campo">
        <span className="efeitos-rotulo">
          Som (trecho de até {DURACAO_MAXIMA_S}s)
        </span>
        <div className="efeitos-linha">
          {gravando ? (
            <button
              type="button"
              className="efeitos-botao gravando"
              data-testid="efeito-parar"
              onClick={() => void terminar(gravando)}
            >
              ■ Parar ({restante}s)
            </button>
          ) : (
            <button
              type="button"
              className="efeitos-botao"
              data-testid="efeito-gravar"
              onClick={() => void gravar()}
            >
              ● Gravar
            </button>
          )}
          <label className="efeitos-botao">
            Enviar arquivo
            <input
              type="file"
              accept="audio/*"
              hidden
              data-testid="efeito-arquivo"
              onChange={(e) => {
                void escolherArquivo(e.target.files?.[0]);
                e.target.value = "";
              }}
            />
          </label>
        </div>
        {buffer && trecho && (
          <>
            <EditorDeTrecho
              buffer={buffer}
              trecho={trecho}
              aoMudar={(novo) => {
                parar.current?.();
                setTrecho(novo);
              }}
            />
            <div className="efeitos-linha efeitos-trecho-info">
              <span data-testid="trecho-duracao">
                {trecho.inicio.toFixed(1)}s – {trecho.fim.toFixed(1)}s ·{" "}
                {(trecho.fim - trecho.inicio).toFixed(1)}s de {DURACAO_MAXIMA_S}
                s
              </span>
            </div>
            <div className="efeitos-linha">
              <button
                type="button"
                className="efeitos-botao"
                data-testid="efeito-ouvir"
                onClick={ouvir}
              >
                {ouvindo ? "■ Parar" : "▶ Ouvir trecho"}
              </button>
              <button
                type="button"
                className="efeitos-botao"
                data-testid="efeito-resetar"
                onClick={esquecerAudio}
              >
                Escolher outro
              </button>
            </div>
          </>
        )}
      </div>

      {erro && (
        <p className="efeitos-erro" role="alert">
          {erro}
        </p>
      )}

      <button
        type="button"
        className="efeitos-botao principal efeitos-salvar"
        disabled={!pronto}
        data-testid="efeito-salvar"
        onClick={() => void salvar()}
      >
        {ocupado ? "Salvando…" : "Salvar efeito"}
      </button>
    </div>
  );
}

export function PainelDeEfeitos({ ancora, aoFechar }: Props) {
  const aberto = Boolean(ancora);
  const [criando, setCriando] = useState(false);
  const lista = useEfeitos((e) => e.lista);
  const sala = useChamada((e) => e.sala);
  // Criar efeito exige permissão de cargo no modo servidor; no local, todos criam.
  const modo = useChamada((e) => e.modo);
  const perfil = useChamada((e) => e.perfil);
  const podeAdicionar =
    modo === "local" ||
    Boolean(perfil?.dono) ||
    Boolean(perfil?.permissoes?.includes("adicionar_efeitos"));
  const surdo = useAudio((e) => e.surdo);
  const volume = useAudio((e) => e.volumeDosEfeitos);
  const definirVolume = useAudio((e) => e.definirVolumeDosEfeitos);
  // Nova tela ou mais itens mudam a altura: o painel é reposicionado.
  const { painel, estilo } = usePainelFlutuante<HTMLElement>(
    ancora,
    aoFechar,
    `${criando}-${lista.length}`,
  );

  useEffect(() => {
    if (!aberto) return setCriando(false);
    const aoTeclar = (evento: KeyboardEvent) => {
      if (evento.key === "Escape") aoFechar();
    };
    document.addEventListener("keydown", aoTeclar);
    return () => document.removeEventListener("keydown", aoTeclar);
  }, [aberto, aoFechar]);

  if (!aberto) return null;

  return (
    <section
      ref={painel}
      className="floating-panel efeitos-panel"
      role="dialog"
      aria-label="Efeitos"
      style={estilo}
      data-testid="painel-de-efeitos"
    >
      <div className="efeitos-topo">
        {criando ? (
          <button
            type="button"
            className="efeitos-botao"
            data-testid="efeito-voltar"
            onClick={() => setCriando(false)}
          >
            ← Voltar
          </button>
        ) : (
          <h3>Efeitos</h3>
        )}
        {criando ? (
          <h3>Novo efeito</h3>
        ) : podeAdicionar ? (
          <button
            type="button"
            className="efeitos-botao"
            data-testid="efeito-novo"
            onClick={() => setCriando(true)}
          >
            + Novo
          </button>
        ) : (
          <span className="efeitos-sem-permissao" data-testid="efeito-sem-permissao">
            sem permissão para criar
          </span>
        )}
      </div>

      {criando && podeAdicionar ? (
        <Novo aoVoltar={() => setCriando(false)} />
      ) : lista.length === 0 ? (
        <p className="panel-note">
          {podeAdicionar
            ? "Nenhum efeito ainda. Crie o primeiro em “+ Novo”."
            : "Nenhum efeito ainda. Peça a alguém com permissão para criar."}
        </p>
      ) : (
        <>
          <div className="efeitos-grade" data-testid="efeitos-grade">
            {lista.map((efeito) => (
              <div key={efeito.id} className="efeito">
                <button
                  type="button"
                  className="efeito-tocar"
                  title={`${efeito.texto} · por ${efeito.autor}`}
                  disabled={!sala || surdo}
                  data-testid={`efeito-${efeito.id}`}
                  onClick={() => tocarEfeito(efeito.id)}
                >
                  <IconeDoEfeito
                    icone={efeito.icone}
                    className="efeito-icone"
                  />
                  <span className="efeito-texto">{efeito.texto}</span>
                </button>
                <button
                  type="button"
                  className="efeito-remover"
                  title={`Remover ${efeito.texto}`}
                  aria-label={`Remover ${efeito.texto}`}
                  data-testid={`remover-efeito-${efeito.id}`}
                  onClick={() => {
                    if (
                      window.confirm(
                        `Remover “${efeito.texto}” para todo mundo?`,
                      )
                    )
                      removerEfeito(efeito.id);
                  }}
                >
                  ×
                </button>
              </div>
            ))}
          </div>
          {surdo ? (
            <p className="panel-note" data-testid="efeitos-surdo">
              Você está surdo: volte a ouvir para usar os efeitos.
            </p>
          ) : (
            !sala && (
              <p className="panel-note">
                Entre numa sala para tocar os efeitos.
              </p>
            )
          )}
        </>
      )}

      <label className="panel-slider efeitos-volume">
        <span>
          Volume dos efeitos{" "}
          <b data-testid="valor-volume-efeitos">{Math.round(volume * 100)}%</b>
        </span>
        <input
          type="range"
          min={0}
          max={200}
          step={5}
          value={Math.round(volume * 100)}
          aria-label="Volume dos efeitos"
          data-testid="volume-efeitos"
          onChange={(e) => definirVolume(Number(e.target.value) / 100)}
        />
        <small className="panel-note">
          só nesta máquina; vale para os seus efeitos e para os dos outros
        </small>
      </label>
    </section>
  );
}
