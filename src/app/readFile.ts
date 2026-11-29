/** 读取用户选择的文件为字节；不做目录扫描，只处理用户显式提供的文件。 */
export const MAX_READ_BYTES = 10 * 1024 * 1024;

export async function readFileBytes(file: File, maxBytes = MAX_READ_BYTES): Promise<Uint8Array> {
  if (file.size > maxBytes) {
    throw new Error(
      `文件 ${(file.size / 1024 / 1024).toFixed(1)} MiB 超过 ${(maxBytes / 1024 / 1024).toFixed(0)} MiB 上限`,
    );
  }
  const buffer = await file.arrayBuffer();
  return new Uint8Array(buffer);
}

/** 从拖放事件里取第一个 .ust 文件。 */
export function firstUstFile(data: DataTransfer | null): File | null {
  if (!data) return null;
  const files = Array.from(data.files ?? []);
  return files.find((file) => file.name.toLowerCase().endsWith('.ust')) ?? files[0] ?? null;
}
