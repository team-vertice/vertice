export const rooms = new Map();
export const permanentRooms = new Set();

const defaultRooms = [
  {
    code: "PATIO",
    name: "Pátio",
    description: "conversa leve, ideias soltas",
    icon: "⌁",
  },
  {
    code: "ESTUDIO",
    name: "Estúdio",
    description: "foco e criação",
    icon: "◒",
  },
  {
    code: "VARANDA",
    name: "Varanda",
    description: "fim de tarde",
    icon: "✳",
  },
];

for (const room of defaultRooms) {
  permanentRooms.add(room.code);
  rooms.set(room.code, {
    ...room,
    owner: null,
    members: new Map(),
  });
}
