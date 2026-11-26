export function hsvHex(h: number, s: number, v: number) {
  const f = (n: number) => {
    const k = (n + h / 60) % 6;
    return Math.round((v - v * s * Math.max(0, Math.min(k, 4 - k, 1))) * 255)
      .toString(16)
      .padStart(2, "0");
  };
  return ("#" + f(5) + f(3) + f(1)).toUpperCase();
}
export function hexHsv(hex: string) {
  const [r, g, b] = [1, 3, 5].map(
    (i) => parseInt(hex.slice(i, i + 2), 16) / 255,
  ) as [number, number, number];
  const max = Math.max(r, g, b),
    min = Math.min(r, g, b),
    d = max - min;
  return {
    h:
      d === 0
        ? 0
        : ((max === r
            ? (g - b) / d
            : max === g
              ? (b - r) / d + 2
              : (r - g) / d + 4) *
            60 +
            360) %
          360,
    s: max ? d / max : 0,
    v: max,
  };
}
