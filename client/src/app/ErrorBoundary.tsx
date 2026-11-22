import { Component, type ErrorInfo, type ReactNode } from "react";
import { i18n } from "@/i18n";
import "./ErrorBoundary.css";

interface Props {
  children: ReactNode;
}

interface State {
  erro: Error | null;
  copiado: boolean;
}

/**
 * Last line of defence for the renderer. A React exception used to unmount the
 * whole tree and leave a black window; now the person sees what happened and
 * can copy the detail or reload. The main process also receives the error
 * through console.error (logs/pagina.log).
 */
export class ErrorBoundary extends Component<Props, State> {
  state: State = { erro: null, copiado: false };

  static getDerivedStateFromError(erro: Error): State {
    return { erro, copiado: false };
  }

  componentDidCatch(erro: Error, info: ErrorInfo): void {
    console.error(
      `[vertice] erro na interface: ${erro?.stack || erro}\n${
        info.componentStack ?? ""
      }`,
    );
  }

  private copiar = (): void => {
    const detalhe = String(this.state.erro?.stack || this.state.erro);
    void navigator.clipboard
      ?.writeText(detalhe)
      .then(() => this.setState({ copiado: true }))
      .catch(() => undefined);
  };

  render(): ReactNode {
    if (!this.state.erro) return this.props.children;
    return (
      <div className="tela-de-erro" role="alert">
        <div className="tela-de-erro__cartao">
          <h1>{i18n.t("app.crash.title")}</h1>
          <p>{i18n.t("app.crash.description")}</p>
          <pre>{this.state.erro.message || String(this.state.erro)}</pre>
          <div className="tela-de-erro__acoes">
            <button type="button" onClick={() => location.reload()}>
              {i18n.t("app.crash.reload")}
            </button>
            <button type="button" onClick={this.copiar}>
              {this.state.copiado
                ? i18n.t("app.crash.copied")
                : i18n.t("app.crash.copy")}
            </button>
          </div>
        </div>
      </div>
    );
  }
}
