// Ícone na bandeja do sistema: fechar a janela só a esconde, e o app segue
// conectado à sala; quem encerra é o "Sair" daqui. Recebe as peças do Electron
// por parâmetro para dar para testar sem abrir o Electron.

import { desenharIcone } from "./icone.js";
import { traduzir } from "./i18n.js";

const TAMANHO_DO_ICONE = 64;

/**
 * Cria o ícone com o menu "Abrir Vértice" / "Sair". `mostrar` traz a janela
 * de volta; `sair` encerra o app de verdade.
 */
export function criarBandeja({
  Tray,
  Menu,
  nativeImage,
  mostrar,
  sair,
  idioma,
}) {
  const imagem = nativeImage.createFromBitmap(desenharIcone(TAMANHO_DO_ICONE), {
    width: TAMANHO_DO_ICONE,
    height: TAMANHO_DO_ICONE,
  });
  const bandeja = new Tray(imagem);
  bandeja.setToolTip("Vértice");
  bandeja.setContextMenu(
    Menu.buildFromTemplate([
      { label: traduzir("tray.open", {}, idioma), click: () => mostrar() },
      { label: traduzir("tray.quit", {}, idioma), click: () => sair() },
    ]),
  );
  bandeja.on("click", () => mostrar());
  return bandeja;
}
