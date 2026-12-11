import type { Notification } from "../models.ts";
import type { Translator } from "../translations.ts";

/** Only recognised system messages are translated. Captured names are always raw values. */
export function notificationText(
  notification: Pick<Notification, "category" | "title" | "text">,
  field: "title" | "text",
  tr: Translator,
) {
  const source = notification[field];
  if (field === "title") {
    // A reminder title can consist entirely of user-chosen reminder/animal names.
    if (notification.category === "reminders") {
      const match = /^Un rappel pour (.+)$/s.exec(source);
      return match ? tr("Un rappel pour {0}", [match[1]]) : source;
    }
    const templates: [string, RegExp, string][] = [
      ["social", /^Un message de (.+)$/s, "Un message de {0}"],
      ["social", /^Un échange dans (.+)$/s, "Un échange dans {0}"],
      [
        "social",
        /^(.+) souhaite devenir votre ami$/s,
        "{0} souhaite devenir votre ami",
      ],
      ["shares", /^(.+) vous partage « (.+) »$/s, "{0} vous partage « {1} »"],
      [
        "reservations",
        /^Rendez-vous confirmé · (.+)$/s,
        "Rendez-vous confirmé · {0}",
      ],
      [
        "reservations",
        /^Rendez-vous déplacé · (.+)$/s,
        "Rendez-vous déplacé · {0}",
      ],
      [
        "reservations",
        /^Rendez-vous annulé · (.+)$/s,
        "Rendez-vous annulé · {0}",
      ],
      [
        "account",
        /^L’annonce de (.+) a été retirée$/s,
        "L’annonce de {0} a été retirée",
      ],
    ];
    for (const [category, pattern, template] of templates) {
      const match = notification.category === category && pattern.exec(source);
      if (match) return tr(template, match.slice(1));
    }
  } else if (notification.category === "account") {
    // Code promotionnel diffusé par l’administration.
    const match =
      /^([A-Z0-9_-]+) : −(\d+) % à chaque renouvellement\. Une utilisation par utilisateur\.$/.exec(
        source,
      );
    if (match)
      return tr(
        "{0} : −{1} % à chaque renouvellement. Une utilisation par utilisateur.",
        match.slice(1),
      );
  } else if (notification.category === "shares") {
    const match = /^Document de (.+), en lecture seule jusqu’au (.+)\.$/s.exec(
      source,
    );
    if (match)
      return tr("Document de {0}, en lecture seule jusqu’au {1}.", [
        match[1],
        match[2]
          .split(" ")
          .map((part) => tr(part))
          .join(" "),
      ]);
  } else if (notification.category === "reminders") {
    const match = /^À faire le (.+)\.$/s.exec(source);
    if (match) {
      const date = match[1]
        .split(" ")
        .map((part) => tr(part))
        .join(" ");
      return tr("À faire le {0}.", [date]);
    }
  }
  const systemCopy =
    field === "title"
      ? [
          "Votre rendez-vous est confirmé",
          "Votre partage est prêt",
          "Vos documents sont à portée de main",
          "Bienvenue dans votre espace Anivaya",
          "Un code promo pour vous",
        ]
      : [
          "À faire aujourd’hui.",
          "Retrouvez la conversation dans votre espace Communautés.",
          "Consultez les invitations dans Mes amis, depuis la messagerie.",
          "Retrouvez ses prochaines échéances dans vos rappels.",
          "Consultez les détails de votre réservation.",
          "Retrouvez les accès accordés et vos personnes de confiance.",
          "Le dossier de vos compagnons est disponible.",
          "Personnalisez votre photo et vos coordonnées pour vous sentir chez vous.",
          "L’équipe de modération l’a retirée à la suite d’un signalement. Vous pouvez publier une annonce corrigée.",
        ];
  return systemCopy.includes(source) ? tr(source) : source;
}
