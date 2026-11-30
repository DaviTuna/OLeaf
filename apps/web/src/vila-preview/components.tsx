import {
  useCallback,
  useEffect,
  useId,
  useImperativeHandle,
  useLayoutEffect,
  useRef,
  useState,
  type ReactNode,
  type Ref,
} from "react";
import { Check, X } from "lucide-react";
import type { Person } from "./rooms";
import { ModalMotion } from "./motion";
import {createPortal} from 'react-dom';
import {useOverlayHost} from './overlay-host';

export function Avatar({
  person,
  small = false,
}: {
  person: Person;
  small?: boolean;
}) {
  return (
    <span
      className={`v-avatar ${person.color} ${small ? "small" : ""}`}
      title={person.name}
      aria-label={person.name}
    >
      <span>{person.initials}</span>
      {person.avatarUrl && (
        <img
          src={person.avatarUrl}
          alt=""
          onError={(event) => {
            event.currentTarget.style.display = "none";
          }}
        />
      )}
    </span>
  );
}

export type ModalHandle = { close(): void };
export function Modal({
  title,
  description,
  origin,
  returnFocus,
  motion,
  onClose,
  onClosing,
  children,
  wide = false,
  dismissible = true,
  controllerRef,
  className = "",
  artwork,
  showEyebrow = true,
}: {
  title: string;
  description?: string;
  origin: DOMRect | null;
  returnFocus?: HTMLElement;
  motion: boolean;
  onClose(): void;
  onClosing?(): void;
  children: ReactNode;
  wide?: boolean;
  dismissible?: boolean;
  controllerRef?: Ref<ModalHandle>;
  className?: string;
  artwork?: ReactNode;
  showEyebrow?: boolean;
}) {
  const host = useOverlayHost();
  const ref = useRef<HTMLDivElement>(null);
  const backdropRef = useRef<HTMLDivElement>(null),
    contentRef = useRef<HTMLDivElement>(null);
  const animator = useRef<ModalMotion | null>(null);
  const [exiting, setExiting] = useState(false);
  const onCloseRef = useRef(onClose);
  onCloseRef.current = onClose;
  const onClosingRef = useRef(onClosing);
  onClosingRef.current = onClosing;
  const enabledRef = useRef(motion);
  enabledRef.current = motion;
  const closing = useRef(false);
  const dismissibleRef = useRef(dismissible);
  dismissibleRef.current = dismissible;
  const titleId = useId(),
    descriptionId = useId();
  const close = useCallback(() => {
    if (closing.current) return;
    closing.current = true;
    setExiting(true);
    const rect = returnFocus?.isConnected
      ? returnFocus.getBoundingClientRect()
      : null;
    const visible =
      rect &&
      rect.bottom > 0 &&
      rect.top < window.innerHeight &&
      rect.right > 0 &&
      rect.left < window.innerWidth
        ? rect
        : null;
    if (!animator.current) {
      onClosingRef.current?.();
      onCloseRef.current();
      return;
    }
    void animator.current
      .close(visible, () => onClosingRef.current?.())
      .then((completed) => {
        if (completed) onCloseRef.current();
      });
  }, [returnFocus]);
  const requestClose = useCallback(() => {
    if (dismissibleRef.current) close();
  }, [close]);
  useImperativeHandle(controllerRef, () => ({ close }), [close]);
  useLayoutEffect(() => {
    if (!ref.current || !backdropRef.current || !contentRef.current) return;
    closing.current = false;
    const instance = new ModalMotion(
      {
        panel: ref.current,
        backdrop: backdropRef.current,
        content: contentRef.current,
      },
      origin,
      enabledRef.current && typeof ref.current.animate === "function",
    );
    animator.current = instance;
    instance.open();
    const finish = () => instance.finish();
    const visibility = () => {
      if (document.hidden) finish();
    };
    window.addEventListener("resize", finish);
    document.addEventListener("visibilitychange", visibility);
    return () => {
      window.removeEventListener("resize", finish);
      document.removeEventListener("visibilitychange", visibility);
      instance.destroy();
      animator.current = null;
    };
  }, [origin, host]);
  useLayoutEffect(() => {
    animator.current?.setEnabled(
      motion && typeof ref.current?.animate === "function",
    );
  }, [motion]);
  useEffect(() => {
    const opener = returnFocus;
    const firstControl =
      ref.current?.querySelector<HTMLElement>("[data-autofocus]") ??
      ref.current?.querySelector<HTMLElement>("button,input");
    firstControl?.focus({ preventScroll: true });
    const keyboard = (event: KeyboardEvent) => {
      if (document.querySelector("[data-modal-layer]:not([inert])")) return;
      if (event.key === "Escape") {
        event.preventDefault();
        event.stopPropagation();
        requestClose();
      }
      if (event.key !== "Tab" || !ref.current) return;
      const controls = Array.from(
        ref.current.querySelectorAll<HTMLElement>(
          'button:not(:disabled), input:not(:disabled), select:not(:disabled), textarea:not(:disabled), a[href], [tabindex="0"]',
        ),
      ).filter(
        (el) => !el.closest("[inert]") && el.getClientRects().length > 0,
      );
      const first = controls[0],
        last = controls.at(-1);
      if (!first || !last) {
        event.preventDefault();
        ref.current.focus();
        return;
      }
      if (!ref.current.contains(document.activeElement)) {
        event.preventDefault();
        (event.shiftKey ? last : first).focus();
        return;
      }
      if (event.shiftKey && document.activeElement === first) {
        event.preventDefault();
        last.focus();
      }
      if (!event.shiftKey && document.activeElement === last) {
        event.preventDefault();
        first.focus();
      }
    };
    const keepFocus = (event: FocusEvent) => {
      if (
        ref.current &&
        event.target instanceof Node &&
        !ref.current.contains(event.target) &&
        !(event.target instanceof Element && event.target.closest('[data-modal-layer]'))
      ) {
        (closing.current
          ? ref.current
          : (ref.current.querySelector<HTMLElement>(
              "button:not(:disabled), input:not(:disabled), select:not(:disabled), textarea:not(:disabled)",
            ) ?? ref.current)
        ).focus({ preventScroll: true });
      }
    };
    document.addEventListener("keydown", keyboard, true);
    document.addEventListener("focusin", keepFocus, true);
    return () => {
      document.removeEventListener("keydown", keyboard, true);
      document.removeEventListener("focusin", keepFocus, true);
      (opener?.isConnected
        ? opener
        : document.getElementById("main-content")
      )?.focus({ preventScroll: true });
    };
  }, [requestClose, returnFocus, host]);
  const content = (
    <div
      className="v-modal-layer"
      onPointerDown={(e) => {
        if (e.target === e.currentTarget) requestClose();
      }}
    >
      <div ref={backdropRef} className="v-backdrop" aria-hidden="true" />
      <div
        ref={ref}
        className={`v-modal${wide ? " wide" : ""} ${className}`}
        role="dialog"
        aria-modal="true"
        aria-busy={!dismissible || exiting}
        aria-labelledby={titleId}
        aria-describedby={description ? descriptionId : undefined}
        tabIndex={-1}
      >
        <div ref={contentRef} className="v-modal-content" inert={exiting}>
          <header className={artwork ? "v-art-header" : ""}>
            <div>
              {artwork}
              {showEyebrow && <span className="v-eyebrow">OLeaf</span>}
              <h2 id={titleId}>{title}</h2>
              {description && <p id={descriptionId}>{description}</p>}
            </div>
            <button
              className="v-icon-button"
              onClick={requestClose}
              aria-label="Fechar painel"
              disabled={!dismissible || exiting}
            >
              <X size={19} />
            </button>
          </header>
          {children}
        </div>
      </div>
    </div>
  );
  return host ? createPortal(content,host) : content;
}

export function Switch({
  checked,
  onChange,
  label,
  description,
}: {
  checked: boolean;
  onChange(value: boolean): void;
  label: string;
  description?: string;
}) {
  return (
    <label className="v-setting-row">
      <span>
        <strong>{label}</strong>
        {description && <small>{description}</small>}
      </span>
      <input
        className="v-switch"
        type="checkbox"
        checked={checked}
        onChange={(e) => onChange(e.target.checked)}
        aria-label={label}
      />
    </label>
  );
}

export function SourceOption({
  selected,
  title,
  description,
  icon,
  onClick,
}: {
  selected: boolean;
  title: string;
  description: string;
  icon: ReactNode;
  onClick(): void;
}) {
  return (
    <button
      className={`v-source ${selected ? "selected" : ""}`}
      aria-pressed={selected}
      onClick={onClick}
    >
      <span className="v-source-icon">{icon}</span>
      <span>
        <strong>{title}</strong>
        <small>{description}</small>
      </span>
      <span className={`v-check ${selected ? "checked" : ""}`}>
        <Check size={14} />
      </span>
    </button>
  );
}
