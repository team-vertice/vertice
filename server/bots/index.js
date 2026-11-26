// Bots module. Single point of entry: the server mounts with `createBots` and
// conversation only through these hooks — routes `/api/bots/`, the gateway (phase 3), the
// list of bots for "sighted" and the administrative panel.
//
// From the server this module only knows ports: `resolveRoom` (name of the room for the
// discovery), `accountUsername` (so the bot login doesn't collide with people) and
// `iceServers` (the same ICE as customers, for the bot's voice).
import { join } from "node:path";

import { openDatabase } from "../chat/database.js";
import { createJwt } from "../accounts/jwt.js";
import { createRoutes } from "./api.js";
import { channelToSpeak, botProfile } from "./contract.js";
import { createGateway } from "./gateway.js";
import { migrations } from "./migrations.js";
import { createRepository } from "./repository.js";
import { createBotService } from "./service.js";

/**
 * @param {object} options
 * @param {string} options.dataDir SQLite folder
 * @param {string} [options.databaseUrl] Postgres, when present
 * @param {string} [options.databaseFile]
 * @param {string} options.secret the same VERTICE_JWT_SEGREDO as sessions
 * @param {object} [options.accounts] accounts module (published mode)
 * @param {object|null} [options.chat] chat module (the bot reads and writes for it)
 * @param {object|null} [options.voice] voice port: join, leave, sendTo
 * @param {(socket: object, code: string) => boolean} [options.canAccess]
 * @param {(code: string) => object|null} [options.resolveRoom]
 * @param {() => object[]} [options.rooms] existing rooms (expands wildcard `*`)
 * @param {() => Promise<object[]>} [options.iceServers]
 * @param {Function} [options.log]
 * @param {() => number} [options.now]
 */
export async function createBots({
  dataDir,
  databaseUrl,
  databaseFile = join(dataDir, "bots.sqlite"),
  secret,
  accounts = null,
  chat = null,
  voice = null,
  canAccess = () => true,
  resolveRoom = () => null,
  rooms = () => [],
  iceServers = async () => [],
  log = { info() {}, warning() {}, error() {} },
  now = Date.now,
} = {}) {
  const db = await openDatabase({
    url: databaseUrl,
    file: databaseFile,
    migrations,
    prefix: "bots",
  });
  const repository = createRepository(db);
  const jwt = createJwt({ secret, now });

  // The bot's login cannot repeat a person's login (nor their display name):
  // `@nome` in chat must point to just one.
  const accountUsername = async (user) => {
    if (!accounts) return false;
    const profiles = await accounts.profilesByAccount();
    return profiles.some(
      (profile) =>
        String(profile.usuario).toLowerCase() === user ||
        String(profile.exibicao ?? "").toLowerCase() === user,
    );
  };

  const service = createBotService({
    repository,
    jwt,
    accountUsername,
    resolveRoom,
    now,
    events: {
      info: (origin, message, data) => log.info?.(origin, message, data),
      warning: (origin, message, data) => log.warning?.(origin, message, data),
    },
  });

  const routes = createRoutes({ service, chat, rooms, iceServers, log });
  const gateway = createGateway({
    service,
    chat,
    voice,
    canAccess,
    rooms,
    iceServers,
    log,
    now,
  });
  // Rotating token, revoking or deactivating drops the bot's open connection.
  service.onSessionClose((botId) => gateway.disconnect(botId));
  // Editing channels/intents on the panel applies to those who are already connected.
  service.onConfigChange((bot) => gateway.onConfigChange(bot));

  return {
    /**
 * Treats `/api/bots/*`; returns false if the request is not from here.
 */
    onHttp: (request, response) => routes(request, response),

    /**
 * Handles the upgrade from `/bots/gateway`; returns false if it is not his.
 */
    onUpgrade: (request, socket, head) => gateway.onUpgrade(request, socket, head),
    gateway,

    /**
 * Bot configuration (administration functions are at `service`).
 */
    service,
    repository,

    /**
 * Synthetic profile for the rest of the server (room, people, mentions).
 */
    profileOf: async (botId) => botProfile(await repository.byId(botId)),
    activeBots: () => repository.active(),
    /**
 * Commands from bots that write to this channel, to autocomplete the
 * customer. Just what the program announced in identify: the server does not invent
 * command doesn't even execute anything.
 */
    async roomCommands(roomCode) {
      const code = String(roomCode ?? "").toUpperCase().slice(0, 8);
      if (!code) return [];
      const output = [];
      for (const bot of await repository.active()) {
        const channel = channelToSpeak(bot, code);
        if (!channel) continue;
        const commands = gateway.commandsOf(bot.id);
        if (!commands.length) continue;
        output.push({
          id: bot.id,
          usuario: bot.usuario,
          exibicao: bot.exibicao,
          // The prefix belongs to the channel: it is what the composer inserts before the name.
          // English canonical name; `prefixo` stays for old clients.
          prefix: channel.prefix ?? null,
          prefixo: channel.prefix ?? null,
          comandos: commands,
        });
      }
      return output;
    },

    /**
 * Buttons that the bot places on his card (empty if he is not connected).
 */
    buttonsOf: (botId) => gateway.buttonsOf(botId),

    /**
 * Click on a bot button: deliver `interaction.created` to it.
 */
    trigger: (botId, data) => gateway.trigger(botId, data),

    /** A new text room: whoever has the wildcard starts listening to it. */
    onRoomCreated: (code, kind) => gateway.onRoomCreated(code, kind),

    /** The bot's virtual socket inside the room (for the signaling relay). */
    socketOf: (memberId) => gateway.socketOf(memberId),

    /** Moves a connected bot between voice rooms (the same path as `voice.join`). */
    moveVoice: (memberId, code) => gateway.moveVoice(memberId, code),
    byUsername: (user) => repository.byUsername(user),

    async close() {
      gateway.close();
      await db.destroy();
    },
  };
}
