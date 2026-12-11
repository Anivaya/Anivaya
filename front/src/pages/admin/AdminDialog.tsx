import {
  adminHistoryAction,
  adminRecordTitle,
  adminAssignee,
} from "../../../../shared/translations/admin.ts";
import { uiLocale } from "../../shared/i18n/locale.ts";
import { useText } from "../../shared/i18n/HomeLocale.tsx";
import { useAdminReadOnly } from "./AdminReadOnly.ts";
import PdfPreview from "../documents/PdfPreview.tsx";
import { useEffect, useRef, useState } from "react";
import { usePublicAvailability } from "../../shared/publicAvailability.ts";
import type {
  AdminRecord,
  AdminResource,
  AdminRole,
} from "../../../../shared/admin.ts";
import { adminRoles } from "../../../../shared/admin.ts";
import Modal from "../../shared/ui/Modal.tsx";
import SubmissionForm, { Field } from "../../shared/forms/SubmissionForm.tsx";
import type { ValidationState } from "../../shared/types.ts";
import { adminApi } from "../../shared/services/admin.ts";
import { readFile } from "../../shared/services/api.ts";
import {
  actionIcon,
  actionLabel,
  actionsFor,
  adminLink,
  isDangerAction,
  statusTone,
} from "./config.ts";
import AdminIconButton from "./AdminIconButton.tsx";

const PROOF_TYPES = ["application/pdf", "image/jpeg", "image/png"];

export function RecordBody({
  row,
  onProof,
}: {
  row: AdminRecord;
  onProof?: (id: string) => void;
}) {
  const tr = useText();
  return (
    <div className="admin-record-body">
      <p>
        <span className={`admin-badge ${statusTone(row.status)}`}>
          {tr(row.status)}
        </span>
        {row.level && (
          <span
            className={`admin-badge ${row.level === "Dossier vérifié" ? "success" : ""}`}
          >
            {tr(row.level)}
          </span>
        )}
        {row.reference && <strong> · {row.reference}</strong>}
      </p>
      <dl>
        {[
          ["E-mail", row.email],
          ["Type de compte", tr(row.accountType)],
          ["Rôle", tr(row.role)],
          ["Catégorie", tr(row.category)],
          ["Ville", row.city],
          ["Priorité", tr(row.priority)],
          ["Audience", tr(row.audience)],
          [
            "Destinataires à la diffusion",
            row.recipients !== undefined ? String(row.recipients) : "",
          ],
          ["Attribué à", adminAssignee(row.assignee, tr)],
          ["SIRET", row.siret],
          ["Nature", tr(row.kind)],
          ["Constat", tr(row.issue)],
          ["Cible", row.targetName],
          ["État de la cible", tr(row.targetStatus)],
          ["Sanction appliquée", tr(row.accountAction)],
          ["Fiches publiques", tr(row.visibility)],
          [
            "Invitation valable jusqu’au",
            row.expiresAt
              ? new Date(row.expiresAt).toLocaleString(uiLocale())
              : "",
          ],
          ["Origine", tr(row.source)],
          [
            "Reçu le",
            row.createdAt
              ? new Date(row.createdAt).toLocaleString(uiLocale())
              : "",
          ],
        ]
          .filter(([, v]) => v)
          .map(([label, value]) => (
            <div key={label}>
              <dt>{tr(label)}</dt>
              <dd>{value}</dd>
            </div>
          ))}
      </dl>
      {row.priority && (
        <p className="admin-note">
          {row.firstResponseAt
            ? tr("Première réponse le {0}", [
                new Date(row.firstResponseAt).toLocaleString(uiLocale()),
              ])
            : tr("Objectif de première réponse : {0}{1}", [
                new Date(Date.parse(row.createdAt) + 86400000).toLocaleString(
                  uiLocale(),
                ),
                row.responseLate ? tr(" · Délai de 24 h dépassé") : "",
              ])}
        </p>
      )}
      {row.resource && row.target && (
        <p>
          <a
            className="button outline"
            href={`${adminLink(row.resource)}?record=${encodeURIComponent(row.target)}`}
          >
            {tr("Ouvrir le dossier concerné →")}
          </a>
        </p>
      )}
      {row.ticketId && (
        <p>
          <a
            className="button outline"
            href={`${adminLink("tickets")}?record=${encodeURIComponent(row.ticketId)}`}
          >
            {tr("Ouvrir le ticket de support →")}
          </a>
        </p>
      )}
      {row.feedbackId && (
        <p>
          <a
            className="admin-text-button"
            href={`${adminLink("feedback")}?record=${encodeURIComponent(row.feedbackId)}`}
          >
            {tr("Consulter le retour utilisateur")}
          </a>
        </p>
      )}
      {row.importId && (
        <p>
          <a
            className="admin-text-button"
            href={`${adminLink("imports")}?record=${encodeURIComponent(row.importId)}`}
          >
            {tr("Consulter l’import concerné")}
          </a>
        </p>
      )}
      {row.targetType === "reports" && row.target && !row.resource && (
        <p>
          <a
            className="button outline"
            href={`${adminLink("reports")}?record=${encodeURIComponent(row.target)}`}
          >
            {tr("Consulter la décision initiale")}
          </a>
        </p>
      )}
      {row.message && <p className="admin-preserve">{row.message}</p>}
      {row.body && <p className="admin-preserve">{row.body}</p>}
      {row.note && <p className="admin-note">{row.note}</p>}
      {row.documents?.map((d) => (
        <article className="admin-proof" key={d.id}>
          <strong>{d.name}</strong>
          <span>
            {tr(d.status)} ·{" "}
            {d.applicable ? tr("Applicable") : tr("Non applicable")}
            {d.file ? tr(" · pièce reçue") : ""}
          </span>
          {d.expires && (
            <small>
              {tr("Valable jusqu’au ")}
              {d.expires}
            </small>
          )}
          <p>{d.note}</p>
          {onProof && (
            <button className="button outline" onClick={() => onProof(d.id)}>
              {tr("Consulter le justificatif")}
            </button>
          )}
        </article>
      ))}
      {row.versions
        ?.slice()
        .reverse()
        .map((v) => (
          <article key={v.number} className="admin-proof">
            <span className="admin-badge">
              {tr("Version ")}
              {v.number} · {tr(v.status)}
            </span>
            <h3>{v.title}</h3>
            <p>{v.summary}</p>
            <p className="admin-preserve">{v.body}</p>
            {v.review && (
              <p className="admin-note">
                {tr("Relu par ")}
                {v.review.reviewer} : {v.review.note}
              </p>
            )}
          </article>
        ))}
      {!!row.history?.length && (
        <section className="admin-timeline">
          <h3>{tr("Historique du dossier")}</h3>
          {row.history
            .slice()
            .reverse()
            .map((entry, i) => (
              <article key={i}>
                <strong>{adminHistoryAction(entry.action, tr)}</strong>
                <small>
                  {new Date(entry.date).toLocaleString(uiLocale())} ·{" "}
                  {entry.actor}
                </small>
                <p className="admin-preserve">{entry.note}</p>
              </article>
            ))}
        </section>
      )}
    </div>
  );
}
/** Pièce reçue : image affichée, PDF dans un cadre, avec le lien de téléchargement. */
function ProofPreview({
  record,
  proof,
}: {
  record: string;
  proof: { id: string; fileName?: string };
}) {
  const tr = useText();
  const url = adminApi.proofFileUrl(record, proof.id);
  const image = /\.(png|jpe?g)$/i.test(proof.fileName || "");
  return (
    <div className="admin-proof-preview">
      {image ? (
        <img src={url} alt={tr("Pièce reçue : {0}", [proof.fileName])} />
      ) : (
        <PdfPreview url={url} title={tr("Pièce reçue : {0}", [proof.fileName])} />
      )}
      <a
        className="admin-text-button"
        href={url}
        target="_blank"
        rel="noreferrer"
      >
        {tr("Ouvrir ")}
        {proof.fileName || tr("la pièce")}
        {tr(" dans un nouvel onglet")}
      </a>
    </div>
  );
}

export default function AdminDialog({
  resource,
  row,
  role,
  onClose,
  onSaved,
  initialAction = "view",
  returnLabel = "Fermer",
}: {
  resource: AdminResource;
  row: AdminRecord | null;
  role: AdminRole;
  onClose: () => void;
  onSaved: (message: string) => Promise<void>;
  initialAction?: string;
  returnLabel?: string;
}) {
  const tr = useText();
  const readOnly = useAdminReadOnly();
  const { mailDelivery } = usePublicAvailability();
  // Sans e-mail, le lien d’invitation est montré une seule fois avant de fermer la fenêtre.
  const pendingLink = useRef<string | null>(null);
  const pendingAccountExists = useRef(false);
  const submittedEmail = useRef("");
  const [invite, setInvite] = useState<{ link: string; email: string; message: string; accountExists: boolean } | null>(null);
  const [copied, setCopied] = useState(false);
  const [busy, setBusy] = useState(false),
    [action, setAction] = useState(row ? initialAction : "new"),
    [dirty, setDirty] = useState(false),
    [discard, setDiscard] = useState(false);
  useEffect(() => {
    const selector = discard
      ? ".admin-discard button"
      : ".admin-editor input,.admin-editor select,.admin-editor textarea,.admin-editor button";
    document.querySelector<HTMLElement>(selector)?.focus();
  }, [action, discard]);
  const actions = row && !readOnly ? actionsFor(resource, row, role) : [];
  const chosen = actions.find((a) => a.id === action);
  const close = () => {
    if (dirty) setDiscard(true);
    else onClose();
  };
  const title =
    action === "new"
      ? tr(
          {
            team: "Ajouter un membre",
            library: "Créer un guide",
            announcements: "Créer une annonce",
            tickets: "Créer une demande",
          }[resource as "team"] || "Créer",
        )
      : action === "edit"
        ? tr("Modifier {0}", [row?.name])
        : action.startsWith("proof-file:")
          ? tr("Joindre la pièce reçue")
          : chosen
            ? actionLabel(chosen, tr)
            : row?.name || tr("Dossier");
  const proof = row?.documents?.find((d) => action === "proof:" + d.id);
  const proofUpload = row?.documents?.find(
    (d) => action === "proof-file:" + d.id,
  );
  const viewedProof = row?.documents?.find(
    (d) => action === "proof-view:" + d.id,
  );
  const v = row?.versions?.at(-1);
  const member = resource === "team" && row && !row.invitation;
  function fields(state: ValidationState) {
    const field = (
      name: string,
      label: string,
      value = "",
      options?: readonly string[],
      multiline = false,
    ) => (
      <Field key={name} name={name} label={tr(label)} error={state.error}>
        {options ? (
          <select
            id={name}
            name={name}
            defaultValue={value || options[0]}
            {...state.invalid(name)}
          >
            {options.map((o) => (
              <option key={o} value={o}>
                {name === "assignee" ? adminAssignee(o, tr) : tr(o)}
              </option>
            ))}
          </select>
        ) : multiline ? (
          <textarea
            className="resize-none"
            style={{ resize: "none" }}
            rows={name === "body" && resource === "library" ? 10 : 4}
            id={name}
            name={name}
            defaultValue={value}
            maxLength={name === "body" ? 20000 : 3000}
            {...state.invalid(name)}
          />
        ) : (
          <input
            id={name}
            name={name}
            defaultValue={value}
            type={
              name === "email" ? "email" : name === "expires" ? "date" : "text"
            }
            maxLength={name === "summary" ? 600 : 180}
            {...state.invalid(name)}
          />
        )}
      </Field>
    );
    const editing = action === "new" || action === "save";
    return (
      <div className="admin-form-fields" onChange={() => setDirty(true)}>
        {(resource === "users" || member) && action === "edit" && (
          <>
            {field("name", "Nom affiché", row?.name)}
            {field("email", "Adresse e-mail", row?.email)}
            {resource === "users" &&
              field("accountType", "Type de compte", row?.accountType, [
                "Particulier",
                "Professionnel",
              ])}
            <p className="admin-note">
              {tr(
                "L’adresse sert à la connexion. Les droits d’administration se gèrent dans Équipe.",
              )}
            </p>
          </>
        )}
        {row &&
          [
            "publish",
            "review",
            "decide",
            "ticket",
            "delete",
            "decline",
            "unpublish",
            "reset",
            "retry",
            "incident",
            "renew",
            "cancel",
          ].includes(action) && <RecordBody row={row} />}
        {action === "delete" && (
          <p className="admin-note">
            {resource === "library"
              ? tr(
                  "Ce guide et ses versions seront supprimés, y compris sa publication éventuelle.",
                )
              : resource === "deletions"
                ? tr(
                    "Le compte, son espace, ses fiches publiques et ses sessions seront effacés définitivement. La demande ne conservera aucune donnée personnelle.",
                  )
                : resource === "users"
                  ? tr(
                      "Ce compte suspendu, son espace, ses animaux, ses documents, ses fiches publiques et ses sessions seront effacés définitivement. Cette action est irréversible.",
                    )
                  : resource === "team"
                    ? tr(
                        "Ce membre suspendu perd son accès à l’équipe, et son compte, son espace et ses sessions sont effacés définitivement. Cette action est irréversible.",
                      )
                  : tr("Ce brouillon sera supprimé.")}{" "}
            {tr("L’action restera dans l’historique.")}
          </p>
        )}
        {action === "decline" && (
          <p className="admin-note">
            {tr(
              "Le compte reste actif. Indiquez la raison communiquée à la personne.",
            )}
          </p>
        )}
        {action === "reset" && (
          <p className="admin-note">
            {tr(
              "Un lien de réinitialisation, valable une heure, est envoyé à l’adresse du compte. La demande est tracée dans l’historique.",
            )}
          </p>
        )}
        {action === "retry" && (
          <p className="admin-note">
            {tr(
              "La personne reçoit un e-mail l’invitant à importer de nouveau son document. L’échec et son motif restent consignés pour le suivi.",
            )}
          </p>
        )}
        {action === "renew" && (
          <p className="admin-note">
            {tr(
              mailDelivery
                ? "L’invitation sera valable 14 jours de plus et un nouvel e-mail d’invitation sera envoyé."
                : "L’invitation sera valable 14 jours de plus. Un nouveau lien remplacera le précédent : vous pourrez le copier pour le transmettre.",
            )}
          </p>
        )}
        {action === "cancel" && (
          <p className="admin-note">
            {tr("La personne ne recevra aucun accès à sa première connexion.")}
          </p>
        )}
        {action === "incident" &&
          field("name", "Objet du ticket", "Incident : " + row?.name)}
        {action === "ticket" && (
          <p className="admin-note">
            {tr(
              "Le ticket reprendra ce retour et permettra de répondre à l’utilisateur dans son suivi privé.",
            )}
          </p>
        )}
        {editing &&
          ["library", "announcements", "tickets"].includes(resource) &&
          field(
            "name",
            resource === "tickets" ? "Objet" : "Titre",
            v?.title || row?.name,
          )}
        {editing &&
          ["team", "tickets"].includes(resource) &&
          action === "new" &&
          field("email", "Adresse e-mail du compte", row?.email)}
        {editing &&
          resource === "team" &&
          field("role", "Rôle", row?.role || "Support", adminRoles)}
        {editing &&
          ["users", "team"].includes(resource) &&
          row &&
          field("status", "État", row.status, ["Actif", "Suspendu"])}
        {editing && resource === "library" && (
          <>
            {field("summary", "Résumé", v?.summary, undefined, true)}
            {field("body", "Contenu du guide", v?.body, undefined, true)}
          </>
        )}
        {editing &&
          resource === "announcements" &&
          field("audience", "Audience", row?.audience || "Tous", [
            "Tous",
            "Particuliers",
            "Professionnels",
          ])}
        {editing &&
          ["announcements", "tickets"].includes(resource) &&
          field("message", "Message", row?.message, undefined, true)}
        {action === "edit" && resource === "pros" && (
          <>
            {field("name", "Nom", row?.name)}
            {field("email", "E-mail", row?.email)}
            {field("city", "Ville", row?.city)}
            {field("category", "Catégorie", row?.category, [
              ...new Set([
                row?.category || "Vétérinaire",
                "Vétérinaire",
                "Toilettage",
                "Éducation",
                "Garde",
                "Nutrition",
              ]),
            ])}
            {field("body", "Présentation", row?.body, undefined, true)}
          </>
        )}
        {action === "save" && resource === "pros" && (
          <>
            <RecordBody row={row!} />
            {field("siret", "SIRET", row?.siret)}
            {field("status", "État du dossier", row?.status, [
              "À vérifier",
              "À corriger",
              "Validé",
              "Suspendu",
              "Refusé",
            ])}
          </>
        )}
        {proofUpload && (
          <>
            <p>
              {row?.name} · {proofUpload.name}
            </p>
            <Field
              name="file"
              label={tr("Pièce reçue (PDF, JPEG ou PNG, 10 Mo)")}
              error={state.error}
            >
              <input
                id="file"
                name="file"
                type="file"
                accept={PROOF_TYPES.join(",")}
                {...state.invalid("file")}
              />
            </Field>
            <p className="admin-note">
              {tr(
                "La pièce est conservée avec le dossier et consultable depuis sa fiche. Une pièce manquante passe « À examiner ».",
              )}
            </p>
          </>
        )}
        {proof && (
          <>
            {field("status", "État du justificatif", proof.status, [
              "Manquant",
              "À examiner",
              "Conforme",
              "À corriger",
              "Refusé",
            ])}
            {field(
              "applicable",
              "Pièce applicable",
              proof.applicable ? "Oui" : "Non",
              ["Oui", "Non"],
            )}
            {field("expires", "Valable jusqu’au (facultatif)", proof.expires)}
            <p className="admin-note">
              {tr(
                "Contrôle manuel du dossier. Aucune vérification automatique dans un registre officiel.",
              )}
            </p>
          </>
        )}
        {action === "review" &&
          field("status", "Décision de relecture", "Validé", [
            "Validé",
            "À corriger",
          ])}
        {action === "priority" &&
          field("priority", "Priorité", row?.priority, [
            "Normale",
            "Risque grave",
          ])}
        {action === "decide" &&
          field(
            "status",
            "Décision",
            "",
            resource === "appeals"
              ? ["Décision maintenue", "Réexamen demandé"]
              : row?.choices || ["Classé sans suite", "Signalement confirmé"],
          )}
        {action === "decide" && resource === "reports" && row?.sanctionable && (
          <>
            {field(
              "accountAction",
              "Action sur le compte signalé",
              "Aucune sanction",
              ["Aucune sanction", "Avertir le compte", "Suspendre le compte"],
            )}
            <p className="admin-note">
              {tr(
                "Une sanction n’est possible qu’avec une décision qui ne classe pas le dossier. La suspension ferme immédiatement les sessions du compte.",
              )}
            </p>
          </>
        )}
        {action === "reply" &&
          field(
            "status",
            "État",
            row?.status,
            resource === "tickets"
              ? ["Ouvert", "En cours", "Résolu", "Fermé"]
              : ["Nouveau", "À analyser", "Pris en charge", "Résolu", "Classé"],
          )}
        {action === "reply" &&
          resource === "tickets" &&
          field("assignee", "Attribuer à", row?.assignee || "Support", [
            ...new Set([
              row?.assignee || "Support",
              ...(row?.assignees || ["Support", "Administrateur"]),
            ]),
          ])}
        {action !== "new" &&
          !["read", "unread", "edit"].includes(action) &&
          !proofUpload &&
          field(
            "note",
            resource === "tickets"
              ? "Réponse enregistrée dans le suivi (sans e-mail)"
              : action === "incident"
                ? "Description de l’incident"
                : action === "reset"
                  ? "Commentaire (facultatif)"
                  : "Motif / commentaire",
            "",
            undefined,
            true,
          )}
        {proofUpload &&
          field("note", "Commentaire de réception", "", undefined, true)}
        {action === "new" && resource === "team" && (
          <p className="admin-note">
            {tr(
              mailDelivery
                ? "La personne reçoit par e-mail un lien d’invitation valable 14 jours. Elle le confirme en se connectant avec cette adresse, ou en créant son compte."
                : "Aucun e-mail n’est envoyé : un lien d’invitation valable 14 jours s’affichera, à transmettre vous-même. La personne le confirme en se connectant avec cette adresse, ou en créant son compte.",
            )}
          </p>
        )}
      </div>
    );
  }
  return (
    <Modal
      onClose={close}
      busy={busy}
      header={false}
      className="admin-dialog"
      labelledBy={discard ? "discard-title" : "action-title"}
    >
      {discard && (
        <div className="admin-discard">
          <h2 id="discard-title">{tr("Abandonner les modifications ?")}</h2>
          <p>{tr("Votre saisie n’a pas été enregistrée.")}</p>
          <div className="dialog-actions">
            <button
              className="button outline"
              autoFocus
              onClick={() => setDiscard(false)}
            >
              {tr("Continuer la modification")}
            </button>
            <button className="button danger" onClick={onClose}>
              {tr("Abandonner")}
            </button>
          </div>
        </div>
      )}
      <div className="admin-editor" hidden={discard}>
        {invite ? (
          <div className="admin-invitation-link">
            <div className="admin-dialog-heading">
              <h2 id="action-title">{tr("Lien d’invitation")}</h2>
            </div>
            <p>
              {tr(
                "Transmettez ce lien personnel à {0}. Il fonctionne une seule fois, expire dans 14 jours et ne sera plus affiché après fermeture.",
                [invite.email],
              )}
            </p>
            <p className="admin-note">{tr(invite.accountExists
              ? "Cette adresse possède déjà un compte. La personne utilisera son mot de passe actuel ; aucun nouveau mot de passe n’est créé par l’invitation."
              : "Cette adresse n’a pas encore de compte. La personne pourra le créer depuis ce lien, avec un mot de passe proposé et une fenêtre pour le copier.")}</p>
            <label htmlFor="invitation-link">{tr("Lien d’invitation")}</label>
            <input
              id="invitation-link"
              readOnly
              value={invite.link}
              onFocus={(event) => event.currentTarget.select()}
            />
            <p className="admin-invitation-status" role="status">
              {copied ? tr("Lien copié.") : ""}
            </p>
            <div className="admin-dialog-actions">
              <button
                type="button"
                className="button"
                onClick={() => {
                  void navigator.clipboard?.writeText(invite.link).then(
                    () => setCopied(true),
                    () => document.getElementById("invitation-link")?.focus(),
                  );
                }}
              >
                {tr("Copier le lien")}
              </button>
              <button type="button" className="button outline" onClick={() => void onSaved(invite.message)}>
                {tr("Terminer")}
              </button>
            </div>
          </div>
        ) : viewedProof ? (
          <>
            <div className="admin-dialog-heading">
              <h2 id="action-title">{viewedProof.name}</h2>
              <div className="admin-row-actions">
                <AdminIconButton
                  icon="back"
                  label={tr("Retour au dossier")}
                  onClick={() => setAction("view")}
                />
                <AdminIconButton
                  icon="close"
                  label={tr("Fermer le dossier")}
                  danger
                  className="admin-close"
                  onClick={close}
                />
              </div>
            </div>
            <p>{row?.name}</p>
            <span className={`admin-badge ${statusTone(viewedProof.status)}`}>
              {tr(viewedProof.status)}
            </span>
            {viewedProof.file ? (
              <ProofPreview record={row!.id} proof={viewedProof} />
            ) : (
              <p className="admin-note">
                {viewedProof.status === "Manquant"
                  ? tr(
                      "Pièce non transmise. Demandez ce justificatif au professionnel avant de valider son dossier.",
                    )
                  : tr(
                      "Le suivi de vérification est enregistré. Aucun fichier justificatif n’est joint à ce dossier.",
                    )}
              </p>
            )}
            <dl className="admin-record-facts">
              <dt>{tr("Applicabilité")}</dt>
              <dd>
                {viewedProof.applicable
                  ? tr("Applicable")
                  : tr("Non applicable")}
              </dd>
              <dt>{tr("Validité")}</dt>
              <dd>{viewedProof.expires || tr("Non renseignée")}</dd>
            </dl>
            <p>{viewedProof.note}</p>
            <h3>{tr("Historique de vérification")}</h3>
            <div className="admin-timeline">
              {viewedProof.history?.map((h, i) => (
                <article key={i}>
                  <strong>{adminHistoryAction(h.action, tr)}</strong>
                  <small>
                    {new Date(h.date).toLocaleString(uiLocale())} · {h.actor}
                  </small>
                  <p>{h.note}</p>
                </article>
              ))}
              {!viewedProof.history?.length && (
                <p>{tr("Aucun contrôle enregistré.")}</p>
              )}
            </div>
            {resource === "pros" && role === "Administrateur" && !readOnly && (
              <div className="admin-dialog-actions">
                <button
                  className="button outline"
                  onClick={() => setAction("proof-file:" + viewedProof.id)}
                >
                  {viewedProof.file
                    ? tr("Remplacer la pièce reçue")
                    : tr("Joindre la pièce reçue")}
                </button>
                <button
                  className="button"
                  onClick={() => setAction("proof:" + viewedProof.id)}
                >
                  {tr("Modifier les critères et le contrôle")}
                </button>
              </div>
            )}
          </>
        ) : action === "view" && row ? (
          <>
            <div className="admin-dialog-heading">
              <h2 id="action-title">{adminRecordTitle(resource, row, tr)}</h2>
              <AdminIconButton
                icon={returnLabel === "Fermer" ? "close" : "back"}
                label={returnLabel}
                danger={returnLabel === "Fermer"}
                className={returnLabel === "Fermer" ? "admin-close" : ""}
                onClick={onClose}
              />
            </div>
            <RecordBody
              row={row}
              onProof={(id) => setAction("proof-view:" + id)}
            />
            {resource === "users" && (
              <p className="admin-note">
                {tr(
                  "Les carnets, documents privés et mots de passe ne sont pas accessibles depuis cet écran.",
                )}
              </p>
            )}
            {/* Actions en icônes sur une ligne : les autres à gauche, les risquées à droite. */}
            <div className="admin-dialog-actions admin-record-actions">
              {[
                ...actions.filter((a) => !isDangerAction(a.id)),
                ...actions.filter((a) => isDangerAction(a.id)),
              ].map((a) => (
                <AdminIconButton
                  key={a.id}
                  icon={actionIcon(a.id, resource, a.label)}
                  label={actionLabel(a, tr)}
                  danger={isDangerAction(a.id)}
                  onClick={() => setAction(a.id)}
                />
              ))}
            </div>
          </>
        ) : (
          <SubmissionForm
            title={title}
            headerAction={
              <AdminIconButton
                icon="close"
                label={tr("Fermer le formulaire")}
                danger
                className="admin-close"
                disabled={busy}
                onClick={close}
              />
            }
            description={
              row && action !== "edit"
                ? tr(
                    "Dossier : {0}. L’action sera enregistrée dans l’historique.",
                    [row.name],
                  )
                : undefined
            }
            key={action}
            submitLabel={
              action === "new"
                ? resource === "team" ? "Inviter" : "Créer"
                : action === "edit"
                  ? "Enregistrer"
                  : proofUpload
                    ? "Enregistrer la pièce"
                    : chosen
                      ? actionLabel(chosen, tr)
                      : "Enregistrer"
            }
            busy={busy}
            setBusy={setBusy}
            onClose={() => {
              if (dirty) setDiscard(true);
              else if (row) setAction("view");
              else onClose();
            }}
            onSaved={async (message) => {
              const link = pendingLink.current;
              pendingLink.current = null;
              if (link)
                setInvite({ link, message, email: row?.email || submittedEmail.current, accountExists: pendingAccountExists.current });
              else await onSaved(message);
            }}
            danger={isDangerAction(action)}
            onSubmit={async (values, form) => {
              if (action === "new") {
                const created = await adminApi.create(resource, values);
                submittedEmail.current = String(values.email ?? "");
                pendingLink.current = created?.invitationLink ?? null;
                pendingAccountExists.current = created?.accountExists === true;
              }
              else if (proofUpload) {
                const file = form.get("file");
                if (!(file instanceof File) || !file.size)
                  throw Object.assign(new Error("Choisissez un fichier."), {
                    field: "file",
                  });
                if (!PROOF_TYPES.includes(file.type) || file.size > 10485760)
                  throw Object.assign(
                    new Error(
                      "Choisissez un PDF, JPEG ou PNG de 10 Mo maximum.",
                    ),
                    { field: "file" },
                  );
                await adminApi.act(resource, row!.id, {
                  action: "proof-file",
                  version: row!.version,
                  document: proofUpload.id,
                  fileName: file.name,
                  note: values.note,
                  file: { type: file.type, content: await readFile(file) },
                });
              } else {
                const result = await adminApi.act(resource, row!.id, {
                  ...values,
                  version: row!.version,
                  action: proof ? "proof" : action,
                  document: proof?.id,
                  applicable: values.applicable === "Oui",
                });
                pendingLink.current = result?.invitationLink ?? null;
                pendingAccountExists.current = result?.accountExists === true;
              }
              setDirty(false);
            }}
          >
            {fields}
          </SubmissionForm>
        )}
      </div>
    </Modal>
  );
}
