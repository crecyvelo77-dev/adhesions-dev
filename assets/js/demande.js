import { UUID, réponseValide } from "./contrat.js";

// Uniquement le couple de suivi survit au rechargement de cet onglet.
// Perdre le JSON interdit la reprise automatique ou la création d'un autre UUID.
const clé = année => "cv77.dev.demande." + année;

export function référence(année) {
  const id = sessionStorage.getItem(clé(année));
  if (id !== null && !UUID.test(id)) throw new Error("Référence illisible.");
  return id;
}

export const ANNULATION = Symbol("Annulation avant transmission");

export function préparer(bulletin, envoyer) {
  const { year, token, ...champs } = bulletin;
  const action = token === undefined ? "register" : "registerLinked";
  if (référence(year)) throw new Error("Demande déjà en cours.");
  const requestId = crypto.randomUUID();
  let json = JSON.stringify({ v: 1, action, year, requestId, token,
    bulletin: { ...champs, client_timestamp: new Date().toISOString() } });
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
      if (!réponseValide(résultat, { action, year, requestId })) throw new Error();
    } catch (e) {
      if (e === ANNULATION) {
        phase = "terminée";
        json = null;
        if (tentatives === 1 && référence(year) === requestId) sessionStorage.removeItem(clé(year));
        return { annulée: true, déjàTransmise: tentatives > 1 };
      }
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


export function canonique(v) {
  if (Array.isArray(v)) return "[" + v.map(canonique).join(",") + "]";
  if (v === null || typeof v !== "object") return JSON.stringify(v);
  return "{" + Object.keys(v).sort().map(k => JSON.stringify(k) + ":" + canonique(v[k])).join(",") + "}";
}

export async function codeAdministratif(body) {
  const { v, year, action, requestId } = body;
  const octets = new TextEncoder().encode(canonique(body));
  const hash = new Uint8Array(await crypto.subtle.digest("SHA-256", octets));
  const digest = btoa(String.fromCharCode(...hash)).replaceAll("+", "-").replaceAll("/", "_").replace(/=+$/, "");
  const code = JSON.stringify({ v, year, action, requestId, digest });
  if (code.length > 512) throw new Error("Code invalide.");
  return code;
}

// Seul le serveur vérifie la signature et la liaison au contenu.
export function ticketPlausible(ticket, maintenant = Math.floor(Date.now() / 1000)) {
  const m = /^v1\.([1-9]\d{0,14})\.([1-9]\d{0,14})\.[A-Za-z0-9_-]{42}[AEIMQUYcgkosw048]$/.exec(ticket);
  return !!m && +m[2] === +m[1] + 600 && +m[1] <= maintenant && maintenant < +m[2];
}
