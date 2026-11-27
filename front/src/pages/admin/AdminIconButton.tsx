import { useText } from "../../shared/i18n/HomeLocale.tsx";
import type { ButtonHTMLAttributes } from "react";
import Icon from "../../shared/ui/Icon.tsx";

export default function AdminIconButton({
  icon,
  label,
  tooltip,
  danger = false,
  className = "",
  onClick,
  ...props
}: ButtonHTMLAttributes<HTMLButtonElement> & {
  icon: string;
  label: string;
  /** Texte court de la bulle ; par défaut, le libellé sans la précision après « — ». */
  tooltip?: string;
  danger?: boolean;
}) {
  const tr = useText();
  return (
    <button
      {...props}
      onClick={onClick}
      type={props.type || "button"}
      className={`admin-icon-button ${danger ? "is-danger" : ""} ${className}`}
      aria-label={tr(label)}
      data-tooltip={tooltip ?? tr(label).split(" — ")[0]}
    >
      <Icon name={icon} />
    </button>
  );
}
