import { useId } from "react";
import { useText } from "../../shared/i18n/HomeLocale.tsx";
import { normalizeText } from "./profiles.ts";
import type { MeetingFilters } from "./profiles.ts";

/**
 * Critères d’une recherche de partenaire, communs à l’accueil et à la page Rencontres.
 * `breeds` ajoute la race, proposée parmi celles des annonces de l’espèce choisie.
 */
export default function MeetingSearchFields({
  value,
  onChange,
  breeds,
}: {
  value: MeetingFilters;
  onChange: (value: MeetingFilters) => void;
  breeds?: string[];
}) {
  const tr = useText();
  const id = useId();
  // Une race venue de l’adresse reste sélectionnée même si aucune annonce ne la porte.
  const known = breeds?.find(
    (breed) => normalizeText(breed) === normalizeText(value.breed),
  );
  return (
    <>
      <div className="field">
        <label htmlFor={`${id}-species`}>{tr("Espèce")}</label>
        <select
          id={`${id}-species`}
          value={value.species}
          onChange={(event) =>
            onChange({ ...value, species: event.target.value, breed: "" })
          }
        >
          <option value="">
            {breeds ? tr("Toutes") : tr("Toutes les espèces")}
          </option>
          <option value="Chien">{tr("Chien")}</option>
          <option value="Chat">{tr("Chat")}</option>
        </select>
      </div>
      <div className="field">
        <label htmlFor={`${id}-sex`}>{tr("Sexe recherché")}</label>
        <select
          id={`${id}-sex`}
          value={value.sex}
          onChange={(event) => onChange({ ...value, sex: event.target.value })}
        >
          <option value="">{tr("Indifférent")}</option>
          <option value="Mâle">{tr("Mâle")}</option>
          <option value="Femelle">{tr("Femelle")}</option>
        </select>
      </div>
      {breeds && (
        <div className="field">
          <label htmlFor={`${id}-breed`}>{tr("Race")}</label>
          <select
            id={`${id}-breed`}
            value={known ?? value.breed}
            onChange={(event) =>
              onChange({ ...value, breed: event.target.value })
            }
          >
            <option value="">{tr("Toutes les races")}</option>
            {value.breed && !known && (
              <option value={value.breed}>{value.breed}</option>
            )}
            {breeds.map((breed) => (
              <option key={breed} value={breed}>
                {tr(breed)}
              </option>
            ))}
          </select>
        </div>
      )}
      <div className="field">
        <label htmlFor={`${id}-city`}>{tr("Ville")}</label>
        <input
          id={`${id}-city`}
          type="text"
          value={value.city}
          maxLength={80}
          placeholder={tr("Ex. : Lyon")}
          autoComplete="address-level2"
          onChange={(event) => onChange({ ...value, city: event.target.value })}
        />
      </div>
    </>
  );
}
