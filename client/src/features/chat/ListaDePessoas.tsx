import "./ListaDePessoas.css";
import { useEffect } from "react";
import { useTranslation } from "react-i18next";
import { EtiquetaDeCargo } from "@/features/cargos/EtiquetaDeCargo";
import { iniciais } from "@/lib/formato";
import { pedirPessoas } from "@/lib/salas/pessoas";
import { quantasOnline, usePessoas } from "@/stores/pessoas";
import type { PessoaDoCanal } from "@/types/signaling";

function Pessoa({ code, pessoa }: { code: string; pessoa: PessoaDoCanal }) {
  const { t } = useTranslation();
  const estado = pessoa.online
    ? t("chat.people.online")
    : t("chat.people.offline");
  // O nick é o nome que aparece no chat (e o que se digita depois do `@`). O
  // login fica ao lado, pequeno, quando é diferente.
  const nome = pessoa.exibicao ?? pessoa.usuario;
  return (
    <li
      className="people-row"
      data-online={pessoa.online}
      data-testid={`pessoa-${code}-${pessoa.usuario}`}
    >
      <span className="people-avatar" aria-hidden="true">
        {iniciais(nome)}
      </span>
      <span className="people-name">
        {nome}
        {pessoa.exibicao && pessoa.exibicao !== pessoa.usuario && (
          <small className="people-login">@{pessoa.usuario}</small>
        )}
        {pessoa.visitante && <small> {t("chat.people.guest")}</small>}
        {pessoa.bot && (
          <small className="people-bot" title={t("chat.people.bot")}>
            BOT
          </small>
        )}
        <EtiquetaDeCargo
          cargo={
            pessoa.dono
              ? { nome: t("auth.account.owner"), cor: "#f0c674" }
              : (pessoa.cargo ?? null)
          }
          pequena
        />
      </span>
      <span className="people-state" data-online={pessoa.online}>
        <i className="people-dot" aria-hidden="true" />
        {estado}
      </span>
    </li>
  );
}

function Grupo({
  code,
  titulo,
  pessoas,
}: {
  code: string;
  titulo: string;
  pessoas: PessoaDoCanal[];
}) {
  if (!pessoas.length) return null;
  return (
    <section className="people-group" aria-label={titulo}>
      <h4 className="people-title">
        {titulo} · {pessoas.length}
      </h4>
      <ul className="people-list">
        {pessoas.map((pessoa) => (
          <Pessoa
            key={`${pessoa.visitante ? "v" : "c"}:${pessoa.usuario}`}
            code={code}
            pessoa={pessoa}
          />
        ))}
      </ul>
    </section>
  );
}

/**
 * Quem enxerga o canal: a lista inteira, com quem está online no topo. Pede a
 * lista ao abrir; depois disso o servidor avisa das mudanças (entrou, saiu,
 * ficou offline), então a lista se atualiza sozinha.
 */
export function ListaDePessoas({ code }: { code: string }) {
  const { t } = useTranslation();
  const pessoas = usePessoas((estado) => estado.listas[code]);
  const carregando = usePessoas((estado) => estado.carregando[code]);
  const erro = usePessoas((estado) => estado.erro[code]);

  useEffect(() => pedirPessoas(code), [code]);

  const lista = pessoas ?? [];
  const online = lista.filter((pessoa) => pessoa.online);
  const offline = lista.filter((pessoa) => !pessoa.online);

  return (
    <div className="people" data-testid={`pessoas-${code}`}>
      {erro && (
        <p className="chat-notice" role="status">
          {erro}
        </p>
      )}
      {!lista.length && (
        <p className="people-empty" role="status">
          {carregando
            ? t("chat.people.loading")
            : t("chat.people.empty")}
        </p>
      )}
      <Grupo code={code} titulo={t("chat.people.groupOnline")} pessoas={online} />
      <Grupo code={code} titulo={t("chat.people.groupOffline")} pessoas={offline} />
    </div>
  );
}

/** Contagem para o balão: quem está online agora. */
export function useOnlineNoCanal(code: string | null): number {
  const pessoas = usePessoas((estado) => (code ? estado.listas[code] : undefined));
  return quantasOnline(pessoas);
}
