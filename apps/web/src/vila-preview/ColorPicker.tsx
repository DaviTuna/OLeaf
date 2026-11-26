import {overlayHost} from "./overlay-host";
import {
  useEffect,
  useLayoutEffect,
  useRef,
  useState,
  type PointerEvent,
} from "react";
import { createPortal } from "react-dom";
import { hexHsv, hsvHex } from "./color";
import { normalizeHex } from "./appearance";
export function ColorPicker({
  color,
  anchor,
  onPreview,
  onSave,
  onCancel,
}: {
  color: string;
  anchor: HTMLElement | null;
  onPreview(hex: string): void;
  onSave(): void;
  onCancel(): void;
}) {
  const [hsv, setHsv] = useState(() => hexHsv(color)),
    [hex, setHex] = useState(color),
    [position, setPosition] = useState({ top: 0, left: 0 }),
    ref = useRef<HTMLDivElement>(null);
  const update = (next: typeof hsv) => {
    setHsv(next);
    const value = hsvHex(next.h, next.s, next.v);
    setHex(value);
    onPreview(value);
  };
  useLayoutEffect(() => {
    const place = () => {
      const rect = anchor?.getBoundingClientRect();
      if (!rect || !ref.current) return;
      const height = ref.current.offsetHeight,
        width = ref.current.offsetWidth;
      setPosition({
        left: Math.max(
          12,
          Math.min(window.innerWidth - width - 12, rect.right - width),
        ),
        top: Math.max(
          12,
          Math.min(
            window.innerHeight - height - 12,
            window.innerHeight - rect.bottom >= height + 14
              ? rect.bottom + 10
              : rect.top - height - 10,
          ),
        ),
      });
    };
    place();
    const observer = new ResizeObserver(place);
    if (ref.current) observer.observe(ref.current);
    window.addEventListener("resize", place);
    window.addEventListener("scroll", place, true);
    return () => {
      observer.disconnect();
      window.removeEventListener("resize", place);
      window.removeEventListener("scroll", place, true);
    };
  }, [anchor]);
  useEffect(() => {
    const key = (e: KeyboardEvent) => {
      if (e.key === "Escape") {
        e.preventDefault();
        onCancel();
      }
    };
    const outside = (e: globalThis.PointerEvent) => {
      if (
        !ref.current?.contains(e.target as Node) &&
        !anchor?.contains(e.target as Node)
      )
        onCancel();
    };
    document.addEventListener("keydown", key);
    document.addEventListener("pointerdown", outside);
    return () => {
      document.removeEventListener("keydown", key);
      document.removeEventListener("pointerdown", outside);
    };
  }, [onCancel, anchor]);
  const move = (e: PointerEvent<HTMLDivElement>) => {
    const r = e.currentTarget.getBoundingClientRect();
    update({
      ...hsv,
      s: Math.max(0, Math.min(1, (e.clientX - r.left) / r.width)),
      v: 1 - Math.max(0, Math.min(1, (e.clientY - r.top) / r.height)),
    });
  };
  const rgb = [1, 3, 5].map((n) =>
    parseInt(hsvHex(hsv.h, hsv.s, hsv.v).slice(n, n + 2), 16),
  );
  return createPortal(
    <div
      ref={ref}
      className="o-color-picker"
      data-modal-layer
      role="dialog"
      aria-label="Escolher cor de destaque"
      style={position}
    >
      <div
        className="o-color-square"
        role="slider"
        tabIndex={0}
        aria-label="Saturação e brilho"
        aria-valuemin={0}
        aria-valuemax={100}
        aria-valuenow={Math.round(hsv.s * 100)}
        aria-valuetext={hex}
        style={{ backgroundColor: hsvHex(hsv.h, 1, 1) }}
        onPointerDown={(e) => {
          e.currentTarget.setPointerCapture(e.pointerId);
          move(e);
        }}
        onPointerMove={(e) => {
          if (e.currentTarget.hasPointerCapture(e.pointerId)) move(e);
        }}
        onKeyDown={(e) => {
          if (
            ["ArrowLeft", "ArrowRight", "ArrowUp", "ArrowDown"].includes(e.key)
          ) {
            e.preventDefault();
            update({
              ...hsv,
              s: Math.max(
                0,
                Math.min(
                  1,
                  hsv.s +
                    (e.key === "ArrowRight"
                      ? 0.02
                      : e.key === "ArrowLeft"
                        ? -0.02
                        : 0),
                ),
              ),
              v: Math.max(
                0,
                Math.min(
                  1,
                  hsv.v +
                    (e.key === "ArrowUp"
                      ? 0.02
                      : e.key === "ArrowDown"
                        ? -0.02
                        : 0),
                ),
              ),
            });
          }
        }}
      >
        <span
          style={{ left: hsv.s * 100 + "%", top: (1 - hsv.v) * 100 + "%" }}
        />
      </div>
      <label className="o-field">
        Tonalidade
        <input
          className="o-hue"
          type="range"
          min="0"
          max="359"
          aria-label="Tonalidade"
          value={hsv.h}
          onChange={(e) => update({ ...hsv, h: Number(e.target.value) })}
        />
      </label>
      <div className="o-color-value">
        <span style={{ backgroundColor: hsvHex(hsv.h, hsv.s, hsv.v) }} />
        <label className="o-field">
          HEX opcional
          <input
            className="input"
            aria-label="HEX"
            value={hex}
            maxLength={7}
            onChange={(e) => {
              setHex(e.target.value);
              const valid = normalizeHex(e.target.value);
              if (valid) {
                setHsv(hexHsv(valid));
                onPreview(valid);
              }
            }}
          />
        </label>
      </div>
      <details className="o-rgb">
        <summary>Valores RGB</summary>
        <div>
          {["R", "G", "B"].map((label, i) => (
            <label className="o-field" key={label}>
              {label}
              <input
                className="input"
                type="number"
                min="0"
                max="255"
                value={rgb[i]}
                aria-label={"Cor " + label}
                onChange={(e) => {
                  const next = [...rgb];
                  next[i] = Math.max(
                    0,
                    Math.min(255, Number(e.target.value) || 0),
                  );
                  const value =
                    "#" +
                    next
                      .map((n) => Math.round(n).toString(16).padStart(2, "0"))
                      .join("")
                      .toUpperCase();
                  setHex(value);
                  setHsv(hexHsv(value));
                  onPreview(value);
                }}
              />
            </label>
          ))}
        </div>
      </details>
      <div className="o-color-footer">
        <button className="btn ghost sm" onClick={onCancel}>
          Cancelar
        </button>
        <button
          className="btn primary sm"
          onClick={onSave}
          disabled={!normalizeHex(hex)}
        >
          Salvar cor
        </button>
      </div>
    </div>,
    overlayHost()!,
  );
}
