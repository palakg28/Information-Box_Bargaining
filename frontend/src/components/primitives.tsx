import { CSSProperties, ReactNode } from "react";

// ============================================================================
// IBB Design System primitives — ported from the Claude Design handoff bundle.
// All visual styling lives in src/styles/kit.css (class names prefixed `ibb-`).
// ============================================================================

type Tone = "neutral" | "accent" | "sealed" | "success" | "danger";

export const Card = ({
  children,
  edge,
  className = "",
  style = {},
  ...rest
}: {
  children: ReactNode;
  edge?: "accent" | "success" | "danger";
  className?: string;
  style?: CSSProperties;
}) => {
  const edgeStyle: CSSProperties | undefined = edge
    ? {
        borderLeftWidth: edge === "success" || edge === "danger" ? 2 : 1,
        borderLeftStyle: "solid",
        borderLeftColor: `var(--${edge === "accent" ? "accent" : edge})`,
        paddingLeft: edge === "success" || edge === "danger" ? 21 : 22,
      }
    : undefined;
  return (
    <div className={`ibb-card ${className}`} style={{ ...edgeStyle, ...style }} {...rest}>
      {children}
    </div>
  );
};

export const Pill = ({
  tone = "neutral",
  children,
  mono = true,
}: {
  tone?: Tone;
  children: ReactNode;
  mono?: boolean;
}) => (
  <span
    className={`ibb-pill ibb-pill-${tone}`}
    style={{ fontFamily: mono ? "var(--font-mono)" : "var(--font-ui)" }}
  >
    {children}
  </span>
);

export const Btn = ({
  variant = "primary",
  children,
  onClick,
  disabled,
  type = "button",
  size = "md",
  style,
  className = "",
}: {
  variant?: "primary" | "ghost" | "text" | "danger";
  children: ReactNode;
  onClick?: () => void;
  disabled?: boolean;
  type?: "button" | "submit";
  size?: "sm" | "md";
  style?: CSSProperties;
  className?: string;
}) => (
  <button
    type={type}
    onClick={onClick}
    disabled={disabled}
    className={`ibb-btn ibb-btn-${variant} ibb-btn-${size} ${className}`}
    style={style}
  >
    {children}
  </button>
);

export const KeyValue = ({
  k,
  v,
  tone,
  last,
}: {
  k: ReactNode;
  v: ReactNode;
  tone?: Tone;
  last?: boolean;
}) => (
  <div className="ibb-kv" style={last ? { borderBottom: 0 } : undefined}>
    <span className="ibb-kv-k">{k}</span>
    <span className="ibb-kv-v" style={tone ? { color: `var(--${tone})` } : undefined}>
      {v}
    </span>
  </div>
);

export const StatusDot = ({
  tone = "accent",
  live = false,
  label,
}: {
  tone?: Tone;
  live?: boolean;
  label?: ReactNode;
}) => (
  <span className="ibb-status">
    <span className={`ibb-status-dot ibb-status-${tone} ${live ? "ibb-status-live" : ""}`} />
    {label && <span className="ibb-status-label">{label}</span>}
  </span>
);

export const MonoCap = ({
  children,
  style,
}: {
  children: ReactNode;
  style?: CSSProperties;
}) => (
  <span className="ibb-mono-cap" style={style}>
    {children}
  </span>
);

export const Tabs = <T extends string>({
  tabs,
  value,
  onChange,
}: {
  tabs: { value: T; label: string }[];
  value: T;
  onChange: (v: T) => void;
}) => (
  <div className="ibb-tabs">
    {tabs.map((t) => (
      <button
        key={t.value}
        className={`ibb-tab ${value === t.value ? "ibb-tab-active" : ""}`}
        onClick={() => onChange(t.value)}
      >
        {t.label}
      </button>
    ))}
  </div>
);

export const Input = ({
  value,
  onChange,
  placeholder,
  mono,
  type = "text",
  suffix,
  onKeyDown,
}: {
  value: string;
  onChange: (v: string) => void;
  placeholder?: string;
  mono?: boolean;
  type?: string;
  suffix?: ReactNode;
  onKeyDown?: (e: React.KeyboardEvent<HTMLInputElement>) => void;
}) => (
  <div className="ibb-input-wrap">
    <input
      type={type}
      className={`ibb-input ${mono ? "ibb-input-mono" : ""}`}
      value={value}
      onChange={(e) => onChange(e.target.value)}
      placeholder={placeholder}
      onKeyDown={onKeyDown}
    />
    {suffix}
  </div>
);

export const Textarea = ({
  value,
  onChange,
  placeholder,
  rows = 4,
  mono,
}: {
  value: string;
  onChange: (v: string) => void;
  placeholder?: string;
  rows?: number;
  mono?: boolean;
}) => (
  <textarea
    rows={rows}
    className={`ibb-input ${mono ? "ibb-input-mono" : ""}`}
    value={value}
    onChange={(e) => onChange(e.target.value)}
    placeholder={placeholder}
    style={{ resize: "vertical", minHeight: rows * 20 }}
  />
);

// Inline icons (Lucide outlines)
const ICON_PATHS: Record<string, JSX.Element> = {
  "arrow-right": (
    <>
      <path d="M5 12h14" />
      <path d="m12 5 7 7-7 7" />
    </>
  ),
  "arrow-left": (
    <>
      <path d="M19 12H5" />
      <path d="m12 19-7-7 7-7" />
    </>
  ),
  x: (
    <>
      <path d="M18 6 6 18" />
      <path d="m6 6 12 12" />
    </>
  ),
  eye: (
    <>
      <path d="M2.062 12.348a1 1 0 0 1 0-.696 10.75 10.75 0 0 1 19.876 0 1 1 0 0 1 0 .696 10.75 10.75 0 0 1-19.876 0" />
      <circle cx="12" cy="12" r="3" />
    </>
  ),
  "eye-off": (
    <>
      <path d="M10.733 5.076a10.744 10.744 0 0 1 11.205 6.575 1 1 0 0 1 0 .696 10.747 10.747 0 0 1-1.444 2.49" />
      <path d="M14.084 14.158a3 3 0 0 1-4.242-4.242" />
      <path d="M17.479 17.499a10.75 10.75 0 0 1-15.417-5.151 1 1 0 0 1 0-.696 10.75 10.75 0 0 1 4.446-5.143" />
      <path d="m2 2 20 20" />
    </>
  ),
  copy: (
    <>
      <rect width="14" height="14" x="8" y="8" rx="2" />
      <path d="M4 16c-1.1 0-2-.9-2-2V4c0-1.1.9-2 2-2h10c1.1 0 2 .9 2 2" />
    </>
  ),
  check: <path d="M20 6 9 17l-5-5" />,
  plus: (
    <>
      <path d="M5 12h14" />
      <path d="M12 5v14" />
    </>
  ),
  alert: (
    <>
      <path d="m21.73 18-8-14a2 2 0 0 0-3.48 0l-8 14A2 2 0 0 0 4 21h16a2 2 0 0 0 1.73-3" />
      <path d="M12 9v4" />
      <path d="M12 17h.01" />
    </>
  ),
  circle: <circle cx="12" cy="12" r="10" />,
  "log-out": (
    <>
      <path d="m16 17 5-5-5-5" />
      <path d="M21 12H9" />
      <path d="M9 21H5a2 2 0 0 1-2-2V5a2 2 0 0 1 2-2h4" />
    </>
  ),
};

export const Icon = ({ name, size = 16 }: { name: string; size?: number }) => (
  <svg
    xmlns="http://www.w3.org/2000/svg"
    width={size}
    height={size}
    viewBox="0 0 24 24"
    fill="none"
    stroke="currentColor"
    strokeWidth="1.5"
    strokeLinecap="round"
    strokeLinejoin="round"
  >
    {ICON_PATHS[name]}
  </svg>
);

export const Logo = ({ size = 20, withWord = true }: { size?: number; withWord?: boolean }) => (
  <span className="ibb-logo">
    <svg width={size} height={size} viewBox="0 0 32 32" fill="none">
      <g stroke="currentColor" strokeWidth="1.25" fill="none">
        <rect x="5.5" y="5.5" width="21" height="21" rx="2.5" />
        <line x1="5.5" y1="12" x2="5.5" y2="20" />
        <line x1="26.5" y1="12" x2="26.5" y2="20" />
        <rect x="12" y="12" width="8" height="8" rx="1" fill="currentColor" fillOpacity="0.18" />
      </g>
    </svg>
    {withWord && <span className="ibb-logo-word">IBB</span>}
  </span>
);

export const HR = () => <hr className="ibb-hr" />;
