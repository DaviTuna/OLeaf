import { RoomError } from "./rooms";
export type AvatarCrop = { zoom: number; x: number; y: number };
export const initialAvatarCrop: AvatarCrop = { zoom: 1, x: 0, y: 0 };
export const clampCropOffset = (value: number) =>
  Math.min(1, Math.max(-1, value));
export function validateAvatarFile(file: Pick<File, "size" | "type">) {
  if (!["image/jpeg", "image/png", "image/webp"].includes(file.type))
    throw new RoomError(
      "INVALID_AVATAR",
      "Escolha uma foto JPEG, PNG ou WebP.",
    );
  if (!file.size || file.size > 5 * 1024 * 1024)
    throw new RoomError("INVALID_AVATAR", "A foto deve ter até 5 MB.");
}
export function avatarCrop(width: number, height: number, crop: AvatarCrop) {
  if (
    !Number.isFinite(width) ||
    !Number.isFinite(height) ||
    width <= 0 ||
    height <= 0
  )
    throw new RoomError("INVALID_AVATAR", "Não foi possível abrir esta foto.");
  const size = Math.min(width, height) / Math.max(1, Math.min(3, crop.zoom));
  return {
    x: ((width - size) * (clampCropOffset(crop.x) + 1)) / 2,
    y: ((height - size) * (clampCropOffset(crop.y) + 1)) / 2,
    size,
  };
}
export function encodeAvatar(
  image: HTMLImageElement,
  crop: AvatarCrop,
  createCanvas = () => document.createElement("canvas"),
): string {
  const { x, y, size } = avatarCrop(
    image.naturalWidth,
    image.naturalHeight,
    crop,
  );
  const canvas = createCanvas(),
    context = canvas.getContext("2d");
  if (!context)
    throw new RoomError(
      "INVALID_AVATAR",
      "Não foi possível preparar esta foto.",
    );
  for (const resolution of [256, 128]) {
    canvas.width = resolution;
    canvas.height = resolution;
    context.fillStyle = "#ffffff";
    context.fillRect(0, 0, resolution, resolution);
    context.drawImage(image, x, y, size, size, 0, 0, resolution, resolution);
    for (const quality of [0.88, 0.72, 0.56, 0.4]) {
      const result = canvas.toDataURL("image/jpeg", quality),
        base64 = result.split(",")[1] ?? "";
      const bytes =
        base64.length * 0.75 -
        (base64.endsWith("==") ? 2 : base64.endsWith("=") ? 1 : 0);
      if (result.startsWith("data:image/jpeg;base64,") && bytes <= 32768)
        return result;
    }
  }
  throw new RoomError(
    "INVALID_AVATAR",
    "Não foi possível reduzir a foto. Tente outra imagem.",
  );
}
