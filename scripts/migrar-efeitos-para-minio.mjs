// Leva o áudio dos efeitos que ainda estão no banco (base64) para o MinIO.
// Usa as mesmas variáveis do servidor (DATABASE_URL e VERTICE_CHAT_S3_*).
//   node --env-file=.env scripts/migrar-efeitos-para-minio.mjs --simular   # só conta
//   node --env-file=.env scripts/migrar-efeitos-para-minio.mjs             # migra
// Seguro repetir: só mexe em linha que ainda não tem `arquivo_id`.
import { tmpdir } from "node:os";
import { criarArmazenamentoS3 } from "../server/chat/armazenamento-s3.js";
import { criarEfeitos } from "../server/efeitos/index.js";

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
  for (const nome of ["VERTICE_CHAT_S3_ENDPOINT", "VERTICE_CHAT_S3_USUARIO", "VERTICE_CHAT_S3_SENHA"])
    if (!process.env[nome]) throw new Error(`Defina ${nome}.`);
  const armazenamento = criarArmazenamentoS3({
    endpoint: process.env.VERTICE_CHAT_S3_ENDPOINT,
    bucket: process.env.VERTICE_CHAT_S3_BUCKET || "vertice",
    usuario: process.env.VERTICE_CHAT_S3_USUARIO,
    senha: process.env.VERTICE_CHAT_S3_SENHA,
    prefixo: process.env.VERTICE_EFEITOS_S3_PREFIXO || "efeitos/",
  });
  const efeitos = await criarEfeitos({
    salas: {},
    todos: () => [],
    dados: tmpdir(),
    databaseUrl: url,
    armazenamento,
  });
  const migrados = await efeitos.migracaoDosAudios;
  console.log(`Migrados: ${migrados}. Efeitos no banco: ${(await efeitos.listar()).length}.`);
  await efeitos.encerrar();
}
