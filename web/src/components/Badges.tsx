import {
  Archive,
  Clock,
  HelpCircle,
  Landmark,
  Lock,
  Radio,
  Trash2,
} from "lucide-react";
import {
  confidenceLabel,
  estimatedStatusLabel,
  isPrivateOwner,
  ROLE_LABELS,
  statusLabel,
  type RegistryStatus,
} from "@/lib/format";

export function StatusBadge({ status }: { status: RegistryStatus }) {
  const styles: Record<RegistryStatus, { text: string; dot: string }> = {
    faa_active: {
      text: "text-status-airworthy",
      dot: "bg-status-airworthy",
    },
    opensky_only: {
      text: "text-status-stored",
      dot: "bg-status-stored",
    },
    deregistered: {
      text: "text-status-static",
      dot: "bg-status-static",
    },
  };
  const s = styles[status];

  return (
    <span
      className={`inline-flex items-center gap-1.5 font-mono text-[11px] font-medium uppercase tracking-[0.5px] ${s.text}`}
    >
      <span className={`w-1.5 h-1.5 rounded-full ${s.dot}`} aria-hidden="true" />
      {statusLabel(status)}
    </span>
  );
}

export function EstimatedStatusBadge({
  status,
  confidence,
  showConfidence = true,
}: {
  status: string | null | undefined;
  confidence?: string | null | undefined;
  showConfidence?: boolean;
}) {
  const key = (status ?? "").trim().toLowerCase();
  const label = estimatedStatusLabel(key || null);
  const confText = confidence ? confidenceLabel(confidence) : null;

  const styleMap: Record<string, string> = {
    active:
      "border-status-airworthy/60 text-status-airworthy bg-status-airworthy/5",
    stored: "border-status-stored/60 text-status-stored bg-status-stored/5",
    retired: "border-status-static/70 text-status-static bg-surface-low",
    museum: "border-outline text-on-surface bg-surface-low",
    scrapped: "border-secondary/60 text-secondary bg-secondary/5",
    unknown: "border-outline-variant text-on-surface-variant bg-surface-low/50",
  };
  const pillStyle =
    styleMap[key] ??
    "border-outline-variant text-on-surface-variant bg-surface-low/40";

  let Icon = HelpCircle;
  if (key === "active") Icon = Radio;
  else if (key === "stored") Icon = Archive;
  else if (key === "retired") Icon = Clock;
  else if (key === "museum") Icon = Landmark;
  else if (key === "scrapped") Icon = Trash2;

  const tooltip = key
    ? `Estimated current use: ${label}${confText ? ` (${confText} confidence)` : ""} — separate from registry listings and static built-as role`
    : "Estimated current use has not been computed yet";

  return (
    <span
      title={tooltip}
      className={`inline-flex items-center gap-1.5 px-2 py-0.5 rounded-full border border-dashed font-mono text-[10px] font-medium uppercase tracking-[0.4px] whitespace-nowrap ${pillStyle}`}
    >
      <Icon className="w-3 h-3 shrink-0" aria-hidden="true" />
      <span>{label}</span>
      {showConfidence && key && confText && (
        <span className="opacity-75" aria-label={`${confText} confidence`}>
          · {confText}
        </span>
      )}
    </span>
  );
}

export function RoleBadge({ role }: { role: string | null | undefined }) {
  const key = (role || "other").toLowerCase();
  const label = ROLE_LABELS[key] ?? key;

  return (
    <span
      title="Static built-as variant role (separate from current operational status)"
      className="inline-flex items-center px-2 py-0.5 rounded-[2px] border border-outline-variant bg-surface-low text-on-surface-variant font-mono text-[11px] uppercase tracking-[0.4px]"
    >
      {label}
    </span>
  );
}

export function OperatorName({ name }: { name: string | null | undefined }) {
  if (!name) {
    return <span className="text-on-surface-variant">—</span>;
  }
  if (isPrivateOwner(name)) {
    return (
      <span
        className="inline-flex items-center gap-1.5 text-on-surface-variant"
        title="Private individuals' names and addresses from the FAA registry are never stored or displayed."
      >
        <Lock className="w-3 h-3 shrink-0 text-outline" aria-hidden="true" />
        <span>{name}</span>
      </span>
    );
  }
  return <span className="text-on-surface">{name}</span>;
}
