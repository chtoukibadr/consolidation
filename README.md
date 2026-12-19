# Atlas capitalistique — D3.js + API REST

Un graphe dynamique des participations, piloté par un registre chronologique d'événements juridiques. L'interface est en français. Le front-end statique est utilisable sur GitHub Pages ou n'importe quel serveur HTTP(S). D3.js 7.9.0 est inclus localement : aucun CDN ou npm install nécessaire.

## Démarrer

1. Décompresser ce dossier.
2. Dans un terminal, ouvrir le dossier contenant `package.json`.
3. Lancer `npm start` (Node.js 18+), puis ouvrir `http://127.0.0.1:8080`.
4. Dans « Source des données », choisir **API REST (lecture seule)**. Le fichier `./events.example.json` est chargé par un GET HTTP.
5. Pour tester une route REST réelle sur le serveur fictif inclus, saisir `./api/evenements`, puis **Actualiser**.

Le mode « Exemple local » est modifiable, conserve les changements localement, et exporte/importe un CSV. Un double-clic sur `index.html` permet de voir ce mode, mais pour utiliser une API, ouvrez la page via un serveur HTTP(S).

## Brancher votre propre API

Ouvrir `api-config.js` et modifier ces paramètres :

```js
window.ATLAS_CONFIG = {
  defaultSource: "api",
  rest: {
    endpoint: "https://api.mon-domaine.fr/evenements",
    itemsPath: "", // tableau racine (ou data, events, results auto-détectés)
    nextPath: "", // ex. "links.next" si votre API fournit une URL de page suivante
    maxPages: 40,
    credentials: "omit",
    fields: {
      number: "numero_evenement",
      date: "date_evenement",
      type: "type_evenement",
      holder: "entite_detentrice",
      held: "entite_detenue",
      percentage: "pourcentage_detention",
      method: "methode_consolidation",
      holderKind: "type_entite_detentrice",
      heldKind: "type_entite_detenue"
    }
  }
};
```

L'URL est également modifiable dans l'interface, le bouton **Actualiser** recharge les événements. L'API est appelée en **GET** avec l'en-tête `Accept: application/json`. Les données sont lues en mémoire, normalisées, validées puis transformées en nœuds/liens D3. Cette version ne fait aucun POST, PUT, PATCH ou DELETE sur votre API.

Les noms de champs peuvent être adaptés sans modifier le graphe (par exemple `holder: "detentrice.nom"` pour une structure JSON imbriquée). L'adaptateur accepte aussi des noms anglais courants. Si la réponse est imbriquée, définir `itemsPath: "data.evenements"`. Si la réponse est paginée par lien URL, définir `nextPath` : les pages sont parcourues sur la même origine jusqu'au lien vide/null. Pour une autre forme de pagination (offset, curseur, en-tête Link), adapter `api.js` avant mise en production.

## Contrat de la table d'événements (REST)

Exemple de réponse de `GET /api/evenements` :

```json
[
  {
    "numero_evenement": "EVT-001",
    "date_evenement": "2021-01-15",
    "type_evenement": "Création",
    "entite_detentrice": "Camille Martin",
    "entite_detenue": "Atlas Holding",
    "pourcentage_detention": 100,
    "methode_consolidation": "Non applicable",
    "type_entite_detentrice": "Personne physique",
    "type_entite_detenue": "Holding"
  },
  {
    "numero_evenement": "EVT-002",
    "date_evenement": "2021-06-02",
    "type_evenement": "Création",
    "entite_detentrice": "Atlas Holding",
    "entite_detenue": "Orion Digital",
    "pourcentage_detention": 100,
    "methode_consolidation": "Intégration globale"
  }
]
```

Les sept premiers champs sont obligatoires. Les deux types d'entité sont facultatifs : ils permettent d'afficher correctement les couleurs. À défaut, le type est estimé à partir du nom (Holding, SCI, Invest, etc.). Renseignez donc les types pour les données réelles.

| Champ | Règle |
|---|---|
| numero_evenement | Identifiant du groupe d'opérations, unique par date ; plusieurs lignes peuvent partager ce numéro et cette date. |
| date_evenement | Date d'effet au format YYYY-MM-DD (ou date-heure ISO). |
| type_evenement | Libellé de l'opération : création, acquisition, cession, dilution, etc. |
| entite_detentrice | Nom stable ou identifiant libellé de l'actionnaire. |
| entite_detenue | Nom stable ou identifiant libellé de la société détenue. |
| pourcentage_detention | Détention directe **après** l'événement, de 0 à 100 (pas une variation ; 75 signifie 75 %). |
| methode_consolidation | Méthode renseignée au niveau du lien, pas calculée. Les codes IG, MEE, IP, HP, NA sont également acceptés. |

### Exemple : cession de 25 % des titres à un nouvel acquéreur

Si la holding détenait 100 %, enregistrer deux lignes à la même date et avec le même numéro :

| N° | Date | Type | Détentrice | Détenue | Détention après | Méthode |
|---|---|---|---|---|---:|---|
| EVT-003 | 2024-07-12 | Cession | Atlas Holding | Orion Digital | 75 | Intégration globale |
| EVT-003 | 2024-07-12 | Acquisition | Nova Invest | Orion Digital | 25 | Hors périmètre |

Les deux lignes sont appliquées ensemble. Une cession totale utilise un pourcentage de 0 ; le lien disparaît (et une entité sans lien actif disparaît également du graphe). Les détentions déclarées d'une même société ne peuvent pas dépasser 100 % après chaque événement. Un total inférieur à 100 % signifie simplement que certains actionnaires ne figurent pas dans le registre. L'historique est trié par date puis par numéro d'événement (ordre naturel) : les numéros doivent représenter l'ordre juridique pour les opérations d'une même journée.

`events.example.json` fournit les 15 lignes fictives utilisées par le prototype. `events.schema.json` documente le contrat canonique. Veillez à charger **l'historique entier**, pas seulement les événements de la dernière page ou de la période courante.

### Authentification et confidentialité

- Configurez CORS sur votre propre API pour autoriser précisément l'origine de votre front-end et les méthodes/en-têtes nécessaires (`GET`, `Authorization` si utilisé). Pour une session par cookies, un réglage CORS avec origine explicite et credentials est requis.
- Utilisez HTTPS sur l'API en production. Le front peut recevoir un **jeton Bearer utilisateur de courte durée**, saisi dans l'interface et conservé uniquement en mémoire pendant la page ouverte. Ne mettez jamais un secret de serveur, une clé administrateur ou un mot de passe dans `api-config.js`, dans un fichier Git ou dans l'URL.
- Si l'API exige une clé secrète côté serveur, placez-la derrière un backend/proxy authentifié (non fourni). L'autorisation des données doit être vérifiée par le serveur ; le client ne constitue pas un contrôle d'accès.
- Pour des informations patrimoniales réelles, gardez les données et le backend privés. Un dépôt GitHub privé ne signifie pas automatiquement que le site GitHub Pages est privé. Vérifiez la configuration d'accès adaptée à votre offre. Ne publiez pas de JSON/CSV réel dans le dépôt. La démonstration publique n'inclut que des données fictives.
- Le serveur `server.cjs` est un exemple local, **pas** un backend de production.

## Héberger sur GitHub Pages

1. Créez un dépôt GitHub et déposez **le contenu** de ce dossier à la racine du dépôt.
2. Dans `Settings → Pages`, sélectionnez `Deploy from a branch`, puis la branche `main` et `/(root)`.
3. Enregistrez. Une fois Pages publié, ouvrez son URL. Le fichier `api-config.js` définit le mode et l'endpoint de départ.

GitHub Pages héberge les fichiers statiques ; il n'exécute pas le serveur Node `server.cjs`. Déployez votre API séparément. Référence : https://docs.github.com/en/pages/getting-started-with-github-pages/configuring-a-publishing-source-for-your-github-pages-site

## Fichiers

- `index.html`, `style.css` — interface.
- `app.js` — moteur de chronologie, simulation D3, registre et contrôles.
- `api-config.js` — URL, format JSON, champs et pagination.
- `api.js` — client REST GET, normalisation et validation élémentaire.
- `events.example.json`, `events.schema.json` — exemple et contrat.
- `server.cjs` — serveur HTTP local et API fictive.
- `d3.min.js`, `d3-LICENSE.txt` — D3.js et licence.
- `tests/` — tests automatisés du client et du jeu d'événements.

Tests : `npm test` (Node.js 18+). Aucune dépendance externe à installer.

## Limites du prototype

La méthode de consolidation est une donnée illustrative renseignée par l'utilisateur ou l'API. Il ne s'agit pas d'un moteur de consolidation comptable. Le graphe représente des participations directes déclarées, pas le pourcentage économique indirect, les droits de vote ni le contrôle juridique. Les entités sont identifiées par leur libellé dans ce prototype : évitez les homonymies et renommez les champs vers un identifiant stable si votre référentiel distingue des sociétés de même nom. Les écritures dans une API de production et l'intégration d'un fournisseur d'identité ne sont pas incluses.
