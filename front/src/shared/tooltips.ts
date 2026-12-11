/**
 * Infobulle commune des boutons à icône (formulaires, filtres, tableaux…).
 *
 * Elle s'affiche au survol à la souris et au focus clavier, au-dessus du bouton (ou en dessous
 * faute de place), avec le libellé accessible du bouton : `data-tooltip`, sinon `aria-label`,
 * sinon `title`. Seuls les contrôles sans texte visible en ont une, pour ne pas répéter un
 * libellé déjà lu. L'infobulle native du navigateur est mise de côté pendant l'affichage.
 * Rien ne s'affiche au toucher : sur mobile, le libellé reste annoncé par les lecteurs d'écran.
 */
const TARGET = "button, a[href], [role='button'], summary";
const DELAY = 350;
const GAP = 8;
const MARGIN = 8;

/**
 * Texte court : l'action seule. Le libellé accessible complet (« Modifier Carnet de santé »,
 * « Annuler l'invitation — nom ») reste lu par les lecteurs d'écran ; la bulle préfère un
 * libellé court (`data-tooltip`, puis `title`) et retire sinon la précision après « — ».
 */
function labelOf(element: HTMLElement) {
  const short =
    element.dataset.tooltip ||
    element.getAttribute("title") ||
    element.dataset.nativeTitle;
  if (short?.trim()) return short.trim();
  return (element.getAttribute("aria-label") || "").split(" — ")[0].trim();
}

/** Contrôle à icône seule : aucun texte visible, mais un libellé. */
function iconOnly(element: HTMLElement) {
  if (element.dataset.tooltip) return true;
  if (element.dataset.tooltip === "") return false;
  // Les liens étirés sur toute une carte n'en ont pas : seule une icône justifie la bulle.
  const { width, height } = element.getBoundingClientRect();
  const z = Number(document.documentElement.style.zoom) || 1;
  if (width > 72 * z || height > 72 * z) return false;
  return !element.innerText?.trim() && Boolean(labelOf(element));
}

export function startTooltips() {
  const tip = document.createElement("div");
  tip.className = "ui-tooltip";
  tip.setAttribute("role", "tooltip");
  tip.id = "ui-tooltip";
  // Les fenêtres (<dialog> ouvert avec showModal) passent dans la couche supérieure du
  // navigateur : en popover, la bulle y passe aussi, au-dessus de la fenêtre ouverte.
  const popover = typeof tip.showPopover === "function";
  if (popover) tip.popover = "manual";
  else tip.hidden = true;
  document.body.append(tip);
  const open = () => {
    if (!popover) return void (tip.hidden = false);
    // Rouverte à chaque fois, elle repasse au-dessus d'une fenêtre ouverte entre-temps.
    if (tip.matches(":popover-open")) tip.hidePopover();
    tip.showPopover();
  };
  const close = () => {
    if (!popover) return void (tip.hidden = true);
    if (tip.matches(":popover-open")) tip.hidePopover();
  };

  let current: HTMLElement | null = null;
  let timer = 0;

  const zoom = () => Number(document.documentElement.style.zoom) || 1;

  function place(target: HTMLElement) {
    const z = zoom();
    const rect = target.getBoundingClientRect();
    tip.dataset.placement = "top";
    tip.style.left = "0px";
    tip.style.top = "0px";
    const box = tip.getBoundingClientRect();
    const width = window.innerWidth,
      height = window.innerHeight;
    let top = rect.top - box.height - GAP;
    if (top < MARGIN) {
      top = rect.bottom + GAP;
      tip.dataset.placement = "bottom";
    }
    top = Math.min(top, height - box.height - MARGIN);
    const center = rect.left + rect.width / 2;
    const left = Math.max(
      MARGIN,
      Math.min(center - box.width / 2, width - box.width - MARGIN),
    );
    // Avec le zoom des grands écrans, les positions CSS sont multipliées par ce facteur.
    tip.style.left = left / z + "px";
    tip.style.top = top / z + "px";
    tip.style.setProperty("--arrow-x", (center - left) / z + "px");
  }

  function show(target: HTMLElement) {
    const label = labelOf(target);
    if (!label) return;
    // Pas de double infobulle : le titre natif est rangé le temps de l'affichage.
    if (target.hasAttribute("title")) {
      target.dataset.nativeTitle = target.getAttribute("title")!;
      target.removeAttribute("title");
    }
    current = target;
    tip.textContent = label;
    open();
    target.setAttribute("aria-describedby", tip.id);
    place(target);
    tip.classList.add("is-visible");
  }

  function hide() {
    clearTimeout(timer);
    if (current) {
      if (current.dataset.nativeTitle !== undefined) {
        current.setAttribute("title", current.dataset.nativeTitle);
        delete current.dataset.nativeTitle;
      }
      if (current.getAttribute("aria-describedby") === tip.id)
        current.removeAttribute("aria-describedby");
    }
    current = null;
    tip.classList.remove("is-visible");
    close();
  }

  function candidate(node: EventTarget | null) {
    const element =
      node instanceof Element ? node.closest<HTMLElement>(TARGET) : null;
    return element && !element.closest("[data-no-tooltip]") && iconOnly(element)
      ? element
      : null;
  }

  const onOver = (event: PointerEvent) => {
    if (event.pointerType === "touch") return;
    const target = candidate(event.target);
    if (target === current) return;
    hide();
    if (!target) return;
    timer = window.setTimeout(() => show(target), DELAY);
  };
  const onOut = (event: PointerEvent) => {
    const next = candidate(event.relatedTarget);
    if (next && next === current) return;
    if (
      current &&
      event.relatedTarget instanceof Node &&
      current.contains(event.relatedTarget)
    )
      return;
    hide();
  };
  const onFocus = (event: FocusEvent) => {
    const target = candidate(event.target);
    hide();
    if (target && target.matches(":focus-visible")) show(target);
  };
  const onKey = (event: KeyboardEvent) => {
    if (event.key === "Escape" && current) hide();
  };

  document.addEventListener("pointerover", onOver);
  document.addEventListener("pointerout", onOut);
  document.addEventListener("pointerdown", hide);
  document.addEventListener("focusin", onFocus);
  document.addEventListener("focusout", hide);
  document.addEventListener("keydown", onKey);
  window.addEventListener("scroll", hide, true);
  window.addEventListener("resize", hide);
  window.addEventListener("hashchange", hide);

  return () => {
    hide();
    document.removeEventListener("pointerover", onOver);
    document.removeEventListener("pointerout", onOut);
    document.removeEventListener("pointerdown", hide);
    document.removeEventListener("focusin", onFocus);
    document.removeEventListener("focusout", hide);
    document.removeEventListener("keydown", onKey);
    window.removeEventListener("scroll", hide, true);
    window.removeEventListener("resize", hide);
    window.removeEventListener("hashchange", hide);
    tip.remove();
  };
}
