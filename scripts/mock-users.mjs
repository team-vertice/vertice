// Fills the test database with mock accounts for the member list / roles screen.
//
// Usage:
//   node scripts/mock-users.mjs               # creates 50 accounts (mock01..mock50)
//   node scripts/mock-users.mjs --count 20    # creates another amount
//   node scripts/mock-users.mjs --clean       # removes every mock\d+ account
//
// The password is the same for all mock accounts: mock1234.
// Every account gets the default "Membro" role; every tenth one also gets
// "Moderador" so the list has some variety.
import { createAccounts } from "../server/accounts/index.js";

try {
  process.loadEnvFile?.(".env");
} catch {
  // .env is optional; DATABASE_URL can come from the environment.
}

const args = process.argv.slice(2);
const clean = args.includes("--clean") || args.includes("--remove");
const countIndex = args.findIndex((arg) => arg === "--count" || arg === "-n");
const count = Math.max(
  1,
  Math.min(500, Number(countIndex >= 0 ? args[countIndex + 1] : 50) || 50),
);
const PASSWORD = "mock1234";

const NAMES = [
  "Alice Bennett",
  "Bruno Carvalho",
  "Carla Mendes",
  "Diego Fonseca",
  "Elena Rossi",
  "Felipe Nunes",
  "Gabriela Lima",
  "Hugo Martins",
  "Isabela Rocha",
  "Joaquim Alves",
  "Karina Lopes",
  "Lucas Ferreira",
  "Marina Costa",
  "Nicolas Prado",
  "Olivia Santos",
  "Pedro Henrique",
  "Rafael Duarte",
  "Sofia Ribeiro",
  "Tiago Moreira",
  "Ursula Campos",
  "Vitor Andrade",
  "Wesley Pires",
  "Yasmin Freitas",
  "Zoe Nogueira",
  "Andre Barros",
  "Beatriz Melo",
  "Caio Teixeira",
  "Daniela Rios",
  "Eduardo Braga",
  "Fernanda Dias",
  "Gustavo Leal",
  "Helena Prado",
  "Igor Bastos",
  "Julia Moraes",
  "Kevin Araujo",
  "Larissa Pinto",
  "Marcelo Reis",
  "Natalia Gomes",
  "Otavio Cesar",
  "Paula Vieira",
  "Renan Cardoso",
  "Sabrina Alves",
  "Thiago Barreto",
  "Vanessa Luz",
  "William Farias",
  "Xavier Pires",
  "Yara Monteiro",
  "Zeca Ramos",
  "Amanda Pires",
  "Bernardo Luz",
];

const usernameOf = (index) => `mock${String(index).padStart(2, "0")}`;
const displayNameOf = (index) =>
  NAMES[index - 1] ?? `Mock User ${String(index).padStart(2, "0")}`;

if (!process.env.DATABASE_URL) {
  console.error("DATABASE_URL is not set. Run with: node --env-file=.env scripts/mock-users.mjs");
  process.exit(1);
}

const accounts = await createAccounts({
  connections: {
    send() {},
    all: () => [],
    onLogout() {},
    peerUpdated() {},
    announceRooms() {},
    announceRoomsFor() {},
  },
  dataDir: process.env.VERTICE_DATA_DIR || "data",
  databaseUrl: process.env.DATABASE_URL,
  secret:
    process.env.VERTICE_JWT_SEGREDO ||
    "mock-users-script-secret-with-at-least-32-characters",
  initialOwner: null,
  log: { info() {}, warning() {}, error() {} },
});

const service = accounts.service;

async function accountsByUsername() {
  const members = await service.publicMembers();
  return new Map(members.map((member) => [member.usuario, member.contaId]));
}

if (clean) {
  const all = await accounts.db
    .selectFrom("accounts")
    .select(["id", "username"])
    .execute();
  const mocked = all.filter((account) => /^mock\d+$/.test(account.username));
  for (const account of mocked) {
    await accounts.db
      .deleteFrom("account_role_assignments")
      .where("account_id", "=", account.id)
      .execute();
    await accounts.db
      .deleteFrom("account_sessions")
      .where("account_id", "=", account.id)
      .execute();
    await accounts.db
      .deleteFrom("account_identities")
      .where("account_id", "=", account.id)
      .execute();
    await accounts.db.deleteFrom("accounts").where("id", "=", account.id).execute();
  }
  console.log(`removed ${mocked.length} mock account(s)`);
  await accounts.close();
  process.exit(0);
}

const existingProfiles = await service.profilesByAccount();
const owner = existingProfiles.find((entry) => entry.perfil.owner)?.perfil;
if (!owner) {
  console.error(
    "No Owner account found. Set an Owner first so the mock accounts do not take over the server.",
  );
  await accounts.close();
  process.exit(1);
}

const roles = await service.listRoles();
const memberRole = roles.find((role) => role.id === "membro");
const moderatorRole = roles.find((role) => role.id === "moderador");
const before = await accountsByUsername();

let created = 0;
let updated = 0;

for (let index = 1; index <= count; index += 1) {
  const username = usernameOf(index);
  const displayName = displayNameOf(index);
  let accountId = before.get(username);

  if (!accountId) {
    // A distinct fake IP per account avoids the registration rate limit.
    const session = await service.register({
      usuario: username,
      senha: PASSWORD,
      ip: `10.99.${Math.floor(index / 250)}.${(index % 250) + 1}`,
    });
    accountId = session.perfil.id;
    created += 1;
  } else {
    updated += 1;
  }

  await service.setDisplayName(accountId, displayName);

  if (memberRole) await service.assignRole(owner, accountId, memberRole.id);
  if (moderatorRole && index % 10 === 0)
    await service.assignRole(owner, accountId, moderatorRole.id);
}

const total = await accountsByUsername();
console.log(
  `${created} created, ${updated} updated. ${total.size} account(s) in the database.`,
);
console.log(`login: ${usernameOf(1)}..${usernameOf(count)} | password: ${PASSWORD}`);
await accounts.close();
