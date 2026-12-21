export const GRATUIT = "FREE_LIC_FIN_SAISON";
export const PRATIQUES = ["Route", "VTT", "Gravel"];
export const PAIEMENTS = ["Virement", "Chèque", "Carte bleue", "Espèces"];
export const UUID = /^[a-f0-9]{8}-[a-f0-9]{4}-4[a-f0-9]{3}-[89ab][a-f0-9]{3}-[a-f0-9]{12}$/;

const objet = v => v !== null && typeof v === "object" && !Array.isArray(v);
const texte = v => typeof v === "string" && v.trim().length > 0;
const liste = v => Array.isArray(v) && v.length > 0;

export function campagne(config, année) {
  if (!objet(config) || !/^[1-9]\d{3}$/.test(année) || !Object.hasOwn(config, année)) {
    throw new Error("Campagne inconnue.");
  }
  if (config[année]?.ouverte !== true) throw new Error("Campagne fermée.");
  return "./data/tarifs-" + année + ".json";
}

export function validerTarifs(grille, année) {
  const tarifs = new Map();
  const invalide = () => { throw new Error("Grille tarifaire invalide."); };
  if (grille?.annee !== année || !Array.isArray(grille.colonnes) ||
      grille.colonnes.length !== 3 || !grille.colonnes.every(texte) ||
      new Set(grille.colonnes).size !== 3 || !liste(grille.groupes)) invalide();

  for (const groupe of grille.groupes) {
    if (!texte(groupe?.titre) || !liste(groupe.lignes)) invalide();
    for (const ligne of groupe.lignes) {
      if (!texte(ligne?.label) || !Array.isArray(ligne.prix) ||
          ligne.prix.length !== 3 || !ligne.prix.some(objet)) invalide();
      for (const prix of ligne.prix) {
        if (prix === null) continue;
        if (!objet(prix) || !texte(prix.code) || !/^[A-Z0-9_]+$/.test(prix.code) ||
            prix.code === GRATUIT || tarifs.has(prix.code) || !texte(prix.libelle) ||
            !Number.isFinite(prix.montant) || prix.montant <= 0 ||
            !Number.isSafeInteger(Math.round(prix.montant * 100)) ||
            Math.round(prix.montant * 100) / 100 !== prix.montant) invalide();
        const { code, libelle, montant } = prix;
        tarifs.set(code, { code, libelle, montant });
      }
    }
  }
  return tarifs;
}

// Ne jamais recopier fields en bloc, même après vérification de la provenance.
export const IDENTITE = ["type_adhesion", "civilite", "nom", "prenom", "date_naissance", "licence"];
export const CONTACT = ["adresse", "cp", "ville", "telephone", "email"];

export function renouvellement(fields) {
  const invalide = () => { throw new Error("Renouvellement à vérifier avec le club."); };
  if (!objet(fields) || fields.type_adhesion !== "renouvellement" ||
      !["Monsieur", "Madame"].includes(fields.civilite) ||
      !IDENTITE.every(k => texte(fields[k])) || !/^\d{6}$/.test(fields.licence) ||
      !/^\d{4}-\d{2}-\d{2}$/.test(fields.date_naissance) ||
      !Number.isFinite(Date.parse(fields.date_naissance)) ||
      new Date(fields.date_naissance).toISOString().slice(0, 10) !== fields.date_naissance ||
      !CONTACT.every(k => fields[k] == null || typeof fields[k] === "string") ||
      !Array.isArray(fields.pratique) || !fields.pratique.every(p => PRATIQUES.includes(p)) ||
      !["Oui", "Non"].includes(fields.vae)) invalide();

  const valeurs = {};
  for (const k of [...IDENTITE, ...CONTACT, "vae"]) valeurs[k] = fields[k] ?? "";
  valeurs.pratique = [...fields.pratique];
  if (Object.hasOwn(fields, "reglement") || Object.hasOwn(fields, "cotisation")) {
    if (!texte(fields.reglement) || fields.cotisation?.code !== GRATUIT ||
        fields.cotisation.montant !== 0) invalide();
    valeurs.reglement = fields.reglement;
    valeurs.cotisation = {
      code: GRATUIT,
      libelle: texte(fields.cotisation.libelle) ? fields.cotisation.libelle : fields.reglement,
      montant: 0
    };
  }
  return valeurs;
}

const notifications = ["SENT", "NOT_SENT", "UNKNOWN"];
const échecs = ["REJECTED", "BUSY", "UNAVAILABLE", "INVALID_TOKEN"];
const anomalies = ["REQUEST_CONFLICT", "REVIEW_REQUIRED"];

export function réponseValide(data, attente) {
  const consultation = attente.action === "prefill";
  const type = consultation ? "CV77_PREFILL_RESULT" : "CV77_ADHESION_RESULT";
  if (!objet(data) || data.type !== type || typeof data.year !== "string" ||
      !/^[1-9]\d{3}$/.test(data.year) || data.year !== attente.year ||
      ("annee" in data && data.annee !== attente.year) ||
      data.requestId !== attente.requestId || !UUID.test(data.requestId) ||
      ("message" in data && typeof data.message !== "string")) return false;

  if (data.ok === false) {
    return !("fields" in data || "adhesionNumber" in data || "emails" in data || "replayed" in data) &&
      (échecs.includes(data.status) || (!consultation && anomalies.includes(data.status)));
  }
  if (data.ok !== true) return false;
  if (consultation) return data.status === "PREFILL_READY" && objet(data.fields);
  return data.status === "REGISTERED" && typeof data.adhesionNumber === "string" &&
    new RegExp("^CV77-" + attente.year + "-[0-9]{4}$").test(data.adhesionNumber) &&
    typeof data.replayed === "boolean" && objet(data.emails) &&
    notifications.includes(data.emails.member) && notifications.includes(data.emails.club);
}

export function messageValide(event, origine, source, attente) {
  return Boolean(source && origine && event.origin === origine && event.source === source &&
    réponseValide(event.data, attente));
}
