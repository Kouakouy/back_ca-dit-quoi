import 'dotenv/config';
import {
  Difficulty,
  PrismaClient,
  QuestionStatus,
} from '../src/generated/prisma/client';
import { postgresAdapter } from '../src/database';

type QuestionDraft = {
  mode: string;
  category: string;
  difficulty: Difficulty;
  statement: string;
  correct: string;
  wrong: [string, string, string];
  explanation: string;
  source: string;
  mediaUrl?: string;
  mediaCredit?: string;
};

const president =
  'https://www.presidence.ci/la-cote-divoire/notre-patrimoine-2/';
const unescoCi = 'https://whc.unesco.org/fr/etatsparties/ci';
const grandBassam = 'https://whc.unesco.org/fr/list/1322/';
const tai = 'https://whc.unesco.org/en/list/195/';
const comoe = 'https://whc.unesco.org/fr/list/227/';
const zaouli =
  'https://ich.unesco.org/fr/RL/le-zaouli-musique-et-danse-populaires-des-communauts-gouro-de-cte-d-ivoire-01255';
const gbofe =
  'https://ich.unesco.org/fr/assistances/sauvegarde-et-valorisation-du-gbofe-02204';
const attieke =
  'https://ich.unesco.org/fr/RL/les-savoir-faire-lies-a-la-fabrication-de-l-attieke-en-cote-d-ivoire-02086';
const weaving =
  'https://ich.unesco.org/fr/RL/les-savoir-faire-traditionnels-lies-au-tissage-du-pagne-en-cote-d-ivoire-01949';
const nouchiBase = 'https://www.nouchitionnaire.com/dictionnaire/';
const proverbs =
  'https://www.nzassa-revue.net/admin/img/paper/3.%20SENY%20Ehouman%20Dibi%C3%A9%20Besmez.pdf';

const commons = (file: string) =>
  `https://commons.wikimedia.org/wiki/Special:FilePath/${encodeURIComponent(file)}?width=960`;
const commonsPage = (file: string) =>
  `https://commons.wikimedia.org/wiki/File:${encodeURIComponent(file).replaceAll('%20', '_')}`;
const ccBySa = 'CC BY-SA 4.0';
const imageCredit = (author: string, file: string) =>
  `${author} — ${ccBySa} — ${commonsPage(file)}`;

const questions: QuestionDraft[] = [
  // Quiz ivoirien: géographie, histoire et patrimoine documentés par la Présidence et l'UNESCO.
  {
    mode: 'quiz-ivoirien',
    category: 'Géographie',
    difficulty: Difficulty.EASY,
    statement:
      'Quelle ville est la capitale politique et administrative de la Côte d’Ivoire ?',
    correct: 'Yamoussoukro',
    wrong: ['Abidjan', 'Bouaké', 'Daloa'],
    explanation:
      'La Présidence distingue Yamoussoukro, capitale politique et administrative, d’Abidjan, capitale économique.',
    source: president,
  },
  {
    mode: 'quiz-ivoirien',
    category: 'Histoire',
    difficulty: Difficulty.EASY,
    statement:
      'À quelle date la Côte d’Ivoire a-t-elle accédé à l’indépendance ?',
    correct: 'Le 7 août 1960',
    wrong: ['Le 1er janvier 1960', 'Le 6 août 1961', 'Le 7 août 1958'],
    explanation:
      'La Présidence indique que l’indépendance a été acquise le 7 août 1960.',
    source: president,
  },
  {
    mode: 'quiz-ivoirien',
    category: 'Géographie',
    difficulty: Difficulty.EASY,
    statement: 'Quel océan borde le sud de la Côte d’Ivoire ?',
    correct: 'L’océan Atlantique',
    wrong: ['L’océan Indien', 'L’océan Arctique', 'L’océan Pacifique'],
    explanation:
      'La fiche de la Présidence situe l’océan Atlantique au sud du pays.',
    source: president,
  },
  {
    mode: 'quiz-ivoirien',
    category: 'Culture et patrimoine',
    difficulty: Difficulty.MEDIUM,
    statement:
      'En quelle année la ville historique de Grand-Bassam a-t-elle été inscrite au patrimoine mondial ?',
    correct: '2012',
    wrong: ['1982', '2001', '2021'],
    explanation:
      'L’UNESCO inscrit Grand-Bassam sur la Liste du patrimoine mondial en 2012.',
    source: grandBassam,
  },
  {
    mode: 'quiz-ivoirien',
    category: 'Culture et patrimoine',
    difficulty: Difficulty.MEDIUM,
    statement: 'Quelle communauté est associée au Zaouli par l’UNESCO ?',
    correct: 'Les communautés gouro',
    wrong: [
      'Les communautés tagbana',
      'Les communautés sénoufo',
      'Les communautés koulango',
    ],
    explanation:
      'Le Zaouli est décrit comme une musique et une danse populaires des communautés gouro.',
    source: zaouli,
  },
  {
    mode: 'quiz-ivoirien',
    category: 'Culture et patrimoine',
    difficulty: Difficulty.MEDIUM,
    statement: 'À quelle communauté le Gbofe d’Afounkaha est-il associé ?',
    correct: 'La communauté tagbana',
    wrong: ['La communauté gouro', 'La communauté dida', 'La communauté abron'],
    explanation:
      'L’UNESCO décrit le Gbofe comme une performance de la communauté tagbana.',
    source: gbofe,
  },
  {
    mode: 'quiz-ivoirien',
    category: 'Gastronomie ivoirienne',
    difficulty: Difficulty.MEDIUM,
    statement: 'Quel ingrédient constitue la base de l’attiéké ?',
    correct: 'Le manioc',
    wrong: ['Le mil', 'Le maïs', 'L’igname'],
    explanation:
      'L’attiéké est une semoule préparée à partir de tubercules de manioc.',
    source: attieke,
  },
  {
    mode: 'quiz-ivoirien',
    category: 'Culture et patrimoine',
    difficulty: Difficulty.MEDIUM,
    statement:
      'Dans quel ordre les couleurs du drapeau ivoirien apparaissent-elles de gauche à droite ?',
    correct: 'Orange, blanc, vert',
    wrong: [
      'Vert, blanc, orange',
      'Orange, vert, blanc',
      'Blanc, orange, vert',
    ],
    explanation:
      'La Constitution décrit un drapeau tricolore à bandes verticales orange, blanc et vert.',
    source:
      'https://www.presidence.ci/wp-content/uploads/2024/03/La-Constitution-De-1960.pdf',
  },
  {
    mode: 'quiz-ivoirien',
    category: 'Culture et patrimoine',
    difficulty: Difficulty.HARD,
    statement:
      'Combien de biens ivoiriens sont inscrits sur la Liste du patrimoine mondial de l’UNESCO ?',
    correct: 'Cinq',
    wrong: ['Trois', 'Quatre', 'Sept'],
    explanation:
      'La page de l’UNESCO consacrée à la Côte d’Ivoire en compte cinq.',
    source: unescoCi,
  },
  {
    mode: 'quiz-ivoirien',
    category: 'Culture et patrimoine',
    difficulty: Difficulty.HARD,
    statement:
      'En quelle année les mosquées de style soudanais du Nord ivoirien ont-elles été inscrites au patrimoine mondial ?',
    correct: '2021',
    wrong: ['2006', '2012', '2023'],
    explanation:
      'L’UNESCO date l’inscription des mosquées de style soudanais de 2021.',
    source: unescoCi,
  },
  {
    mode: 'quiz-ivoirien',
    category: 'Culture et patrimoine',
    difficulty: Difficulty.HARD,
    statement:
      'En quelle année les savoir-faire traditionnels liés au tissage du pagne ivoirien ont-ils été inscrits à l’UNESCO ?',
    correct: '2023',
    wrong: ['2008', '2017', '2024'],
    explanation:
      'L’élément ivoirien consacré au tissage du pagne a été inscrit en 2023.',
    source: weaving,
  },

  // Expressions: définitions et formes relevées dans un dictionnaire spécialisé; ces formulations restent à relire par un locuteur.
  {
    mode: 'expressions',
    category: 'Expressions et nouchi',
    difficulty: Difficulty.EASY,
    statement: 'En nouchi, que signifie « y’a drap » ?',
    correct: 'Il y a un problème',
    wrong: ['Il y a une fête', 'Il est déjà tard', 'Il n’y a personne'],
    explanation:
      'Le Nouchitionnaire donne « Il y a un problème » comme définition.',
    source: `${nouchiBase}y-a-drap`,
  },
  {
    mode: 'expressions',
    category: 'Expressions et nouchi',
    difficulty: Difficulty.EASY,
    statement:
      'Que veut dire « ya likéfi » dans le dictionnaire nouchi consulté ?',
    correct: 'Il n’y a rien',
    wrong: ['Il y a beaucoup de monde', 'Tout est prêt', 'Il faut partir'],
    explanation: 'L’entrée « ya likéfi » est définie par « Il n’y a rien ».',
    source: `${nouchiBase}ya-likefi`,
  },
  {
    mode: 'expressions',
    category: 'Expressions et nouchi',
    difficulty: Difficulty.EASY,
    statement:
      'Quand quelqu’un dit « tu m’enjailles », quel sens lui donne le dictionnaire consulté ?',
    correct: 'Tu me plais',
    wrong: ['Tu m’énerves', 'Tu me dois de l’argent', 'Tu me fais peur'],
    explanation: 'L’entrée consultée traduit l’expression par « Tu me plais ».',
    source: `${nouchiBase}tu-m-enjailles`,
  },
  {
    mode: 'expressions',
    category: 'Expressions et nouchi',
    difficulty: Difficulty.MEDIUM,
    statement: 'Que signifie « tu verses ma figure par terre » ?',
    correct: 'Tu me ridiculises',
    wrong: [
      'Tu me fais tomber',
      'Tu me prends en photo',
      'Tu m’invites à danser',
    ],
    explanation:
      'Le Nouchitionnaire donne « Tu me ridiculises » comme définition.',
    source: `${nouchiBase}tu-verses-ma-figure-par-terre`,
  },
  {
    mode: 'expressions',
    category: 'Expressions et nouchi',
    difficulty: Difficulty.MEDIUM,
    statement:
      'Dans une conversation, « affaire sur batterie » désigne quoi selon le dictionnaire consulté ?',
    correct: 'Une situation compliquée',
    wrong: [
      'Une voiture en panne',
      'Une soirée animée',
      'Une affaire rapidement réglée',
    ],
    explanation: 'L’entrée est définie comme une situation compliquée.',
    source: `${nouchiBase}affaire-sur-batterie`,
  },
  {
    mode: 'expressions',
    category: 'Expressions et nouchi',
    difficulty: Difficulty.MEDIUM,
    statement: 'Que veut dire « affaire est daye » ?',
    correct: 'C’est fini, il n’y a plus rien à faire',
    wrong: [
      'L’affaire vient de commencer',
      'Le dossier est secret',
      'Quelqu’un est arrivé',
    ],
    explanation:
      'La définition publiée est « C’est fini, il n’y a plus rien à faire ».',
    source: `${nouchiBase}affaire-est-daye`,
  },
  {
    mode: 'expressions',
    category: 'Expressions et nouchi',
    difficulty: Difficulty.MEDIUM,
    statement:
      'Que signifie le verbe « s’affairer » dans l’entrée nouchi consultée ?',
    correct: 'Colporter des ragots',
    wrong: [
      'Se dépêcher pour un rendez-vous',
      'S’occuper d’un commerce',
      'Se réconcilier',
    ],
    explanation:
      'L’entrée « Affairer (s’) » est traduite par « Colporter des ragots ».',
    source: `${nouchiBase}affairer-s`,
  },
  {
    mode: 'expressions',
    category: 'Expressions et nouchi',
    difficulty: Difficulty.HARD,
    statement: 'Dans « Abidjan, c’est technique », que résume l’expression ?',
    correct: 'Abidjan, c’est le système D',
    wrong: [
      'Abidjan est une ville sans routes',
      'Abidjan est la capitale politique',
      'Abidjan est une ville silencieuse',
    ],
    explanation:
      'Le dictionnaire explique cette expression par « Abidjan, c’est le système D ».',
    source: `${nouchiBase}abidjan-c-est-technique`,
  },
  {
    mode: 'expressions',
    category: 'Expressions et nouchi',
    difficulty: Difficulty.HARD,
    statement: 'Que signifie « tu me moyen pas » ?',
    correct: 'Tu ne peux pas me battre ou me dépasser',
    wrong: [
      'Tu ne peux pas m’entendre',
      'Tu ne peux pas m’aider',
      'Tu ne me connais pas',
    ],
    explanation: 'L’entrée réunit les sens « battre » et « dépasser ».',
    source: `${nouchiBase}tu-me-moyen-pas`,
  },
  {
    mode: 'expressions',
    category: 'Expressions et nouchi',
    difficulty: Difficulty.HARD,
    statement: 'Quel sens le dictionnaire donne-t-il au mot « affairage » ?',
    correct: 'Les commérages',
    wrong: [
      'Une petite affaire commerciale',
      'Un rendez-vous manqué',
      'Une dispute physique',
    ],
    explanation: 'L’entrée « Affairage » est définie comme des commérages.',
    source: `${nouchiBase}affairage`,
  },

  // Proverbes baoulé cités et analysés dans l'article de la revue universitaire NZASSA.
  {
    mode: 'proverbes',
    category: 'Proverbes',
    difficulty: Difficulty.EASY,
    statement: 'Complète ce proverbe baoulé : « L’eau fraîche provient… »',
    correct: 'de la bouche de la grenouille',
    wrong: [
      'du sommet du palmier',
      'du chant de l’oiseau',
      'du fond du panier',
    ],
    explanation: 'Le proverbe complet est cité dans l’étude de NZASSA.',
    source: proverbs,
  },
  {
    mode: 'proverbes',
    category: 'Proverbes',
    difficulty: Difficulty.EASY,
    statement: 'Complète : « Quand le palmier meurt… »',
    correct: 'l’amitié prend fin',
    wrong: ['la pluie commence', 'le village s’endort', 'la récolte est bonne'],
    explanation:
      'Le proverbe met en relation la disparition du palmier et la fin de l’amitié.',
    source: proverbs,
  },
  {
    mode: 'proverbes',
    category: 'Proverbes',
    difficulty: Difficulty.EASY,
    statement: 'Complète : « Quand tu vas au marigot… »',
    correct: 'tu rapportes de l’eau',
    wrong: [
      'tu reviens avec du feu',
      'tu oublies ton chemin',
      'tu laisses ton panier',
    ],
    explanation: 'La suite citée dans l’étude est « tu rapportes de l’eau ».',
    source: proverbs,
  },
  {
    mode: 'proverbes',
    category: 'Proverbes',
    difficulty: Difficulty.MEDIUM,
    statement: 'Complète : « Si tu veux avoir raison du serpent… »',
    correct: 'nettoie devant ta cour',
    wrong: [
      'appelle les oiseaux',
      'cache-toi dans la forêt',
      'attends la saison des pluies',
    ],
    explanation:
      'La formule complète figure dans le corpus de proverbes baoulé présenté par l’article.',
    source: proverbs,
  },
  {
    mode: 'proverbes',
    category: 'Proverbes',
    difficulty: Difficulty.MEDIUM,
    statement: 'Complète : « Tout ce qu’un enfant dit… »',
    correct: 'il l’a appris auprès des parents',
    wrong: ['vient du marché', 's’efface avec la nuit', 'appartient au chef'],
    explanation:
      'Le proverbe rappelle le rôle de l’apprentissage auprès des parents.',
    source: proverbs,
  },
  {
    mode: 'proverbes',
    category: 'Proverbes',
    difficulty: Difficulty.MEDIUM,
    statement: 'Complète : « Ce n’est pas parce qu’on est fort et courageux… »',
    correct: 'qu’on doit relever tous les défis',
    wrong: [
      'qu’on connaît tous les chemins',
      'qu’on doit parler le premier',
      'qu’on peut vivre sans les autres',
    ],
    explanation:
      'La suite rapportée dans l’étude met en garde contre les défis inutiles.',
    source: proverbs,
  },
  {
    mode: 'proverbes',
    category: 'Proverbes',
    difficulty: Difficulty.MEDIUM,
    statement: 'Complète : « Quand un serpent te mord, tu fuis lorsque… »',
    correct: 'tu aperçois un ver de terre',
    wrong: ['tu entends un tambour', 'la lune se lève', 'tu vois un palmier'],
    explanation:
      'Le proverbe cité compare la peur provoquée par le serpent à celle du ver de terre.',
    source: proverbs,
  },
  {
    mode: 'proverbes',
    category: 'Proverbes',
    difficulty: Difficulty.HARD,
    statement:
      'Complète : « La veuve et l’excisée s’assoient sur la même natte… »',
    correct: 'mais elles n’ont pas les mêmes problèmes',
    wrong: [
      'et partagent le même destin',
      'puis repartent ensemble',
      'car elles ont la même famille',
    ],
    explanation:
      'L’étude explique que les deux femmes partagent un lieu, mais vivent des situations distinctes.',
    source: proverbs,
  },
  {
    mode: 'proverbes',
    category: 'Proverbes',
    difficulty: Difficulty.HARD,
    statement:
      'Complète : « Celui qui fait son champ de maïs au bord de la route a les mêmes problèmes que… »',
    correct: 'celui qui épouse une belle femme',
    wrong: [
      'celui qui plante un fromager',
      'celui qui habite près du marigot',
      'celui qui voyage sans panier',
    ],
    explanation:
      'C’est la formulation rapportée dans le corpus étudié par NZASSA.',
    source: proverbs,
  },
  {
    mode: 'proverbes',
    category: 'Proverbes',
    difficulty: Difficulty.HARD,
    statement:
      'Complète : « Au nom de quel bienfait, la poule fait-elle des poussins… »',
    correct: 'au plumage de l’épervier ?',
    wrong: [
      'qui chantent comme le coq ?',
      'qui savent nager ?',
      'sans jamais quitter le nid ?',
    ],
    explanation:
      'Le texte du proverbe cité se termine par « au plumage de l’épervier ».',
    source: proverbs,
  },

  // Devinettes d'identification: les indices sont issus des pages UNESCO et de la Présidence.
  {
    mode: 'qui-suis-je',
    category: 'Personnalités et lieux',
    difficulty: Difficulty.EASY,
    statement:
      'Je suis la capitale politique et administrative du pays, et mon nom vient de la reine Yamousso. Qui suis-je ?',
    correct: 'Yamoussoukro',
    wrong: ['Grand-Bassam', 'Korhogo', 'San-Pédro'],
    explanation:
      'La Présidence présente Yamoussoukro comme capitale et rappelle son lien avec la reine Yamousso.',
    source:
      'https://www.presidence.ci/la-cote-divoire/notre-patrimoine-2/district-autonome-de-yamoussoukro/',
  },
  {
    mode: 'qui-suis-je',
    category: 'Personnalités et lieux',
    difficulty: Difficulty.EASY,
    statement:
      'Je suis le premier président de la République de Côte d’Ivoire et j’ai conduit le pays à l’indépendance en 1960. Qui suis-je ?',
    correct: 'Félix Houphouët-Boigny',
    wrong: ['Henri Konan Bédié', 'Laurent Gbagbo', 'Robert Guéï'],
    explanation:
      'La Présidence identifie Félix Houphouët-Boigny comme premier président et situe l’indépendance en 1960.',
    source: 'https://www.presidence.ci/presidence/anciens-presidents/',
  },
  {
    mode: 'qui-suis-je',
    category: 'Personnalités et lieux',
    difficulty: Difficulty.EASY,
    statement:
      'Je suis une ville historique ivoirienne inscrite à l’UNESCO en 2012. Qui suis-je ?',
    correct: 'Grand-Bassam',
    wrong: ['Bingerville', 'Assinie', 'Dabou'],
    explanation:
      'Grand-Bassam est inscrite sur la Liste du patrimoine mondial depuis 2012.',
    source: grandBassam,
  },
  {
    mode: 'qui-suis-je',
    category: 'Personnalités et lieux',
    difficulty: Difficulty.MEDIUM,
    statement:
      'Je suis un parc du sud-ouest ivoirien, inscrit en 1982 et connu pour l’hippopotame pygmée. Qui suis-je ?',
    correct: 'Le parc national de Taï',
    wrong: [
      'Le parc national du Banco',
      'Le parc national de la Comoé',
      'Le parc national des Îles Éhotilé',
    ],
    explanation:
      'La fiche UNESCO du parc de Taï cite l’hippopotame pygmée parmi ses espèces menacées.',
    source: tai,
  },
  {
    mode: 'qui-suis-je',
    category: 'Personnalités et lieux',
    difficulty: Difficulty.MEDIUM,
    statement:
      'Je suis un vaste parc du nord-est traversé par le fleuve qui me donne mon nom. Qui suis-je ?',
    correct: 'Le parc national de la Comoé',
    wrong: [
      'Le parc national d’Azagny',
      'Le parc national du Banco',
      'Le parc national de Taï',
    ],
    explanation:
      'L’UNESCO situe le parc de la Comoé au nord-est et décrit le fleuve qui le traverse.',
    source: comoe,
  },
  {
    mode: 'qui-suis-je',
    category: 'Culture et patrimoine',
    difficulty: Difficulty.MEDIUM,
    statement:
      'Je suis une musique et une danse populaires associées aux communautés gouro. Qui suis-je ?',
    correct: 'Le Zaouli',
    wrong: ['Le Gbofe', 'L’Abissa', 'Le Djembé'],
    explanation:
      'L’UNESCO associe le Zaouli aux communautés gouro de Côte d’Ivoire.',
    source: zaouli,
  },
  {
    mode: 'qui-suis-je',
    category: 'Culture et patrimoine',
    difficulty: Difficulty.MEDIUM,
    statement:
      'Je suis une trompe traversière et une performance de la communauté tagbana, pratiquée notamment à Afounkaha. Qui suis-je ?',
    correct: 'Le Gbofe',
    wrong: ['Le Zaouli', 'Le Boloye', 'L’Abissa'],
    explanation:
      'L’UNESCO décrit le Gbofe comme musique, chant et danse de la communauté tagbana.',
    source: gbofe,
  },
  {
    mode: 'qui-suis-je',
    category: 'Personnalités et lieux',
    difficulty: Difficulty.HARD,
    statement:
      'Je suis un site naturel ivoirien inscrit par l’UNESCO en 1981 et 1982, dans une réserve partagée avec la Guinée. Qui suis-je ?',
    correct: 'La réserve naturelle intégrale du mont Nimba',
    wrong: [
      'Le parc national de Taï',
      'Le parc national de la Comoé',
      'Le parc national du Banco',
    ],
    explanation:
      'La liste UNESCO indique les années 1981 et 1982 pour le mont Nimba en Côte d’Ivoire.',
    source: unescoCi,
  },
  {
    mode: 'qui-suis-je',
    category: 'Personnalités et lieux',
    difficulty: Difficulty.HARD,
    statement:
      'Je suis une ville qui fut capitale portuaire, économique et juridique, et mon site comprend le village de pêcheurs nzima. Qui suis-je ?',
    correct: 'Grand-Bassam',
    wrong: ['Yamoussoukro', 'Bondoukou', 'Man'],
    explanation:
      'La description UNESCO de Grand-Bassam mentionne le village nzima et l’ancien rôle portuaire de la ville.',
    source: grandBassam,
  },
  {
    mode: 'qui-suis-je',
    category: 'Personnalités et lieux',
    difficulty: Difficulty.HARD,
    statement:
      'Je suis le surnom de Félix Houphouët-Boigny, associé au bélier. Qui suis-je ?',
    correct: 'Le Bélier',
    wrong: [
      'Le Lion de Yamoussoukro',
      'Le Sage de Kong',
      'Le Baobab d’Abidjan',
    ],
    explanation:
      'La biographie officielle explique l’ajout de « boigny », traduit par « le bélier », et le surnom qui en découle.',
    source: 'https://www.presidence.ci/presidence/anciens-presidents/',
  },

  // Défi express: questions courtes pour une manche rapide, fondées sur les mêmes sources publiques vérifiables.
  {
    mode: 'defi-express',
    category: 'Histoire',
    difficulty: Difficulty.EASY,
    statement:
      'Vrai ou faux : la Côte d’Ivoire est devenue indépendante le 7 août 1960.',
    correct: 'Vrai',
    wrong: ['Faux, en 1958', 'Faux, en 1963', 'Faux, en 1970'],
    explanation:
      'La date officielle indiquée par la Présidence est le 7 août 1960.',
    source: president,
  },
  {
    mode: 'defi-express',
    category: 'Géographie',
    difficulty: Difficulty.EASY,
    statement: 'Quelle est la capitale économique de la Côte d’Ivoire ?',
    correct: 'Abidjan',
    wrong: ['Yamoussoukro', 'Bouaké', 'Man'],
    explanation:
      'La Présidence précise qu’Abidjan demeure la capitale économique.',
    source: president,
  },
  {
    mode: 'defi-express',
    category: 'Géographie',
    difficulty: Difficulty.EASY,
    statement: 'Quel pays se trouve à l’est de la Côte d’Ivoire ?',
    correct: 'Le Ghana',
    wrong: ['Le Sénégal', 'Le Togo', 'Le Bénin'],
    explanation: 'La Présidence indique que le Ghana borde le pays à l’est.',
    source: president,
  },
  {
    mode: 'defi-express',
    category: 'Culture et patrimoine',
    difficulty: Difficulty.MEDIUM,
    statement: 'Quel site ivoirien est inscrit à l’UNESCO depuis 1982 ?',
    correct: 'Le parc national de Taï',
    wrong: [
      'La ville historique de Grand-Bassam',
      'Les mosquées de style soudanais',
      'Le parc national de la Comoé',
    ],
    explanation:
      'Taï est inscrit en 1982; les autres choix ont d’autres dates d’inscription.',
    source: unescoCi,
  },
  {
    mode: 'defi-express',
    category: 'Culture et patrimoine',
    difficulty: Difficulty.MEDIUM,
    statement:
      'Quel élément de la liste ivoirienne du patrimoine mondial est daté de 1983 ?',
    correct: 'Le parc national de la Comoé',
    wrong: [
      'Le parc national de Taï',
      'Grand-Bassam',
      'Les mosquées de style soudanais',
    ],
    explanation: 'La page UNESCO date l’inscription de la Comoé de 1983.',
    source: unescoCi,
  },
  {
    mode: 'defi-express',
    category: 'Géographie',
    difficulty: Difficulty.MEDIUM,
    statement: 'Quel est le pays voisin situé à l’ouest de la Côte d’Ivoire ?',
    correct: 'Le Liberia',
    wrong: ['Le Ghana', 'Le Burkina Faso', 'Le Togo'],
    explanation: 'La Présidence situe le Liberia à l’ouest du pays.',
    source: president,
  },
  {
    mode: 'defi-express',
    category: 'Culture et patrimoine',
    difficulty: Difficulty.MEDIUM,
    statement:
      'Quelle matière est tissée en bandes étroites pour fabriquer plusieurs pagnes traditionnels ivoiriens ?',
    correct: 'Des fils de coton teintés',
    wrong: [
      'Des fils de laine brute',
      'Des fibres de bananier uniquement',
      'Des fils de soie importée',
    ],
    explanation:
      'La fiche UNESCO mentionne des fils de coton teintés assemblés en bandes.',
    source: weaving,
  },
  {
    mode: 'defi-express',
    category: 'Géographie',
    difficulty: Difficulty.HARD,
    statement:
      'Quelle superficie de la Côte d’Ivoire la Présidence indique-t-elle dans sa fiche de présentation ?',
    correct: '322 462 km²',
    wrong: ['122 462 km²', '222 462 km²', '422 462 km²'],
    explanation:
      'La fiche officielle de la Présidence donne une superficie de 322 462 km².',
    source: president,
  },
  {
    mode: 'defi-express',
    category: 'Histoire',
    difficulty: Difficulty.HARD,
    statement:
      'En quelle année Yamoussoukro est-elle devenue capitale politique et administrative ?',
    correct: '1983',
    wrong: ['1960', '1979', '1993'],
    explanation:
      'La page du District autonome situe ce changement au 21 mars 1983.',
    source:
      'https://www.presidence.ci/la-cote-divoire/notre-patrimoine-2/district-autonome-de-yamoussoukro/',
  },
  {
    mode: 'defi-express',
    category: 'Culture et patrimoine',
    difficulty: Difficulty.HARD,
    statement:
      'En quelle année le Zaouli a-t-il été inscrit sur la Liste représentative du patrimoine culturel immatériel ?',
    correct: '2017',
    wrong: ['2001', '2008', '2023'],
    explanation: 'La fiche UNESCO date son inscription de 2017.',
    source: zaouli,
  },

  // Reconnais le plat: photographies Wikimedia Commons sous CC BY-SA 4.0; crédits conservés dans mediaCredit.
  {
    mode: 'plats',
    category: 'Gastronomie ivoirienne',
    difficulty: Difficulty.EASY,
    statement:
      'Quel plat à base de semoule de manioc vois-tu sur cette photo ?',
    correct: 'L’attiéké',
    wrong: ['Le placali', 'L’alloco', 'L’attoukpou'],
    explanation: 'L’UNESCO décrit l’attiéké comme une semoule issue du manioc.',
    source: attieke,
    mediaUrl: commons('Attiéké.jpg'),
    mediaCredit: imageCredit('Blessingedi76', 'Attiéké.jpg'),
  },
  {
    mode: 'plats',
    category: 'Gastronomie ivoirienne',
    difficulty: Difficulty.EASY,
    statement:
      'Quel accompagnement de banane plantain mûre est montré ici avec le claco ?',
    correct: 'L’alloco',
    wrong: ['Le foutou', 'Le placali', 'L’attiéké'],
    explanation:
      'La légende Commons identifie l’alloco comme de la banane plantain mûre frite.',
    source: commonsPage('Alloco & claco ivoirien 01.jpg'),
    mediaUrl: commons('Alloco & claco ivoirien 01.jpg'),
    mediaCredit: imageCredit('BorisAhonon', 'Alloco & claco ivoirien 01.jpg'),
  },
  {
    mode: 'plats',
    category: 'Gastronomie ivoirienne',
    difficulty: Difficulty.EASY,
    statement:
      'Quel mets de banane pilée accompagne la sauce claire sur cette photo ?',
    correct: 'Le foutou banane',
    wrong: ['L’attiéké', 'Le placali', 'L’alloco'],
    explanation:
      'La légende de la photographie Commons identifie un foutou de bananes avec sauce claire.',
    source: commonsPage('Foutou de bananes avec une sauce claire.jpg'),
    mediaUrl: commons('Foutou de bananes avec une sauce claire.jpg'),
    mediaCredit: imageCredit(
      'Zakouski',
      'Foutou de bananes avec une sauce claire.jpg',
    ),
  },
  {
    mode: 'plats',
    category: 'Gastronomie ivoirienne',
    difficulty: Difficulty.MEDIUM,
    statement:
      'Quelle pâte de manioc ivoirienne est servie avec la sauce côpê sur cette photo ?',
    correct: 'Le placali',
    wrong: ['L’attiéké', 'Le foutou igname', 'L’attoukpou'],
    explanation:
      'La fiche de l’image décrit le placali comme un mets à base de manioc accompagné ici de sauce côpê.',
    source:
      'https://commons.wikimedia.org/wiki/File:Placali_-_Sauce_C%C3%B4p%C3%AA.jpg',
    mediaUrl: commons('Placali - Sauce Côpê.jpg'),
    mediaCredit: imageCredit('Marckandy', 'Placali - Sauce Côpê.jpg'),
  },
  {
    mode: 'plats',
    category: 'Gastronomie ivoirienne',
    difficulty: Difficulty.MEDIUM,
    statement: 'Quel plat mijoté de poulet est présenté dans cette assiette ?',
    correct: 'Le kédjénou',
    wrong: ['Le garba', 'Le placali', 'L’alloco'],
    explanation:
      'La légende de la photographie identifie un kédjénou de poulet.',
    source:
      'https://commons.wikimedia.org/wiki/File:Kedjenou_de_poulet_servi_dans_un_talier.JPG',
    mediaUrl: commons('Kedjenou de poulet servi dans un talier.JPG'),
    mediaCredit: imageCredit(
      'Papischou',
      'Kedjenou de poulet servi dans un talier.JPG',
    ),
  },
  {
    mode: 'plats',
    category: 'Gastronomie ivoirienne',
    difficulty: Difficulty.MEDIUM,
    statement:
      'Quel mets pilé est servi avec une sauce pistache dans cette image ?',
    correct: 'Le foutou',
    wrong: ['L’attiéké', 'L’alloco', 'Le placali'],
    explanation:
      'La légende Commons indique du foutou accompagné de sauce pistache.',
    source:
      'https://commons.wikimedia.org/wiki/File:Le_foutou_accompagn%C3%A9_de_sauce_pistache.JPG',
    mediaUrl: commons('Le foutou accompagné de sauce pistache.JPG'),
    mediaCredit: imageCredit(
      'Wakoridehe',
      'Le foutou accompagné de sauce pistache.JPG',
    ),
  },
  {
    mode: 'plats',
    category: 'Gastronomie ivoirienne',
    difficulty: Difficulty.MEDIUM,
    statement:
      'Quel plat de manioc fermenté est fabriqué par les peuples lagunaires et cuit à la vapeur ?',
    correct: 'L’attiéké',
    wrong: ['Le kédjénou', 'L’alloco', 'Le foutou igname'],
    explanation:
      'La fiche UNESCO décrit les savoir-faire liés à la fabrication de l’attiéké.',
    source: attieke,
    mediaUrl: commons('Attieke in Abidjan Côte d’Ivoire.JPG'),
    mediaCredit: imageCredit('Hanay', 'Attieke in Abidjan Côte d’Ivoire.JPG'),
  },
  {
    mode: 'plats',
    category: 'Gastronomie ivoirienne',
    difficulty: Difficulty.HARD,
    statement:
      'Quel mets de pâte de manioc vois-tu à côté de cette sauce gombo appelée côpê ?',
    correct: 'Le placali',
    wrong: ['Le foutou banane', 'L’attiéké', 'Le riz gras'],
    explanation:
      'La légende Commons identifie le placali et précise que la sauce côpê est préparée avec du gombo.',
    source:
      'https://commons.wikimedia.org/wiki/File:Placali_-_Sauce_C%C3%B4p%C3%AA.jpg',
    mediaUrl: commons('Placali - Sauce Côpê.jpg'),
    mediaCredit: imageCredit('Marckandy', 'Placali - Sauce Côpê.jpg'),
  },
  {
    mode: 'plats',
    category: 'Gastronomie ivoirienne',
    difficulty: Difficulty.HARD,
    statement:
      'Quel plat de banane plantain pilée est présenté avec une sauce pistache associée au pays sénoufo ?',
    correct: 'Le foutou',
    wrong: ['L’attoukpou', 'L’attiéké', 'Le placali'],
    explanation:
      'La description de l’image mentionne le foutou et son accompagnement de sauce pistache en pays sénoufo.',
    source:
      'https://commons.wikimedia.org/wiki/File:Le_foutou_accompagn%C3%A9_de_sauce_pistache.JPG',
    mediaUrl: commons('Le foutou accompagné de sauce pistache.JPG'),
    mediaCredit: imageCredit(
      'Wakoridehe',
      'Le foutou accompagné de sauce pistache.JPG',
    ),
  },
  {
    mode: 'plats',
    category: 'Gastronomie ivoirienne',
    difficulty: Difficulty.HARD,
    statement:
      'Quel plat composé de banane plantain mûre frite et de purée de plantain frite est décrit dans cette photo ?',
    correct: 'Alloco et claco',
    wrong: [
      'Foutou et placali',
      'Attiéké et kédjénou',
      'Attoukpou et sauce claire',
    ],
    explanation:
      'La page Commons identifie les deux préparations comme alloco et claco.',
    source: commonsPage('Alloco & claco ivoirien 02.jpg'),
    mediaUrl: commons('Alloco & claco ivoirien 02.jpg'),
    mediaCredit: imageCredit('BorisAhonon', 'Alloco & claco ivoirien 02.jpg'),
  },
];

async function main() {
  const url = process.env.DATABASE_URL;
  if (!url) throw new Error('DATABASE_URL est requis.');
  const db = new PrismaClient({ adapter: postgresAdapter(url) });
  try {
    const created = await db.$transaction(async (tx) => {
      const modes = await tx.gameMode.findMany({
        where: {
          code: {
            in: [...new Set(questions.map((question) => question.mode))],
          },
        },
        select: { id: true, code: true, requiresMedia: true },
      });
      const modeByCode = new Map(modes.map((mode) => [mode.code, mode]));
      const categoryNames = [
        ...new Set(questions.map((question) => question.category)),
      ];
      const categories = await Promise.all(
        categoryNames.map((name) =>
          tx.category.upsert({ where: { name }, create: { name }, update: {} }),
        ),
      );
      const categoryByName = new Map(
        categories.map((category) => [category.name, category.id]),
      );
      const inserted: string[] = [];
      for (const draft of questions) {
        const mode = modeByCode.get(draft.mode);
        if (!mode) throw new Error(`Mode absent de la base : ${draft.mode}`);
        if (mode.requiresMedia && !draft.mediaUrl)
          throw new Error(`Image manquante pour le mode ${draft.mode}`);
        const duplicate = await tx.question.findFirst({
          where: { modeId: mode.id, statement: draft.statement },
          select: { id: true },
        });
        if (duplicate) continue;
        const question = await tx.question.create({
          data: {
            modeId: mode.id,
            categoryId: categoryByName.get(draft.category)!,
            statement: draft.statement,
            explanation: draft.explanation,
            difficulty: draft.difficulty,
            status: QuestionStatus.DRAFT,
            source: draft.source,
            mediaUrl: draft.mediaUrl,
            mediaCredit: draft.mediaCredit,
            options: {
              create: [draft.correct, ...draft.wrong].map((label, index) => ({
                label,
                isCorrect: index === 0,
              })),
            },
          },
        });
        await tx.adminAuditLog.create({
          data: {
            actor: 'admin-token',
            action: 'QUESTION_CREATED',
            entity: 'Question',
            entityId: question.id,
            details: {
              status: QuestionStatus.DRAFT,
              modeCode: draft.mode,
              researchImport: true,
            },
          },
        });
        inserted.push(draft.mode);
      }
      return inserted;
    });
    const summary = new Map<string, number>();
    for (const code of created) summary.set(code, (summary.get(code) ?? 0) + 1);
    console.log(
      JSON.stringify(
        {
          created: created.length,
          byMode: Object.fromEntries(summary),
          status: 'DRAFT',
        },
        null,
        2,
      ),
    );
  } finally {
    await db.$disconnect();
  }
}

void main();
