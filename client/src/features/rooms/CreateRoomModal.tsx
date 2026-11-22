import { useState, type FormEvent } from "react";
import { useTranslation } from "react-i18next";
import "./CreateRoomModal.css";
import { Modal } from "@/components/Modal";
import { createRoom } from "@/lib/runtime";
import { useCall } from "@/stores/call";
import { dispositivoMovel } from "@/lib/device";

interface Props {
  aberto: boolean;
  aoFechar: () => void;
}

const MINIMO_DA_SENHA = 4;
const MAXIMO_DO_NOME = 40;

export function CriarSalaModal({ aberto, aoFechar }: Props) {
  const { t } = useTranslation();
  const [name, setNome] = useState("");
  const [tipo, setTipo] = useState<"voz" | "texto">("voz");
  const [codigo, setCodigo] = useState("");
  const [comSenha, setComSenha] = useState(false);
  const [password, setSenha] = useState("");
  const [temporaria, setTemporaria] = useState(false);
  const [vpnAtivo, setVpnAtivo] = useState(false);
  const [vpnCapacidade, setVpnCapacidade] = useState(8);
  // Guest has no account to manage the room later: the server creates it
  // temporarily anyway, so the box is already locked. A local account can
  // choose, just like an account on the published server.
  const modo = useCall((state) => state.modo);
  const vpnDisponivel = useCall((state) => state.vpnDisponivel);
  const account = useCall((state) => state.conta);
  const sempreTemporaria = !account;
  // Text room is a channel and does not disappear when emptied: it stays until it is deleted. As
  // guest cannot delete, creating text room requires account (in local mode
  // it only lives as long as the server is up).
  const podeTexto = modo === "local" || account;
  const efetivaTemporaria =
    tipo === "texto" ? false : temporaria || sempreTemporaria;

  const curta = comSenha && password.length > 0 && password.length < MINIMO_DA_SENHA;

  const create = (event: FormEvent) => {
    event.preventDefault();
    if (comSenha && password.length < MINIMO_DA_SENHA) return;
    createRoom({
      nome: name.trim() || undefined,
      tipo,
      codigo: codigo.trim() || undefined,
      senha: comSenha ? password : undefined,
      temporaria: efetivaTemporaria,
      vpn:
        tipo === "voz" && vpnAtivo
          ? { ativo: true, capacidade: vpnCapacidade }
          : undefined,
    });
    setNome("");
    setTipo("voz");
    setCodigo("");
    setSenha("");
    setComSenha(false);
    setTemporaria(false);
    setVpnAtivo(false);
    setVpnCapacidade(8);
    aoFechar();
  };

  return (
    <Modal
      titulo={t("rooms.create.title")}
      eyebrow={t("rooms.create.eyebrow")}
      descricao={t("rooms.create.description")}
      aberto={aberto}
      aoFechar={aoFechar}
      testId="modal-criar-sala"
    >
      <form onSubmit={create}>
        <label htmlFor="nomeDaSala">{t("rooms.create.name")}</label>
        <input
          id="nomeDaSala"
          maxLength={MAXIMO_DO_NOME}
          autoFocus
          autoComplete="off"
          placeholder={t("rooms.create.namePlaceholder")}
          value={name}
          data-testid="nome-da-nova-sala"
          onChange={(event) => setNome(event.target.value)}
        />

        <span className="criar-sala__rotulo">{t("rooms.create.type")}</span>
        <div
          className="tipo-de-sala"
          role="radiogroup"
          aria-label={t("rooms.create.typeAria")}
        >
          <button
            type="button"
            role="radio"
            aria-checked={tipo === "voz"}
            className={tipo === "voz" ? "is-ativo" : ""}
            data-testid="sala-tipo-voz"
            onClick={() => setTipo("voz")}
          >
            <span aria-hidden="true">🎙</span>
            <b>{t("rooms.create.voice")}</b>
            <small>{t("rooms.create.voiceDetail")}</small>
          </button>
          <button
            type="button"
            role="radio"
            aria-checked={tipo === "texto"}
            className={tipo === "texto" ? "is-ativo" : ""}
            disabled={!podeTexto}
            title={
              podeTexto ? undefined : t("rooms.create.textRequiresAccount")
            }
            data-testid="sala-tipo-texto"
            onClick={() => podeTexto && setTipo("texto")}
          >
            <span aria-hidden="true">💬</span>
            <b>{t("rooms.create.text")}</b>
            <small>
              {podeTexto
                ? t("rooms.create.textDetail")
                : t("rooms.create.textNeedsAccount")}
            </small>
          </button>
        </div>

        {tipo === "voz" &&
          vpnDisponivel &&
          Boolean(window.vertice?.vpn) &&
          !dispositivoMovel() && (
          <>
            <label className="panel-check">
              <input
                type="checkbox"
                checked={vpnAtivo}
                data-testid="sala-vpn"
                onChange={(event) => setVpnAtivo(event.target.checked)}
              />
              <span>
                {t("rooms.create.vpn")}
                <small>{t("rooms.create.vpnHint")}</small>
              </span>
            </label>

            {vpnAtivo && (
              <>
                <label htmlFor="limiteDaVpn">
                  {t("rooms.create.vpnCapacity")}
                </label>
                <select
                  id="limiteDaVpn"
                  className="modal-select"
                  data-testid="limite-da-vpn"
                  value={vpnCapacidade}
                  onChange={(event) =>
                    setVpnCapacidade(Number(event.target.value))
                  }
                >
                  {[2, 3, 4, 5, 6, 7, 8].map((numero) => (
                    <option key={numero} value={numero}>
                      {numero}
                    </option>
                  ))}
                </select>
                <p className="modal-hint">{t("rooms.create.vpnLimitHint")}</p>
              </>
            )}
          </>
        )}

        <label htmlFor="codigoDaSala">{t("rooms.create.code")}</label>
        <input
          id="codigoDaSala"
          maxLength={8}
          autoComplete="off"
          placeholder={t("rooms.create.codePlaceholder")}
          value={codigo}
          data-testid="codigo-da-nova-sala"
          onChange={(event) => setCodigo(event.target.value)}
        />
        <p className="modal-hint">{t("rooms.create.codeHint")}</p>

        <label
          className={`panel-check${
            tipo === "texto" || sempreTemporaria ? " is-travada" : ""
          }`}
        >
          <input
            type="checkbox"
            checked={efetivaTemporaria}
            disabled={tipo === "texto" || sempreTemporaria}
            data-testid="sala-temporaria"
            onChange={(event) => setTemporaria(event.target.checked)}
          />
          <span>
            {t("rooms.create.temporary")}
            <small>
              {tipo === "texto"
                ? modo === "local"
                  ? t("rooms.create.temporaryTextLocal")
                  : t("rooms.create.temporaryText")
                : sempreTemporaria
                  ? t("rooms.create.temporaryNoAccount")
                  : t("rooms.create.temporaryDefault")}
            </small>
          </span>
        </label>

        <label className="panel-check">
          <input
            type="checkbox"
            checked={comSenha}
            data-testid="sala-com-senha"
            onChange={(event) => setComSenha(event.target.checked)}
          />
          <span>
            {t("rooms.create.requirePassword")}
            <small>{t("rooms.create.passwordHint")}</small>
          </span>
        </label>

        {comSenha && (
          <>
            <label htmlFor="senhaDaSala">{t("rooms.create.password")}</label>
            <input
              id="senhaDaSala"
              type="password"
              autoComplete="new-password"
              minLength={MINIMO_DA_SENHA}
              placeholder={t("rooms.create.passwordPlaceholder", {
                min: MINIMO_DA_SENHA,
              })}
              value={password}
              data-testid="senha-da-nova-sala"
              onChange={(event) => setSenha(event.target.value)}
            />
          </>
        )}

        <div className="auth-actions">
          <button type="button" className="secondary-button" onClick={aoFechar}>
            {t("common.cancel")}
          </button>
          <button
            type="submit"
            className="primary-button"
            disabled={comSenha && password.length < MINIMO_DA_SENHA}
            data-testid="confirmar-nova-sala"
          >
            {t("rooms.create.create")}
          </button>
        </div>
        {curta && (
          <p className="modal-hint" role="alert" data-testid="senha-curta">
            {t("rooms.create.passwordShort", { min: MINIMO_DA_SENHA })}
          </p>
        )}
      </form>
    </Modal>
  );
}
