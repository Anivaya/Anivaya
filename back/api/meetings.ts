import { randomUUID } from "node:crypto";
import type { Database, Input } from "../database/types.ts";
import type { Animal } from "../../shared/models.ts";
import type { MeetingData, MeetingProfile } from "../../shared/meetings.ts";
import {
  meetingLimits,
  meetingSexes,
  meetingSpecies,
} from "../../shared/meetings.ts";
import { transaction } from "../database/connection.ts";
import { emptyStateMode } from "../database/empty-state.ts";
import { ApiError, text, localToday } from "./validation.ts";
import type { SocialService } from "./social.ts";
import { reportReasons } from "../../shared/social.ts";
import {
  meetingSamples,
  sampleIntros,
  sampleLoves,
  sampleNotes,
  samplePictures,
} from "./meeting-samples.ts";

const schema = `
CREATE TABLE IF NOT EXISTS meeting_meta(key TEXT PRIMARY KEY, value TEXT);
CREATE TABLE IF NOT EXISTS meeting_profiles(id TEXT PRIMARY KEY, owner TEXT NOT NULL, animal TEXT NOT NULL DEFAULT '', name TEXT NOT NULL, species TEXT NOT NULL, breed TEXT NOT NULL, sex TEXT NOT NULL, dob TEXT NOT NULL DEFAULT '', age INTEGER, city TEXT NOT NULL, traits TEXT NOT NULL DEFAULT '[]', intro TEXT NOT NULL DEFAULT '', loves TEXT NOT NULL DEFAULT '[]', description TEXT NOT NULL DEFAULT '', note TEXT NOT NULL DEFAULT '', photo BLOB, photo_type TEXT, picture TEXT NOT NULL DEFAULT '', example INTEGER NOT NULL DEFAULT 0, updated_at TEXT NOT NULL);
CREATE TABLE IF NOT EXISTS meeting_favorites(person TEXT NOT NULL, profile TEXT NOT NULL, at TEXT NOT NULL, PRIMARY KEY(person, profile));`;

/** Colonnes d’une annonce, sans le contenu de la photo. */
const columns =
  "id,owner,animal,name,species,breed,sex,dob,age,city,traits,intro,loves,description,note,photo_type,picture,example,updated_at";
interface Row {
  id: string;
  owner: string;
  animal: string;
  name: string;
  species: MeetingProfile["species"];
  breed: string;
  sex: MeetingProfile["sex"];
  dob: string;
  age: number | null;
  city: string;
  traits: string;
  intro: string;
  loves: string;
  description: string;
  note: string;
  photo_type: string | null;
  picture: string;
  example: number;
  updated_at: string;
}
/** Photo de l’animal, recopiée dans l’annonce : les autres comptes n’ouvrent pas son espace. */
type Photo = { content: Uint8Array; type: string } | null;

const need: (
  condition: unknown,
  message: string,
  status?: number,
  field?: string,
) => asserts condition = (condition, message, status = 400, field) => {
  if (!condition) throw new ApiError(status, message, field);
};

/** Âge en années révolues à la date du jour (Paris). */
function yearsSince(dob: string) {
  const [year, month, day] = localToday().split("-").map(Number);
  const [y, m, d] = dob.split("-").map(Number);
  if (!y) return null;
  return Math.max(0, year - y - (month < m || (month === m && day < d) ? 1 : 0));
}

/** Liste courte de textes (traits de caractère, petits bonheurs), sans doublon ni vide. */
function shortList(value: unknown, field: string, max: number, length: number) {
  if (value === undefined) return [];
  need(
    Array.isArray(value),
    "Renseignez une liste valide.",
    400,
    field,
  );
  const items = [
    ...new Set(
      (value as unknown[])
        .map((item) => text(item, field, length, false))
        .filter(Boolean),
    ),
  ];
  need(
    items.length <= max,
    "Indiquez trois éléments au maximum.",
    400,
    field,
  );
  return items;
}

/**
 * Rencontres pour projets de saillie : annonces partagées entre tous les comptes,
 * coups de cœur propres à chacun et prise de contact par la messagerie des communautés.
 */
export function meetingService(
  db: Database,
  social: SocialService,
  empty = emptyStateMode(),
  /** Transmission d’un signalement à la modération (identifiant du signalement). */
  hooks: { report?: (id: string) => void } = {},
) {
  db.exec(schema);
  // Mêmes exemples que les communautés : jamais en production, sauf la sandbox remplie.
  if (
    !empty &&
    (process.env.NODE_ENV !== "production" || db.previewDemo === "sample") &&
    !db.prepare("SELECT key FROM meeting_meta WHERE key='seeded'").get()
  )
    transaction(db, () => {
      seed();
      db.prepare("INSERT INTO meeting_meta VALUES ('seeded','1')").run();
    });

  function seed() {
    const at = new Date().toISOString();
    meetingSamples.forEach((item, index) => {
      const owner = "meeting-" + item.id;
      const intros = sampleIntros[item.species];
      const loves = sampleLoves[item.species];
      // Propriétaire fictif : un membre d’exemple, joignable par la messagerie.
      db.prepare("INSERT OR IGNORE INTO social_people VALUES (?,?,?,?)").run(
        owner,
        item.owner,
        item.city,
        item.name,
      );
      db.prepare(
        "INSERT OR IGNORE INTO meeting_profiles(id,owner,name,species,breed,sex,age,city,traits,intro,loves,description,note,picture,example,updated_at) VALUES (?,?,?,?,?,?,?,?,?,?,?,?,?,?,1,?)",
      ).run(
        "exemple-" + item.id,
        owner,
        item.name,
        item.species,
        item.breed,
        item.sex,
        item.age,
        item.city,
        JSON.stringify(item.traits),
        intros[index % intros.length],
        JSON.stringify(loves[index % loves.length]),
        item.description,
        sampleNotes[item.species],
        samplePictures[`${item.species}-${item.sex}`],
        at,
      );
    });
  }

  /** Une annonce reste en ligne tant que son compte existe (les exemples n’en ont pas). */
  const live = "(example=1 OR owner IN (SELECT id FROM accounts))";
  const row = (id: string) =>
    db
      .prepare(
        `SELECT ${columns} FROM meeting_profiles WHERE id=? AND ${live}`,
      )
      .get<Row>(id);
  const own = (me: string, animal: string) =>
    db
      .prepare(
        `SELECT ${columns} FROM meeting_profiles WHERE owner=? AND animal=?`,
      )
      .get<Row>(me, animal);
  const blocked = (a: string, b: string) =>
    Boolean(
      db
        .prepare(
          "SELECT 1 FROM social_blocks WHERE (from_id=? AND to_id=?) OR (from_id=? AND to_id=?)",
        )
        .get(a, b, b, a),
    );
  const ownerName = (id: string) =>
    db
      .prepare("SELECT name FROM social_people WHERE id=?")
      .get<{ name: string }>(id)?.name ?? "Ancien membre";

  function toProfile(item: Row, me: string, favorite: boolean): MeetingProfile {
    const mine = item.owner === me;
    return {
      id: item.id,
      owner: item.owner,
      ownerName: ownerName(item.owner),
      mine,
      animal: mine ? item.animal : "",
      example: Boolean(item.example),
      name: item.name,
      species: item.species,
      breed: item.breed,
      sex: item.sex,
      age: item.dob ? yearsSince(item.dob) : item.age,
      city: item.city,
      photo: item.photo_type
        ? `/api/meetings/profiles/${item.id}/photo?v=${encodeURIComponent(item.updated_at)}`
        : item.picture || null,
      traits: JSON.parse(item.traits) as string[],
      intro: item.intro,
      loves: JSON.parse(item.loves) as string[],
      description: item.description,
      note: item.note,
      favorite,
    };
  }

  /** Une annonce visible par `me` : elle existe et aucun blocage ne sépare les deux comptes. */
  function visible(id: string, me: string) {
    const item = row(id);
    need(
      item && (item.owner === me || !blocked(me, item.owner)),
      "Annonce introuvable.",
      404,
    );
    return item;
  }

  /** Un animal peut être proposé s’il est un chien ou un chat non stérilisé, de sexe et de race connus. */
  function eligible(animal: Animal) {
    need(
      (meetingSpecies as readonly string[]).includes(animal.species),
      "Les rencontres concernent les chiens et les chats.",
      409,
      "animal",
    );
    need(
      (meetingSexes as readonly string[]).includes(animal.sex),
      "Renseignez le sexe de votre animal dans son profil avant de le proposer.",
      409,
      "animal",
    );
    need(
      animal.breed.trim(),
      "Renseignez la race de votre animal dans son profil avant de le proposer.",
      409,
      "animal",
    );
    need(
      animal.neutered !== "Oui",
      "Un animal stérilisé ne peut pas être proposé pour un projet de saillie.",
      409,
      "animal",
    );
  }
  function writeSnapshot(id: string, animal: Animal, photo: Photo, at: string) {
    db.prepare(
      "UPDATE meeting_profiles SET name=?,species=?,breed=?,sex=?,dob=?,photo=?,photo_type=?,updated_at=? WHERE id=?",
    ).run(
      animal.name,
      animal.species,
      animal.breed.trim(),
      animal.sex,
      animal.dob || "",
      photo?.content ?? null,
      photo?.type ?? null,
      at,
      id,
    );
  }
  /** Efface une annonce ; à appeler dans une transaction. */
  function erase(id: string) {
    db.prepare("DELETE FROM meeting_favorites WHERE profile=?").run(id);
    // Les signalements déjà transmis restent dans les dossiers de la modération.
    db.prepare(
      "DELETE FROM social_reports WHERE type='meeting' AND target=?",
    ).run(id);
    db.prepare("DELETE FROM meeting_profiles WHERE id=?").run(id);
  }
  function remove(id: string) {
    transaction(db, () => erase(id));
  }

  return {
    /** Annonces visibles par le compte, les plus récentes d’abord, puis les exemples. */
    view(me: string): MeetingData {
      const favorites = new Set(
        db
          .prepare("SELECT profile FROM meeting_favorites WHERE person=?")
          .all<{ profile: string }>(me)
          .map((favorite) => favorite.profile),
      );
      const profiles = db
        .prepare(
          `SELECT ${columns} FROM meeting_profiles WHERE ${live} ORDER BY example, CASE WHEN example=1 THEN rowid ELSE -rowid END`,
        )
        .all<Row>()
        .filter((item) => item.owner === me || !blocked(me, item.owner))
        .map((item) => toProfile(item, me, favorites.has(item.id)));
      return { me, profiles };
    },

    favorite(me: string, id: string, value: unknown) {
      need(typeof value === "boolean", "Statut de favori invalide.");
      const item = visible(id, me);
      need(
        item.owner !== me,
        "Votre propre annonce ne peut pas être ajoutée à vos coups de cœur.",
        409,
      );
      if (value)
        db.prepare("INSERT OR IGNORE INTO meeting_favorites VALUES (?,?,?)").run(
          me,
          id,
          new Date().toISOString(),
        );
      else
        db.prepare(
          "DELETE FROM meeting_favorites WHERE person=? AND profile=?",
        ).run(me, id);
    },

    /** Publie ou met à jour l’annonce d’un animal de son espace. */
    publish(me: string, animal: Animal, photo: Photo, data: Input) {
      eligible(animal);
      const values = {
        city: text(data.city, "city", meetingLimits.city),
        traits: shortList(
          data.traits,
          "traits",
          meetingLimits.traits,
          meetingLimits.trait,
        ),
        intro: text(data.intro ?? "", "intro", meetingLimits.intro, false),
        loves: shortList(
          data.loves,
          "loves",
          meetingLimits.loves,
          meetingLimits.love,
        ),
        description: text(
          data.description,
          "description",
          meetingLimits.description,
        ),
        note: text(data.note ?? "", "note", meetingLimits.note, false),
      };
      const at = new Date().toISOString();
      return transaction(db, () => {
        let id = own(me, animal.id)?.id;
        if (!id) {
          id = randomUUID();
          db.prepare(
            "INSERT INTO meeting_profiles(id,owner,animal,name,species,breed,sex,city,updated_at) VALUES (?,?,?,?,?,?,?,?,?)",
          ).run(
            id,
            me,
            animal.id,
            animal.name,
            animal.species,
            animal.breed.trim(),
            animal.sex,
            values.city,
            at,
          );
        }
        db.prepare(
          "UPDATE meeting_profiles SET city=?,traits=?,intro=?,loves=?,description=?,note=? WHERE id=?",
        ).run(
          values.city,
          JSON.stringify(values.traits),
          values.intro,
          JSON.stringify(values.loves),
          values.description,
          values.note,
          id,
        );
        writeSnapshot(id, animal, photo, at);
        return { id };
      });
    },
    /** Retire l’annonce d’un de ses animaux. */
    unpublish(me: string, animal: string) {
      const item = own(me, animal);
      need(item, "Annonce introuvable.", 404);
      remove(item.id);
    },
    /**
     * Après la modification d’un animal : l’annonce reprend son nom, sa race, son âge et sa
     * photo, ou disparaît si l’animal ne peut plus être proposé (stérilisé, sexe retiré).
     */
    refresh(me: string, animal: Animal, photo: Photo) {
      const item = own(me, animal.id);
      if (!item) return;
      try {
        eligible(animal);
      } catch {
        return remove(item.id);
      }
      writeSnapshot(item.id, animal, photo, new Date().toISOString());
    },
    /** L’animal a été supprimé de l’espace : son annonce aussi. */
    forget(me: string, animal: string) {
      const item = own(me, animal);
      if (item) remove(item.id);
    },

    /** Ouvre (ou retrouve) la discussion privée avec le propriétaire de l’annonce. */
    contact(me: string, id: string) {
      const item = visible(id, me);
      need(
        item.owner !== me,
        "Cette annonce est la vôtre.",
        409,
      );
      return {
        thread: social.createThread(me, { people: [item.owner] }).id,
      };
    },

    /**
     * Signale une annonce à la modération. Le signalement rejoint ceux des communautés
     * (`social_reports`, type « meeting ») : une seule file à traiter pour l’équipe.
     */
    report(me: string, id: string, data: Input) {
      const reason = text(data.reason, "reason", 60);
      need(
        (reportReasons as readonly string[]).includes(reason),
        "Choisissez un motif.",
        400,
        "reason",
      );
      const item = visible(id, me);
      need(
        item.owner !== me,
        "Vous ne pouvez pas signaler votre propre annonce.",
        409,
      );
      need(
        !db
          .prepare(
            "SELECT 1 FROM social_reports WHERE from_id=? AND type='meeting' AND target=?",
          )
          .get(me, id),
        "Vous avez déjà signalé cette annonce.",
        409,
      );
      transaction(db, () => {
        const report = randomUUID();
        db.prepare("INSERT INTO social_reports VALUES (?,?,?,?,?,?)").run(
          report,
          me,
          "meeting",
          id,
          reason,
          new Date().toISOString(),
        );
        hooks.report?.(report);
      });
    },

    /** Modération : contenu d’une annonce tel qu’il est en ligne, ou rien si elle n’existe plus. */
    listing(id: string) {
      const item = db
        .prepare(`SELECT ${columns} FROM meeting_profiles WHERE id=?`)
        .get<Row>(id);
      return (
        item && {
          id: item.id,
          owner: item.owner,
          ownerName: ownerName(item.owner),
          example: Boolean(item.example),
          name: item.name,
          species: item.species,
          breed: item.breed,
          sex: item.sex,
          city: item.city,
          traits: JSON.parse(item.traits) as string[],
          intro: item.intro,
          loves: JSON.parse(item.loves) as string[],
          description: item.description,
          note: item.note,
        }
      );
    },

    /**
     * Modération : retire une annonce signalée, avec les coups de cœur qui la visaient.
     * Appelée depuis la décision de l’équipe, déjà dans une transaction.
     */
    withdraw(id: string) {
      erase(id);
    },

    photo(me: string, id: string) {
      visible(id, me);
      const file = db
        .prepare("SELECT photo,photo_type FROM meeting_profiles WHERE id=?")
        .get<{ photo: Uint8Array | null; photo_type: string | null }>(id);
      need(file?.photo && file.photo_type, "Photo indisponible.", 404);
      return { content: file.photo, type: file.photo_type };
    },

    /** Données du compte pour l’export : ses annonces et ses coups de cœur. */
    exportFor(me: string) {
      const { profiles } = this.view(me);
      return {
        profiles: profiles
          .filter((item) => item.mine)
          .map(({ photo, favorite, mine, owner, ownerName, example, ...item }) => ({
            ...item,
            hasPhoto: Boolean(photo),
          })),
        favorites: profiles
          .filter((item) => item.favorite)
          .map((item) => ({ id: item.id, name: item.name, city: item.city })),
      };
    },

    /** Fin de l’abonnement : les annonces du compte sont retirées, ses coups de cœur gardés. */
    removeListings(owner: string) {
      transaction(db, () => {
        for (const { id } of db
          .prepare("SELECT id FROM meeting_profiles WHERE owner=?")
          .all<{ id: string }>(owner))
          erase(id);
      });
    },
    /** Retire un compte supprimé : ses annonces, ses coups de cœur et ceux qui le visaient. */
    removePerson(id: string) {
      transaction(db, () => {
        db.prepare(
          "DELETE FROM meeting_favorites WHERE person=? OR profile IN (SELECT id FROM meeting_profiles WHERE owner=?)",
        ).run(id, id);
        db.prepare("DELETE FROM meeting_profiles WHERE owner=?").run(id);
      });
    },
  };
}
export type MeetingService = ReturnType<typeof meetingService>;
