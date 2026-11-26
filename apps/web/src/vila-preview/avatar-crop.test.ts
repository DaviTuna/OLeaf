import { describe, expect, it, vi } from "vitest";
import { avatarCrop, encodeAvatar, validateAvatarFile } from "./avatar-crop";

describe("profile photo crop", () => {
  it("covers the square without distorting a landscape or portrait photo", () => {
    expect(avatarCrop(1200, 800, { zoom: 1, x: 0, y: 0 })).toEqual({
      x: 200,
      y: 0,
      size: 800,
    });
    expect(avatarCrop(800, 1200, { zoom: 2, x: -1, y: 1 })).toEqual({
      x: 0,
      y: 800,
      size: 400,
    });
    expect(avatarCrop(1200, 800, { zoom: 3, x: 10, y: -10 }).x).toBeCloseTo(
      1200 - 800 / 3,
    );
  });
  it("accepts only bounded JPEG, PNG and WebP uploads", () => {
    expect(() =>
      validateAvatarFile({ size: 5 * 1024 * 1024, type: "image/png" }),
    ).not.toThrow();
    expect(() =>
      validateAvatarFile({ size: 5 * 1024 * 1024 + 1, type: "image/jpeg" }),
    ).toThrow("5 MB");
    expect(() =>
      validateAvatarFile({ size: 50, type: "image/svg+xml" }),
    ).toThrow("PNG");
  });
  it("encodes a cropped photo under the transport size limit with a lower resolution fallback", () => {
    const drawImage = vi.fn(),
      toDataURL = vi.fn(
        (_type: string, quality: number) =>
          `data:image/jpeg;base64,${"A".repeat(quality > 0.6 ? 50000 : 40000)}`,
      );
    const canvas = {
      width: 0,
      height: 0,
      getContext: () => ({ drawImage, fillRect: vi.fn(), fillStyle: "" }),
      toDataURL,
    };
    const photo = {
      naturalWidth: 1200,
      naturalHeight: 800,
    } as HTMLImageElement;
    const result = encodeAvatar(
      photo,
      { zoom: 1, x: 0, y: 0 },
      () => canvas as unknown as HTMLCanvasElement,
    );
    expect(result.length).toBeLessThan(44000);
    expect(drawImage.mock.calls[0]?.slice(1, 5)).toEqual([200, 0, 800, 800]);
    expect(toDataURL).toHaveBeenCalledWith("image/jpeg", 0.56);
  });
});
