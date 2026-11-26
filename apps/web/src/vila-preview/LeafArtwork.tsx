export function LeafMark() {
  return (
    <svg viewBox="0 0 40 40" fill="none" aria-hidden="true">
      <circle
        cx="20"
        cy="20"
        r="16"
        stroke="currentColor"
        strokeWidth="2"
        opacity=".45"
      />
      <path
        d="M11 27C10 14 19 10 30 10c0 12-6 20-16 18m0 0 12-13"
        stroke="currentColor"
        strokeWidth="2.6"
        strokeLinecap="round"
        strokeLinejoin="round"
      />
    </svg>
  );
}
export function LeafArtwork() {
  return (
    <div className="o-leaf-art" aria-hidden="true">
      <svg viewBox="0 0 180 100" fill="none">
        <ellipse
          cx="90"
          cy="88"
          rx="48"
          ry="6"
          fill="currentColor"
          opacity=".09"
        />
        <path
          d="M39 15 129 9q9 0 10 9l5 51q0 7-8 7L45 81q-8 0-9-8l-5-48q-1-9 8-10Z"
          fill="var(--card)"
          stroke="currentColor"
          strokeWidth="2"
        />
        <path d="m36 32 101-7 2 20-101 7Z" fill="currentColor" opacity=".16" />
        <path
          d="m65 37 14 2m16-4 13-3"
          stroke="currentColor"
          strokeWidth="4"
          strokeLinecap="round"
        />
        <path
          d="m81 77-1 10m-14 0h44M142 20q16 2 16 18m-12-26q23 4 24 26"
          stroke="currentColor"
          strokeWidth="2"
          strokeLinecap="round"
        />
        <path
          d="M78 66c-2-12 6-20 22-20 0 13-7 21-17 20m0 0 11-14"
          stroke="currentColor"
          strokeWidth="2"
          strokeLinecap="round"
        />
      </svg>
      <span>
        <i /> AO VIVO
      </span>
    </div>
  );
}
