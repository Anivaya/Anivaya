/** Annonces d’exemple des Rencontres : mêmes contenus que la maquette, propriétaires fictifs. */
export interface MeetingSample {
  id: string;
  name: string;
  species: "Chien" | "Chat";
  breed: string;
  sex: "Mâle" | "Femelle";
  age: number;
  city: string;
  /** Prénom du propriétaire fictif, membre d’exemple des communautés. */
  owner: string;
  traits: string[];
  description: string;
}

const sample = (
  id: string,
  name: string,
  species: MeetingSample["species"],
  breed: string,
  sex: MeetingSample["sex"],
  age: number,
  city: string,
  owner: string,
  traits: string[],
  description: string,
): MeetingSample => ({ id, name, species, breed, sex, age, city, owner, traits, description });

export const meetingSamples: MeetingSample[] = [
  sample("oscar", "Oscar", "Chien", "Golden retriever", "Mâle", 4, "Lyon", "Camille", ["Sociable", "Joueur"],
    "Oscar adore les grandes promenades et les moments en famille. Sa propriétaire souhaite échanger autour d’un projet de saillie avec une femelle Golden retriever."),
  sample("luna", "Luna", "Chat", "Européen", "Femelle", 3, "Paris", "Alex", ["Calme", "Curieuse"],
    "Luna est une chatte curieuse, habituée à une vie calme à la maison. Son propriétaire souhaite prendre le temps de faire connaissance avant tout projet."),
  sample("nala", "Nala", "Chien", "Golden retriever", "Femelle", 3, "Lyon", "Lou", ["Douce", "Sociable"],
    "Nala aime les jeux en extérieur et la compagnie. Sa propriétaire recherche un mâle de la même race et privilégie un premier échange entre propriétaires."),
  sample("milo", "Milo", "Chat", "Européen", "Mâle", 4, "Bordeaux", "Sacha", ["Joueur", "Curieux"],
    "Milo est un chat joueur et attentif. Son propriétaire est ouvert aux échanges pour préparer un projet de reproduction et discuter des informations de chaque animal."),
  sample("rio", "Rio", "Chien", "Berger australien", "Mâle", 4, "Toulouse", "Thomas", ["Dynamique", "Attentif"],
    "Rio aime les sorties en pleine nature et les jeux de recherche. Thomas souhaite rencontrer une propriétaire de Berger australien dans sa région et prendre le temps de discuter du projet."),
  sample("joy", "Joy", "Chien", "Berger australien", "Femelle", 3, "Montpellier", "Émilie", ["Curieuse", "Sociable"],
    "Joy partage le quotidien d’une famille active et apprécie les promenades au calme. Émilie aimerait organiser un premier échange avec un propriétaire de la même race."),
  sample("simba", "Simba", "Chat", "Maine coon", "Mâle", 5, "Lille", "Hugo", ["Calme", "Affectueux"],
    "Simba aime observer la maison depuis son arbre à chat et suivre son propriétaire de pièce en pièce. Hugo souhaite échanger avec une famille du nord de la France autour d’un projet de rencontre."),
  sample("plume", "Plume", "Chat", "Maine coon", "Femelle", 4, "Strasbourg", "Léa", ["Douce", "Curieuse"],
    "Plume est une chatte posée qui apprécie les moments de jeu et les coins ensoleillés. Léa privilégie une discussion détaillée entre propriétaires avant d’envisager une rencontre."),
  sample("charlie", "Charlie", "Chien", "Beagle", "Mâle", 3, "Nantes", "Maxime", ["Joueur", "Curieux"],
    "Charlie ne manque jamais une occasion de découvrir de nouvelles odeurs en promenade. Maxime recherche un échange avec une propriétaire de Beagle à Nantes ou dans les environs."),
  sample("rosie", "Rosie", "Chien", "Beagle", "Femelle", 4, "Rennes", "Manon", ["Sociable", "Vive"],
    "Rosie aime les longues balades et les jeux en famille. Manon souhaite discuter avec un propriétaire attentif et préparer progressivement un éventuel projet de saillie."),
  sample("romeo", "Roméo", "Chat", "British shorthair", "Mâle", 4, "Paris", "Julien", ["Paisible", "Patient"],
    "Roméo apprécie une routine tranquille et les jeux courts en soirée. Julien aimerait faire connaissance avec une propriétaire de British shorthair en Île-de-France."),
  sample("mochi", "Mochi", "Chat", "British shorthair", "Femelle", 3, "Lyon", "Sarah", ["Douce", "Indépendante"],
    "Mochi alterne entre ses moments de jeu et de longues siestes près de la fenêtre. Sarah souhaite échanger sur les habitudes des animaux et les attentes de chaque propriétaire."),
  sample("atlas", "Atlas", "Chien", "Labrador retriever", "Mâle", 5, "Bordeaux", "Antoine", ["Sociable", "Patient"],
    "Atlas adore les promenades au bord de l’eau et les jeux de balle. Antoine recherche une propriétaire de Labrador retriever avec qui discuter d’un projet dans la région bordelaise."),
  sample("iris", "Iris", "Chien", "Labrador retriever", "Femelle", 4, "Toulouse", "Chloé", ["Affectueuse", "Joueuse"],
    "Iris est une compagne de promenade enthousiaste et attentive à sa famille. Chloé souhaite prévoir un premier rendez-vous entre propriétaires avant toute décision."),
  sample("tao", "Tao", "Chat", "Siamois", "Mâle", 3, "Nice", "Nicolas", ["Expressif", "Joueur"],
    "Tao aime participer à la vie de la maison et explorer ses parcours de jeu. Nicolas souhaite prendre contact avec une propriétaire de Siamois dans le sud de la France."),
  sample("jade", "Jade", "Chat", "Siamois", "Femelle", 4, "Marseille", "Inès", ["Curieuse", "Affectueuse"],
    "Jade recherche volontiers la compagnie et apprécie les jeux interactifs. Inès aimerait discuter des habitudes de chaque animal et préparer sereinement un projet de rencontre."),
  sample("pixel", "Pixel", "Chien", "Border collie", "Mâle", 4, "Grenoble", "Lucas", ["Attentif", "Énergique"],
    "Pixel accompagne son propriétaire en randonnée et aime apprendre de nouveaux jeux. Lucas recherche un premier échange avec une propriétaire de Border collie en Auvergne-Rhône-Alpes."),
  sample("neige", "Neige", "Chien", "Border collie", "Femelle", 3, "Annecy", "Emma", ["Vive", "Sociable"],
    "Neige aime les sorties près du lac et les activités avec sa famille. Emma souhaite rencontrer un propriétaire disponible pour discuter du projet et organiser les étapes à leur rythme."),
  sample("jasper", "Jasper", "Chat", "Ragdoll", "Mâle", 5, "Rennes", "Gabriel", ["Doux", "Calme"],
    "Jasper apprécie les journées tranquilles et la présence de ses propriétaires. Gabriel souhaite échanger avec une famille de l’ouest de la France avant d’envisager une rencontre."),
  sample("perle", "Perle", "Chat", "Ragdoll", "Femelle", 3, "Nantes", "Alice", ["Paisible", "Curieuse"],
    "Perle aime les petits jeux de recherche et les siestes dans le salon. Alice privilégie une première discussion pour faire connaissance et partager les informations sur les animaux."),
];

/** Une photo d’illustration par espèce et par sexe, servie par le front. */
export const samplePictures: Record<string, string> = {
  "Chien-Mâle": "/images/meetings/oscar.jpg",
  "Chat-Femelle": "/images/meetings/luna.jpg",
  "Chien-Femelle": "/images/meetings/nala.jpg",
  "Chat-Mâle": "/images/meetings/milo.jpg",
};
export const sampleIntros = {
  Chien: [
    "Une grande balade, un peu de jeu… et beaucoup de tendresse.",
    "Toujours partant pour une nouvelle promenade à deux.",
    "Mon petit bonheur ? Partager les aventures du quotidien.",
    "Un cœur tendre et une belle énergie à partager.",
  ],
  Chat: [
    "Un coin au soleil, un peu de curiosité et la vie est belle.",
    "J’aime les petits jeux et les grandes siestes tout près de vous.",
    "Derrière mes airs tranquilles, une vraie âme de curieux.",
    "La douceur du quotidien, avec une petite touche d’espièglerie.",
  ],
};
export const sampleLoves = {
  Chien: [
    ["Les balades au grand air", "Retrouver ma balle préférée", "Les moments en famille"],
    ["Explorer de nouveaux sentiers", "Apprendre en jouant", "Une pause au soleil"],
    ["Les jeux de recherche", "Les promenades tranquilles", "Me faire gratouiller"],
  ],
  Chat: [
    ["Observer depuis la fenêtre", "Chasser mon plumeau", "Une sieste au soleil"],
    ["Explorer mes cachettes", "Les petits jeux du soir", "Rester près de ma famille"],
    ["Prendre de la hauteur", "Les moments au calme", "Suivre les rayons du soleil"],
  ],
};
export const sampleNotes = {
  Chien:
    "Pour moi, une belle rencontre commence par une discussion simple entre propriétaires. Prenons le temps de faire connaissance et de parler de nos animaux.",
  Chat:
    "J’aimerais échanger avec quelqu’un qui prend le temps de connaître mon animal. Parlons de leur quotidien et de ce que nous imaginons pour cette rencontre.",
};
