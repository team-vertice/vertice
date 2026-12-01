import { Component, type ErrorInfo, type ReactNode } from "react";
import { i18n } from "@/i18n";
import "./ErrorBoundary.css";

interface Props {
  children: ReactNode;
}

interface State {
  error: Error | null;
  copied: boolean;
}

/**
 * Last line of defence for the renderer. A React exception used to unmount the
 * whole tree and leave a black window; now the person sees what happened and
 * can copy the detail or reload. The main process also receives the error
 * through console.error (logs/pagina.log).
 */
export class ErrorBoundary extends Component<Props, State> {
  state: State = { error: null, copied: false };

  static getDerivedStateFromError(error: Error): State {
    return { error, copied: false };
  }

  componentDidCatch(error: Error, info: ErrorInfo): void {
    // The static splash sits above the tree; an error screen behind it would
    // stay invisible until the boot safety timeout.
    document.getElementById("boot-splash")?.remove();
    console.error(
      `[vertice] interface error: ${error?.stack || error}\n${
        info.componentStack ?? ""
      }`,
    );
  }

  private copy = (): void => {
    const details = String(this.state.error?.stack || this.state.error);
    void navigator.clipboard
      ?.writeText(details)
      .then(() => this.setState({ copied: true }))
      .catch(() => undefined);
  };

  render(): ReactNode {
    if (!this.state.error) return this.props.children;
    return (
      <div className="error-screen" role="alert">
        <div className="error-screen__card">
          <h1>{i18n.t("app.crash.title")}</h1>
          <p>{i18n.t("app.crash.description")}</p>
          <pre>{this.state.error.message || String(this.state.error)}</pre>
          <div className="error-screen__actions">
            <button type="button" onClick={() => location.reload()}>
              {i18n.t("app.crash.reload")}
            </button>
            <button type="button" onClick={this.copy}>
              {this.state.copied
                ? i18n.t("app.crash.copied")
                : i18n.t("app.crash.copy")}
            </button>
          </div>
        </div>
      </div>
    );
  }
}
