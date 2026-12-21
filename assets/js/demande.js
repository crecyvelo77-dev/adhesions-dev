import { UUID, réponseValide } from "./contrat.js";

// Uniquement le couple de suivi survit au rechargement de cet onglet.
// Perdre le JSON interdit la reprise automatique ou la création d'un autre UUID.
const clé = année => "cv77.dev.demande." + année;

export function référence(année) {
  const id = sessionStorage.getItem(clé(année));
  if (id !== null && !UUID.test(id)) throw new Error("Référence illisible.");
  return id;
}

export function préparer(bulletin, envoyer) {
  const year = bulletin.year;
  if (référence(year)) throw new Error("Demande déjà en cours.");
  const requestId = crypto.randomUUID();
  let json = JSON.stringify({ ...bulletin, requestId, client_timestamp: new Date().toISOString() });
  sessionStorage.setItem(clé(year), requestId);
  if (référence(year) !== requestId) throw new Error("Référence non conservée.");

  let phase = "prête";
  let incertaine = false;
  let tentatives = 0;

  async function transmettre() {
    if (phase !== "prête") return;
    phase = "attente";
    tentatives++;
    let résultat;
    try {
      résultat = await envoyer(json);
      if (!réponseValide(résultat, { year, requestId })) throw new Error();
    } catch {
      résultat = { status: "SANS_REPONSE" };
    }
    const statut = résultat.status;
    if (["SANS_REPONSE", "UNAVAILABLE"].includes(statut)) incertaine = true;
    const reprise = ["SANS_REPONSE", "UNAVAILABLE", "BUSY"].includes(statut) && tentatives < 3;
    phase = reprise ? "prête" : "terminée";
    if (!reprise) json = null;
    // Même un refus après un délai dépassé ne lève pas le blocage.
    return { résultat, reprise, incertaine, tentatives };
  }
  return { requestId, transmettre };
}
