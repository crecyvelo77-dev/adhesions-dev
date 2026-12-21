import { campagne, validerTarifs, renouvellement, réponseValide } from "./contrat.js";
import { ouvrirFormulaire } from "./formulaire.js";
import { envoyer, vérifierDEV } from "./transport.js";
import { préparer, référence } from "./demande.js";

const parId = id => document.getElementById(id);
const statut = texte => { parId("status").textContent = texte; };
const reprise = parId("retry");
const courriels = {
  SENT: "accepté par Gmail, livraison non garantie",
  NOT_SENT: "envoi non commencé",
  UNKNOWN: "envoi à vérifier"
};

async function lire(chemin) {
  const réponse = await fetch(chemin, { cache: "no-store", mode: "same-origin", redirect: "error" });
  if (!réponse.ok) throw new Error();
  return réponse.json();
}

function afficherRéférence(année, id) {
  parId("reference").textContent = "Référence à conserver : " + année + " / " + id;
  parId("reference").hidden = false;
}

function confirmer(r) {
  parId("confirmation").textContent = "Inscription enregistrée · " + r.adhesionNumber;
  parId("confirmation").hidden = false;
  statut(r.replayed ? "Inscription déjà enregistrée. Confirmation retrouvée." : "Votre bulletin est enregistré.");
  parId("notifications").textContent = [
    "Courriel adhérent : " + courriels[r.emails.member],
    "Courriel club : " + courriels[r.emails.club],
    "En DEV, seule la boîte de test est destinataire. Ne renvoyez pas le bulletin pour un courriel."
  ].join("\n");
  parId("notifications").hidden = false;
}

function suivre(demande) {
  async function tentative() {
    reprise.hidden = reprise.disabled = true;
    reprise.onclick = null;
    statut("Transmission en cours. Gardez cette page ouverte.");
    parId("suivi").focus();
    const état = await demande.transmettre();
    if (!état) return;
    const { résultat: r, incertaine, tentatives } = état;
    if (r.ok === true && r.status === "REGISTERED") {
      confirmer(r);
      return;
    }
    const messages = {
      BUSY: "Service occupé. Patientez avant de réessayer.",
      UNAVAILABLE: "Service indisponible. Attendez son rétablissement.",
      SANS_REPONSE: "Aucune confirmation vérifiée. L’inscription est peut-être enregistrée.",
      REJECTED: "Demande refusée. Vérifiez la saisie et la campagne avec le club.",
      REVIEW_REQUIRED: "État incertain. Une vérification par le club est nécessaire.",
      REQUEST_CONFLICT: "Conflit de référence. Faites vérifier la demande initiale.",
      INVALID_TOKEN: "Lien inutilisable. Faites vérifier le lien et l’identité par le club."
    };
    const motif = r.status === "REJECTED" ? r.message : "";
    const action = état.reprise
      ? "Seule une nouvelle tentative strictement identique est possible."
      : "Ne recommencez pas l’inscription. Communiquez la référence au club.";
    statut([messages[r.status], motif, incertaine && "Une tentative précédente reste à vérifier.", action]
      .filter(Boolean).join(" "));
    if (état.reprise) {
      reprise.hidden = false;
      setTimeout(() => {
        reprise.onclick = tentative;
        reprise.disabled = false;
      }, 5000 * tentatives);
    }
  }
  tentative();
}

async function consulter(year, token) {
  statut("Vérification du lien de renouvellement…");
  const requête = { action: "prefill", year, requestId: crypto.randomUUID(), token };
  const r = await envoyer(JSON.stringify(requête));
  if (!réponseValide(r, requête)) throw new Error();
  if (!r.ok) {
    const raisons = {
      INVALID_TOKEN: "Lien inutilisable. Faites vérifier votre lien et votre identité par le club.",
      REJECTED: "Renouvellement refusé. Faites vérifier la campagne par le club.",
      BUSY: "Service occupé. Patientez avant de rouvrir le lien du courriel.",
      UNAVAILABLE: "Service indisponible. Rouvrez le lien du courriel après rétablissement."
    };
    statut(raisons[r.status]);
    return null;
  }
  return renouvellement(r.fields);
}

export async function démarrer(année, jeton) {
  parId("titre").textContent = "Bulletin d’adhésion " + année;
  document.title = parId("titre").textContent + " – Crécyvélo 77";
  let chemin;
  try {
    const id = référence(année);
    if (id) {
      afficherRéférence(année, id);
      statut("Une demande a déjà été transmise ou préparée. Le bulletin initial n’est plus disponible. " +
        "Tout nouvel envoi est suspendu. Faites vérifier la référence par le club.");
      return;
    }
    const config = await lire("./data/campagnes.json");
    chemin = campagne(config, année);
  } catch (e) {
    statut(["Campagne fermée.", "Campagne inconnue."].includes(e.message)
      ? e.message : "Impossible de vérifier la campagne ou le suivi. Envoi bloqué.");
    return;
  }

  let grille, tarifs;
  try {
    grille = await lire(chemin);
    tarifs = validerTarifs(grille, année);
  } catch {
    statut("Tarifs indisponibles ou incohérents pour cette campagne. Envoi bloqué.");
    return;
  }
  try {
    vérifierDEV();
  } catch {
    statut("Configuration DEV verrouillée. Aucun envoi possible.");
    return;
  }

  let initial;
  if (jeton) {
    try {
      initial = await consulter(année, jeton);
      if (!initial) return;
    } catch {
      statut("Renouvellement indisponible. Faites vérifier votre lien et votre identité par le club.");
      return;
    }
  }
  statut("Formulaire de développement · " + année);
  ouvrirFormulaire(année, grille, tarifs, initial, bulletin => {
    let demande;
    try {
      if (jeton) bulletin.token = jeton;
      demande = préparer(bulletin, envoyer);
    } catch {
      statut("Suivi de la demande impossible. Envoi suspendu. Contactez le club.");
      return;
    } finally {
      jeton = undefined;
    }
    afficherRéférence(année, demande.requestId);
    suivre(demande);
  });
}
