import {overlayHost} from "./overlay-host";
import { Check, ChevronDown } from "lucide-react";
import {
  type CSSProperties,
  type KeyboardEvent,
  useId,
  useLayoutEffect,
  useRef,
  useState,
} from "react";
import { createPortal } from "react-dom";
import "./animated-select.css";

type SelectOption<Value extends string> = {
  value: Value;
  label: string;
  disabled?: boolean;
};

export function AnimatedSelect<Value extends string>({
  label,
  value,
  options,
  onChange,
  motion,
}: {
  label: string;
  value: Value;
  options: readonly SelectOption<Value>[];
  onChange(value: Value): void;
  motion: boolean;
}) {
  const id = useId();
  const trigger = useRef<HTMLButtonElement>(null);
  const popup = useRef<HTMLDivElement>(null);
  const [open, setOpen] = useState(false);
  const [exiting, setExiting] = useState(false);
  const [active, setActive] = useState<Value>();
  const [position, setPosition] = useState<CSSProperties>({});
  const [above, setAbove] = useState(false);
  const enabled = options.filter((option) => !option.disabled);
  const activeIndex = enabled.findIndex((option) => option.value === active);
  const listboxId = `${id}-listbox`;
  const optionId = (option: Value) => `${id}-option-${option}`;

  useLayoutEffect(() => {
    if (!open) return;
    const place = () => {
      const anchor = trigger.current?.getBoundingClientRect();
      const menu = popup.current;
      if (!anchor || !menu) return;
      if (anchor.bottom <= 0 || anchor.top >= window.innerHeight) {
        setOpen(false);
        return;
      }
      const margin = 8;
      const gap = 5;
      const belowSpace = window.innerHeight - anchor.bottom - gap - margin;
      const aboveSpace = anchor.top - gap - margin;
      const borders = menu.offsetHeight - menu.clientHeight;
      const menuHeight = menu.scrollHeight + borders;
      const placeAbove = menuHeight > belowSpace && aboveSpace > belowSpace;
      const height = Math.max(0, placeAbove ? aboveSpace : belowSpace);
      const width = Math.min(anchor.width, window.innerWidth - 2 * margin);
      setAbove(placeAbove);
      setPosition({
        left: Math.max(margin, Math.min(anchor.left, window.innerWidth - width - margin)),
        top: placeAbove
          ? Math.max(margin, anchor.top - gap - Math.min(menuHeight, height))
          : anchor.bottom + gap,
        width,
        maxHeight: height,
      });
    };
    const dismissOutside = (event: PointerEvent) => {
      if (!(event.target instanceof Node)) return;
      if (!trigger.current?.contains(event.target) && !popup.current?.contains(event.target))
        setOpen(false);
    };
    place();
    window.addEventListener("resize", place);
    window.addEventListener("scroll", place, true);
    document.addEventListener("pointerdown", dismissOutside, true);
    return () => {
      window.removeEventListener("resize", place);
      window.removeEventListener("scroll", place, true);
      document.removeEventListener("pointerdown", dismissOutside, true);
    };
  }, [open]);

  useLayoutEffect(() => {
    if (!open || active === undefined) return;
    document.getElementById(`${id}-option-${active}`)?.scrollIntoView?.({ block: "nearest" });
  }, [active, id, open]);

  useLayoutEffect(() => {
    if (open) {
      setExiting(true);
      return;
    }
    if (!motion) { setExiting(false); return; }
    const timer = window.setTimeout(() => setExiting(false), 150);
    return () => window.clearTimeout(timer);
  }, [open, motion]);

  const show = (initial = value) => {
    setActive(enabled.find((option) => option.value === initial)?.value ?? enabled[0]?.value);
    setOpen(true);
  };
  const choose = (option: Value) => {
    setOpen(false);
    onChange(option);
  };
  const keyboard = (event: KeyboardEvent<HTMLButtonElement>) => {
    if (event.key === "Tab") {
      setOpen(false);
      return;
    }
    if (event.key === "Escape" && open) {
      event.preventDefault();
      event.stopPropagation();
      setOpen(false);
      return;
    }
    if (["ArrowDown", "ArrowUp", "Home", "End"].includes(event.key)) {
      event.preventDefault();
      const last = enabled.length - 1;
      if (!open) {
        const initial = event.key === "Home" ? enabled[0]?.value :
          event.key === "End" ? enabled[last]?.value : value;
        show(initial);
        return;
      }
      const next = event.key === "Home" ? 0 : event.key === "End" ? last :
        Math.min(last, Math.max(0, activeIndex + (event.key === "ArrowDown" ? 1 : -1)));
      setActive(enabled[next]?.value);
      return;
    }
    if (event.key === "Enter" || event.key === " ") {
      event.preventDefault();
      if (!open) show();
      else if (activeIndex >= 0 && active !== undefined) choose(active);
    }
  };

  return (
    <div className="o-field">
      <label id={`${id}-label`} htmlFor={id}>{label}</label>
      <button
        ref={trigger}
        id={id}
        type="button"
        className="o-animated-select"
        role="combobox"
        aria-labelledby={`${id}-label`}
        aria-expanded={open}
        aria-controls={open ? listboxId : undefined}
        aria-activedescendant={open && active !== undefined ? optionId(active) : undefined}
        data-motion={motion}
        onClick={() => open ? setOpen(false) : show()}
        onBlur={() => setOpen(false)}
        onKeyDown={keyboard}
      >
        <span>{options.find((option) => option.value === value)?.label}</span>
        <ChevronDown size={16} aria-hidden="true" />
      </button>
      {(open || exiting) && createPortal(
        <div
          ref={popup}
          id={listboxId}
          className="o-animated-options"
          role="listbox"
          aria-labelledby={`${id}-label`}
          inert={!open}
          data-open={open}
          data-modal-layer
          data-motion={motion}
          data-above={above}
          style={position}
        >
          {options.map((option) => (
            <div
              key={option.value}
              id={optionId(option.value)}
              className="o-animated-option"
              role="option"
              aria-selected={option.value === value}
              aria-disabled={option.disabled || undefined}
              data-active={option.value === active}
              onMouseDown={(event) => event.preventDefault()}
              onClick={() => {
                if (!option.disabled) choose(option.value);
              }}
            >
              <span>{option.label}</span>
              {option.value === value && <Check size={14} aria-hidden="true" />}
            </div>
          ))}
        </div>,
        overlayHost()!,
      )}
    </div>
  );
}
