import { useText } from "../i18n/HomeLocale.tsx";
import TabScroller from "./TabScroller.tsx";
import Icon from "./Icon.tsx";
/**
 * Onglets accessibles : flèches gauche/droite, Début et Fin.
 * Chaque onglet `clé` contrôle le panneau `panel-clé`.
 */
export default function Tabs<K extends string>({
  label,
  tabs,
  active,
  onChange,
  animated = false,
  className = "",
  icons,
  vertical = false,
}: {
  label: string;
  tabs: readonly (readonly [K, string])[];
  active: K;
  onChange: (key: K) => void;
  /** Transition latérale du soulignement (désactivée en mouvement réduit). */
  animated?: boolean;
  className?: string;
  /** Icône facultative de chaque onglet. */
  icons?: Partial<Record<K, string>>;
  /** Menu en colonne sur grand écran : les flèches haut et bas changent aussi d’onglet. */
  vertical?: boolean;
}) {
  const tr = useText();
  const keys = tabs.map(([key]) => key);
  function select(key: K) {
    onChange(key);
    document.getElementById("tab-" + key)?.focus();
  }
  return (
    <TabScroller
      as="div"
      className={[animated ? "animated" : "", className].join(" ").trim()}
      role="tablist"
      aria-label={tr(label)}
    >
      {tabs.map(([key, text], index) => (
        <button
          key={key}
          type="button"
          id={"tab-" + key}
          role="tab"
          aria-controls={"panel-" + key}
          aria-selected={active === key}
          tabIndex={active === key ? 0 : -1}
          onClick={() => onChange(key)}
          onKeyDown={(event) => {
            const target = {
              Home: 0,
              End: keys.length - 1,
              ArrowLeft: (index + keys.length - 1) % keys.length,
              ArrowRight: (index + 1) % keys.length,
              ...(vertical && {
                ArrowUp: (index + keys.length - 1) % keys.length,
                ArrowDown: (index + 1) % keys.length,
              }),
            }[event.key];
            if (target === undefined) return;
            event.preventDefault();
            select(keys[target]);
          }}
        >
          {icons?.[key] && <Icon name={icons[key]} />}
          {tr(text)}
        </button>
      ))}
    </TabScroller>
  );
}
