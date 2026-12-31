export interface ZipEntryInput {
  name: string;
  data: Uint8Array;
}

export function isZipData(data: Uint8Array): boolean;
export function createZip(entries: ZipEntryInput[]): Uint8Array;
export async function readZip(
  input: Uint8Array,
  options?: {
    maxFiles?: number;
    maxFileBytes?: number;
    maxTotalBytes?: number;
  },
): Promise<Map<string, Uint8Array>>;
