import { useCallback, useEffect, useRef, useState } from "react";
import type { FormEvent } from "react";
import type { Promotion, PromotionInput } from "../../../../shared/offers.ts";
import { api } from "../../shared/services/api.ts";
import { errorMessage } from "../../shared/types.ts";
import { useText } from "../../shared/i18n/HomeLocale.tsx";
import { uiLocale } from "../../shared/i18n/locale.ts";
import EmptyState from "../../shared/ui/EmptyState.tsx";
import Icon from "../../shared/ui/Icon.tsx";
import Modal from "../../shared/ui/Modal.tsx";
import AdminIconButton from "./AdminIconButton.tsx";
import PromoShare from "./PromoShare.tsx";

const blank: PromotionInput = {
  code: "",
  percent: 10,
  active: true,
  expires: "",
};

/** Codes promotionnels : création, activation, diffusion et suppression. */
export default function PromotionsAdmin() {
  const tr = useText();
  const [items, setItems] = useState<Promotion[] | null>(null);
  const [form, setForm] = useState<PromotionInput>(blank);
  const [editing, setEditing] = useState("");
  const [message, setMessage] = useState<{
    text: string;
    error?: boolean;
  } | null>(null);
  const [busy, setBusy] = useState(false);
  const [deleting, setDeleting] = useState<Promotion | null>(null);
  const [sharing, setSharing] = useState<Promotion | null>(null);
  const formElement = useRef<HTMLFormElement>(null);
  // L’heure de la dernière lecture : elle sépare les affichages programmés des autres.
  const [now, setNow] = useState(() => Date.now());
  const refresh = useCallback(
    (signal?: AbortSignal) =>
      api.promotions(signal).then(
        (list) => {
          setNow(Date.now());
          setItems(list);
        },
        (failure) => {
          if (!signal?.aborted)
            setMessage({ text: errorMessage(failure), error: true });
        },
      ),
    [],
  );
  useEffect(() => {
    const controller = new AbortController();
    void refresh(controller.signal);
    return () => controller.abort();
  }, [refresh]);
  // Un affichage programmé change d’état à son échéance, même si la page reste ouverte.
  const nextDisplay = items
    ?.map((item) => (item.displayAt ? new Date(item.displayAt).getTime() : 0))
    .filter((time) => time > now)
    .sort((a, b) => a - b)[0];
  useEffect(() => {
    if (!nextDisplay) return;
    const timer = setTimeout(
      () => void refresh(),
      Math.min(Math.max(nextDisplay - Date.now() + 500, 0), 2147483647),
    );
    return () => clearTimeout(timer);
  }, [nextDisplay, refresh]);
  const reset = () => {
    setEditing("");
    setForm(blank);
  };
  /** Exécute une action, relit la liste et confirme ; l’erreur de l’API s’affiche telle quelle. */
  async function act(work: () => Promise<unknown>, text: string) {
    setBusy(true);
    try {
      await work();
      await refresh();
      setMessage({ text });
      return true;
    } catch (failure) {
      setMessage({ text: errorMessage(failure), error: true });
      return false;
    } finally {
      setBusy(false);
    }
  }
  async function submit(event: FormEvent) {
    event.preventDefault();
    if (
      await act(
        () => api.savePromotion(form, editing || undefined),
        "Code promotionnel enregistré.",
      )
    )
      reset();
  }
  const date = (value: string) =>
    new Date(value + "T12:00:00").toLocaleDateString(uiLocale());
  return (
    <section className="promo-admin">
      <p>
        {tr(
          "Réductions à saisir à l’inscription pour les offres Anivaya+ et Famille. Un seul code par inscription.",
        )}
      </p>
      <form className="offer-box" ref={formElement} onSubmit={submit}>
        <h2>{tr(editing ? "Modifier le code" : "Créer un code promo")}</h2>
        <div className="promo-form-grid">
          <label>
            {tr("Code")}
            <input
              required
              pattern="[A-Za-z0-9_\-]{3,32}"
              maxLength={32}
              autoComplete="off"
              spellCheck={false}
              value={form.code}
              onChange={(event) =>
                setForm({ ...form, code: event.target.value.toUpperCase() })
              }
            />
          </label>
          <label>
            {tr("Réduction (%)")}
            <input
              type="number"
              min="1"
              max="100"
              step="1"
              required
              value={form.percent}
              onChange={(event) =>
                setForm({ ...form, percent: Number(event.target.value) })
              }
            />
          </label>
        </div>
        <label>
          {tr("Utilisable à l’inscription jusqu’au (facultatif)")}
          <input
            type="date"
            aria-describedby="promo-date-help"
            value={form.expires}
            onChange={(event) =>
              setForm({ ...form, expires: event.target.value })
            }
          />
        </label>
        <small id="promo-date-help">
          {tr(
            "Sans date choisie, le code reste utilisable sans limite de date.",
          )}
        </small>
        <p>
          {tr(
            "La réduction s’applique à chaque renouvellement de l’abonnement.",
          )}
        </p>
        <label className="promo-check">
          <input
            type="checkbox"
            checked={form.active}
            onChange={(event) =>
              setForm({ ...form, active: event.target.checked })
            }
          />{" "}
          {tr("Code actif")}
        </label>
        <div className="promo-actions">
          <button className="button" type="submit" disabled={busy}>
            <Icon name="check" />
            {tr("Enregistrer")}
          </button>
          <button
            type="button"
            className="button outline cancel"
            onClick={reset}
          >
            {tr("Annuler")}
          </button>
        </div>
      </form>
      <p
        role={message?.error ? "alert" : "status"}
        className={message?.error ? "promo-error" : undefined}
      >
        {message && tr(message.text)}
      </p>
      <div className="promo-list">
        {items && !items.length && (
          <EmptyState
            kind="data"
            title="Aucun code promotionnel"
            description="Créez votre premier code ci-dessus."
          />
        )}
        {items?.map((item) => {
          const scheduled =
            !!item.displayAt && new Date(item.displayAt).getTime() > now;
          return (
            <article key={item.id}>
              <div>
                <h3>{item.code}</h3>
                <p>
                  <strong>−{item.percent} %</strong> ·{" "}
                  <span
                    className={
                      "promo-status " + (item.active ? "is-active" : "")
                    }
                  >
                    {tr(item.active ? "Actif" : "Désactivé")}
                  </span>
                </p>
                <p>
                  {tr("Chaque renouvellement")} ·{" "}
                  {item.expires
                    ? tr("Jusqu’au {0}", [date(item.expires)])
                    : tr("Sans date limite")}
                </p>
                <p>
                  {tr("{0} / {1} utilisations", [
                    item.uses,
                    item.maxUses ?? "∞",
                  ])}
                  {item.publishedAt &&
                    " · " +
                      (scheduled
                        ? tr("Affichage programmé le {0}", [
                            new Date(item.displayAt!).toLocaleString(
                              uiLocale(),
                              {
                                dateStyle: "short",
                                timeStyle: "short",
                              },
                            ),
                          ])
                        : tr(
                            item.audience === "user"
                              ? "Affiché à {0}"
                              : "Affiché aux particuliers",
                            [item.recipient],
                          ))}
                </p>
              </div>
              <div className="promo-row-actions">
                <AdminIconButton
                  icon="edit"
                  label={tr("Modifier") + " — " + item.code}
                  onClick={() => {
                    setForm({
                      code: item.code,
                      percent: item.percent,
                      active: item.active,
                      expires: item.expires,
                    });
                    setEditing(item.id);
                    setMessage(null);
                    formElement.current?.scrollIntoView({
                      block: "center",
                      behavior: matchMedia("(prefers-reduced-motion: reduce)")
                        .matches
                        ? "instant"
                        : "smooth",
                    });
                  }}
                />
                <AdminIconButton
                  icon={item.active ? "pause" : "check"}
                  disabled={busy}
                  label={
                    tr(item.active ? "Désactiver" : "Activer") +
                    " — " +
                    item.code
                  }
                  onClick={async () => {
                    const active = !item.active;
                    const done = await act(
                      () =>
                        api.savePromotion(
                          {
                            code: item.code,
                            percent: item.percent,
                            expires: item.expires,
                            active,
                          },
                          item.id,
                        ),
                      active ? "Code activé." : "Code désactivé.",
                    );
                    if (done && editing === item.id)
                      setForm((f) => ({ ...f, active }));
                  }}
                />
                <AdminIconButton
                  icon="share"
                  label={tr("Partager / publier") + " — " + item.code}
                  onClick={() => setSharing(item)}
                />
                <AdminIconButton
                  icon="trash"
                  danger
                  label={tr("Supprimer") + " — " + item.code}
                  onClick={() => setDeleting(item)}
                />
              </div>
            </article>
          );
        })}
      </div>
      {deleting && (
        <Modal
          busy={busy}
          onClose={() => setDeleting(null)}
          labelledBy="delete-promo-title"
          className="promo-delete-dialog"
        >
          <h2 id="delete-promo-title">
            {tr("Supprimer {0} ?", [deleting.code])}
          </h2>
          <p>
            {tr(
              "Ce code ne pourra plus être utilisé à l’inscription. Les réductions déjà accordées aux abonnements restent inchangées.",
            )}
          </p>
          <div className="promo-actions">
            <button
              type="button"
              className="button danger"
              disabled={busy}
              onClick={async () => {
                await act(
                  () => api.deletePromotion(deleting.id),
                  "Code supprimé.",
                );
                if (editing === deleting.id) reset();
                setDeleting(null);
              }}
            >
              <Icon name="trash" />
              {tr("Supprimer")}
            </button>
            <button
              type="button"
              className="button outline cancel"
              disabled={busy}
              onClick={() => setDeleting(null)}
            >
              {tr("Annuler")}
            </button>
          </div>
        </Modal>
      )}
      {sharing && (
        <PromoShare
          promo={sharing}
          onClose={() => setSharing(null)}
          onSaved={async () => {
            await refresh();
            setMessage({ text: "Affichage du code enregistré." });
          }}
        />
      )}
    </section>
  );
}
