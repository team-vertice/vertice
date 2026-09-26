import { randomUUID } from "node:crypto";

import { send } from "../../shared/utils/socket.js";
import { text } from "../../shared/utils/text.js";

const users = new Map();

export function handleAuthMessage(socket, message) {
  if (message.type === "register" || message.type === "login") {
    const username = text(message.username, 20).toLowerCase();
    const password = String(message.password ?? "");

    if (
      !/^[a-z0-9_.-]{3,20}$/.test(username) ||
      password.length < 4
    ) {
      send(socket, {
        type: "auth-error",
        message:
          "Use um nome de 3 a 20 caracteres e senha com 4 ou mais caracteres.",
      });
      return true;
    }

    const existing = users.get(username);

    if (message.type === "register" && existing) {
      send(socket, {
        type: "auth-error",
        message: "Essa conta já existe nesta instância.",
      });
      return true;
    }

    if (
      message.type === "login" &&
      (!existing || existing.password !== password)
    ) {
      send(socket, {
        type: "auth-error",
        message: "Nome ou senha incorretos.",
      });
      return true;
    }

    const user =
      existing || {
        id: randomUUID(),
        username,
        password,
      };

    users.set(username, user);
    socket.user = user;
    socket.name = username;

    send(socket, {
      type: "authenticated",
      name: username,
      account: true,
    });

    return true;
  }

  if (message.type === "guest") {
    const name = text(message.name, 20);

    if (name.length < 2) {
      send(socket, {
        type: "auth-error",
        message:
          "Informe um nome temporário com pelo menos 2 caracteres.",
      });
      return true;
    }

    socket.name = name;

    send(socket, {
      type: "authenticated",
      name,
      account: false,
    });

    return true;
  }

  return false;
}
