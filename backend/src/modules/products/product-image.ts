import { open } from "node:fs/promises";
import { join } from "node:path";
import { fileURLToPath } from "node:url";

export const productImageDirectory = fileURLToPath(
  new URL("../../../assets/products/", import.meta.url),
);

export function isProductImageFilename(
  filename: string | null,
): filename is string {
  return (
    filename !== null &&
    filename.length <= 128 &&
    /^[a-zA-Z0-9][a-zA-Z0-9_-]*\.(?:jpg|jpeg|png|webp)$/i.test(filename)
  );
}

export function productImageUrl(
  id: string,
  filename: string | null,
): string | null {
  return isProductImageFilename(filename)
    ? `/api/products/${encodeURIComponent(id)}/image`
    : null;
}

export async function productImageContentType(
  filename: string,
): Promise<string | null> {
  let file;
  try {
    file = await open(join(productImageDirectory, filename), "r");
  } catch (error) {
    if (error instanceof Error && "code" in error && error.code === "ENOENT") {
      return null;
    }
    throw error;
  }

  try {
    const header = Buffer.alloc(12);
    const { bytesRead } = await file.read(header, 0, header.length, 0);
    if (
      bytesRead >= 8 &&
      header
        .subarray(0, 8)
        .equals(Buffer.from([137, 80, 78, 71, 13, 10, 26, 10]))
    ) {
      return "image/png";
    }
    if (
      bytesRead >= 3 &&
      header[0] === 255 &&
      header[1] === 216 &&
      header[2] === 255
    ) {
      return "image/jpeg";
    }
    if (
      bytesRead >= 12 &&
      header.toString("ascii", 0, 4) === "RIFF" &&
      header.toString("ascii", 8, 12) === "WEBP"
    ) {
      return "image/webp";
    }
    return null;
  } finally {
    await file.close();
  }
}
