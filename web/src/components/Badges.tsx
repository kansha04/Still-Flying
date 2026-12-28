import { Lock } from "lucide-react";
import {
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
