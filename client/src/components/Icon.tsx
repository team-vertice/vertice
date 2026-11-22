// In-line icons: avoid an extra font and match the color of the button.
type Nome =
  | "microfone"
  | "microfone-cortado"
  | "fone"
  | "fone-cortado"
  | "engrenagem"
  | "tela"
  | "tela-parar"
  | "sair"
  | "expandir"
  | "reduzir"
  | "destacar"
  | "grade"
  | "destaque"
  | "somente-transmissao"
  | "chat"
  | "pessoas"
  | "clipe"
  | "alfinete"
  | "fechar"
  | "enviar"
  | "lapis"
  | "copiar";

const caminhos: Record<Nome, string> = {
  microfone:
    "M12 15a3 3 0 0 0 3-3V6a3 3 0 0 0-6 0v6a3 3 0 0 0 3 3Zm5-3a5 5 0 0 1-10 0H5a7 7 0 0 0 6 6.9V22h2v-3.1A7 7 0 0 0 19 12h-2Z",
  "microfone-cortado":
    "M3.3 2 2 3.3l6 6V12a3 3 0 0 0 4.6 2.5l1.5 1.5A5 5 0 0 1 7 12H5a7 7 0 0 0 6 6.9V22h2v-3.1a7 7 0 0 0 3.1-1.3l3.6 3.6 1.3-1.3L3.3 2Zm11.7 9.8V6a3 3 0 0 0-5.7-1.3l5.7 7.1Z",
  fone: "M12 3a9 9 0 0 0-9 9v5a3 3 0 0 0 3 3h2v-8H5v0a7 7 0 0 1 14 0v0h-3v8h2a3 3 0 0 0 3-3v-5a9 9 0 0 0-9-9Z",
  "fone-cortado":
    "M3.3 2 2 3.3 4.4 5.7A9 9 0 0 0 3 12v5a3 3 0 0 0 3 3h2v-8H5a7 7 0 0 1 .9-3.4L20.7 22 22 20.7 3.3 2ZM12 3a9 9 0 0 0-3.4.7l1.6 1.6A7 7 0 0 1 19 12h-3v3.2l5 5V12a9 9 0 0 0-9-9Z",
  engrenagem:
    "M12 15.5a3.5 3.5 0 1 1 0-7 3.5 3.5 0 0 1 0 7Zm8.4-2.6.1-.9-.1-.9 1.9-1.5-1.9-3.3-2.3.8a7.7 7.7 0 0 0-1.6-.9l-.3-2.4H10.8l-.3 2.4c-.6.2-1.1.5-1.6.9l-2.3-.8-1.9 3.3 1.9 1.5-.1.9.1.9-1.9 1.5 1.9 3.3 2.3-.8c.5.4 1 .7 1.6.9l.3 2.4h4.4l.3-2.4c.6-.2 1.1-.5 1.6-.9l2.3.8 1.9-3.3-1.9-1.5Z",
  tela: "M3 4h18a1 1 0 0 1 1 1v11a1 1 0 0 1-1 1h-7v2h3v2H7v-2h3v-2H3a1 1 0 0 1-1-1V5a1 1 0 0 1 1-1Zm1 2v9h16V6H4Z",
  "tela-parar":
    "M3 4h18a1 1 0 0 1 1 1v11a1 1 0 0 1-1 1h-7v2h3v2H7v-2h3v-2H3a1 1 0 0 1-1-1V5a1 1 0 0 1 1-1Zm6 4v5h6V8H9Z",
  sair: "M10 3H5a2 2 0 0 0-2 2v14a2 2 0 0 0 2 2h5v-2H5V5h5V3Zm6.2 4.2-1.4 1.4L17.2 11H9v2h8.2l-2.4 2.4 1.4 1.4L21 12l-4.8-4.8Z",
  expandir: "M4 4h6v2H6v4H4V4Zm10 0h6v6h-2V6h-4V4ZM4 14h2v4h4v2H4v-6Zm14 0h2v6h-6v-2h4v-4Z",
  reduzir: "M8 4h2v6H4V8h4V4Zm6 0h2v4h4v2h-6V4ZM4 14h6v6H8v-4H4v-2Zm10 0h6v2h-4v4h-2v-6Z",
  destacar:
    "M14 3h7v7h-2V6.4l-8.3 8.3-1.4-1.4L17.6 5H14V3ZM5 5h6v2H5v12h12v-6h2v6a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2V7a2 2 0 0 1 2-2Z",
  grade: "M3 3h8v8H3V3Zm10 0h8v8h-8V3ZM3 13h8v8H3v-8Zm10 0h8v8h-8v-8Z",
  destaque: "M3 3h18v12H3V3Zm0 14h5v4H3v-4Zm6.5 0h5v4h-5v-4Zm6.5 0h5v4h-5v-4Z",
  "somente-transmissao": "M3 4h18v16H3V4Zm2 2v12h14V6H5Z",
  chat: "M4 3h16a2 2 0 0 1 2 2v11a2 2 0 0 1-2 2H9l-5 4v-4a2 2 0 0 1-2-2V5a2 2 0 0 1 2-2Zm0 2v11h2v1.8L8.3 16H20V5H4Zm3 3h10v2H7V8Zm0 4h7v2H7v-2Z",
  pessoas:
    "M16 11a3 3 0 1 0 0-6 3 3 0 0 0 0 6Zm-8 0a3 3 0 1 0 0-6 3 3 0 0 0 0 6Zm0 2c-2.3 0-7 1.2-7 3.5V19h14v-2.5C15 14.2 10.3 13 8 13Zm8 0c-.3 0-.6 0-1 .1 1.2.8 2 2 2 3.4V19h6v-2.5c0-2.3-4.7-3.5-7-3.5Z",
  clipe:
    "M16.5 6v11a4.5 4.5 0 0 1-9 0V5a3 3 0 0 1 6 0v10.5a1.5 1.5 0 0 1-3 0V6H9v9.5a3 3 0 0 0 6 0V5a4.5 4.5 0 0 0-9 0v12a6 6 0 0 0 12 0V6h-1.5Z",
  alfinete: "M16 3v2h-1v6l3 3v2h-5v6h-2v-6H6v-2l3-3V5H8V3h8Zm-3 2h-2v6.8L9.8 13h4.4L13 11.8V5Z",
  fechar: "M6.4 5 5 6.4 10.6 12 5 17.6 6.4 19l5.6-5.6 5.6 5.6 1.4-1.4-5.6-5.6L19 6.4 17.6 5 12 10.6 6.4 5Z",
  enviar: "M3 20.5V14l9-2-9-2V3.5L22 12 3 20.5Z",
  lapis:
    "M3 17.25V21h3.75L17.81 9.94l-3.75-3.75L3 17.25ZM20.71 7.04a1 1 0 0 0 0-1.41l-2.34-2.34a1 1 0 0 0-1.41 0l-1.83 1.83 3.75 3.75 1.83-1.83Z",
  copiar:
    "M16 1H4a2 2 0 0 0-2 2v14h2V3h12V1Zm3 4H8a2 2 0 0 0-2 2v14a2 2 0 0 0 2 2h11a2 2 0 0 0 2-2V7a2 2 0 0 0-2-2Zm0 16H8V7h11v14Z",
};

interface Props {
  nome: Nome;
  tamanho?: number;
}

export function Icone({ nome: name, tamanho: size = 20 }: Props) {
  return (
    <svg
      width={size}
      height={size}
      viewBox="0 0 24 24"
      fill="currentColor"
      aria-hidden="true"
      focusable="false"
    >
      <path d={caminhos[name]} />
    </svg>
  );
}
