// Home screen media storage. It follows the same disk/S3 contract as chat and
// themes: when MinIO is configured the files go to its own bucket (falling
// back to the chat bucket), and the disk keeps working as a fallback.
import { createDiskStorage } from "../chat/storage.js";
import { createS3Storage } from "../chat/storage-s3.js";
import { withFallback } from "../themes/storage.js";

export function createHomeStorage({ diskFolder, env = process.env }) {
  const disk = createDiskStorage(diskFolder);
  const endpoint = env.VERTICE_INICIO_S3_ENDPOINT || env.VERTICE_CHAT_S3_ENDPOINT;
  if (!endpoint) return disk;
  const s3 = createS3Storage({
    endpoint,
    bucket:
      env.VERTICE_INICIO_S3_BUCKET || env.VERTICE_CHAT_S3_BUCKET || "vertice",
    user: env.VERTICE_INICIO_S3_USUARIO || env.VERTICE_CHAT_S3_USUARIO,
    password: env.VERTICE_INICIO_S3_SENHA || env.VERTICE_CHAT_S3_SENHA,
    prefix: env.VERTICE_INICIO_S3_PREFIXO || "inicio/",
  });
  return withFallback(s3, disk);
}
