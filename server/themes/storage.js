// Theme media storage. When MinIO/S3 is configured it uses its own bucket,
// separate from chat, avatars and installers. Old disk files stay readable
// through a fallback so themes published before the switch keep working.
import { createDiskStorage } from "../chat/storage.js";
import { createS3Storage } from "../chat/storage-s3.js";

function withFallback(primary, fallback) {
  return {
    save: (...args) => primary.save(...args),
    async size(id) {
      try {
        return await primary.size(id);
      } catch {
        return fallback.size(id);
      }
    },
    async open(id, range) {
      try {
        return await primary.open(id, range);
      } catch {
        return fallback.open(id, range);
      }
    },
    async delete(id) {
      await Promise.allSettled([primary.delete(id), fallback.delete(id)]);
    },
    list: () => primary.list(),
  };
}

export function createThemeStorage({ prefix, diskFolder, env = process.env }) {
  const disk = createDiskStorage(diskFolder);
  const endpoint = env.VERTICE_TEMAS_S3_ENDPOINT || env.VERTICE_CHAT_S3_ENDPOINT;
  if (!endpoint) return disk;
  const s3 = createS3Storage({
    endpoint,
    bucket: env.VERTICE_TEMAS_S3_BUCKET || "vertice-temas",
    user: env.VERTICE_TEMAS_S3_USUARIO || env.VERTICE_CHAT_S3_USUARIO,
    password: env.VERTICE_TEMAS_S3_SENHA || env.VERTICE_CHAT_S3_SENHA,
    prefix,
  });
  return withFallback(s3, disk);
}

export { withFallback };
