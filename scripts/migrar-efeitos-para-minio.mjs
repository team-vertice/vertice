// Takes the audio of the effects that are still in the database (base64) to MinIO. Uses the
// same server variables (DATABASE_URL and VERTICE_CHAT_S3_*).
// node --env-file=.env scripts/migrar-efeitos-para-minio.mjs --simulate # only counts
//   node --env-file=.env scripts/migrar-efeitos-para-minio.mjs             # migra
// Safe to repeat: only change lines that don't yet have `arquivo_id`.
import { tmpdir } from "node:os";
import { criarArmazenamentoS3 } from "../server/chat/armazenamento-s3.js";
import { criarEfeitos } from "../server/effects/index.js";

const simular = process.argv.includes("--simular");
const url = process.env.DATABASE_URL;
if (!url) throw new Error("Defina DATABASE_URL (o banco dos efeitos).");

if (simular) {
  const { default: pg } = await import("pg");
  const cliente = new pg.Client({ connectionString: url });
  await cliente.connect();
  try {
    const colunas = await cliente.query(
      "select column_name from information_schema.columns where table_name = 'efeitos'",
    );
    const temArquivo = colunas.rows.some((c) => c.column_name === "arquivo_id");
    const filtro = temArquivo ? "where arquivo_id is null and audio <> ''" : "where audio <> ''";
    const { rows } = await cliente.query(
      `select count(*)::int as n, coalesce(sum(length(audio)),0)::bigint as base64 from efeitos ${filtro}`,
    );
    console.log(`A migrar: ${rows[0].n} efeito(s), ${Math.round(Number(rows[0].base64) / 1024)} KB em base64.`);
  } finally {
    await cliente.end();
  }
} else {
  for (const name of ["VERTICE_CHAT_S3_ENDPOINT", "VERTICE_CHAT_S3_USUARIO", "VERTICE_CHAT_S3_SENHA"])
    if (!process.env[name]) throw new Error(`Defina ${name}.`);
  const armazenamento = criarArmazenamentoS3({
    endpoint: process.env.VERTICE_CHAT_S3_ENDPOINT,
    bucket: process.env.VERTICE_CHAT_S3_BUCKET || "vertice",
    usuario: process.env.VERTICE_CHAT_S3_USUARIO,
    senha: process.env.VERTICE_CHAT_S3_SENHA,
    prefixo: process.env.VERTICE_EFEITOS_S3_PREFIXO || "efeitos/",
  });
  const effects = await criarEfeitos({
    salas: {},
    todos: () => [],
    dados: tmpdir(),
    databaseUrl: url,
    armazenamento,
  });
  const migrados = await effects.migracaoDosAudios;
  console.log(`Migrados: ${migrados}. Efeitos no banco: ${(await effects.listar()).length}.`);
  await effects.encerrar();
}
