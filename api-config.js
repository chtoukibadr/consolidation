/*
 * Configuration publique du front-end. Ne jamais mettre de secret ici.
 * Passez defaultSource à "api" et endpoint à l'URL de votre API.
 */
window.ATLAS_CONFIG = {
  defaultSource: "demo",          // "demo" ou "api"
  rest: {
    endpoint: "./events.example.json",
    // Exemple réel : "https://api.mon-domaine.fr/evenements"
    // Serveur de démonstration local : "./api/evenements"
    itemsPath: "",               // "" = tableau, data, events ou results détectés
    nextPath: "",                // ex. "links.next" pour une pagination par URL
    maxPages: 40,
    credentials: "omit",         // "include" seulement pour une API avec session/cookies et CORS adapté
    fields: {
      number: "numero_evenement",
      date: "date_evenement",
      type: "type_evenement",
      holder: "entite_detentrice",
      held: "entite_detenue",
      percentage: "pourcentage_detention",
      method: "methode_consolidation",
      holderKind: "type_entite_detentrice", // facultatif
      heldKind: "type_entite_detenue"       // facultatif
    }
  }
};
