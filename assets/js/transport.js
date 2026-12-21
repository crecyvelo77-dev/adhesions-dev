import { messageValide } from "./contrat.js";

// À renseigner uniquement après vérification du déploiement DEV et de la fenêtre
// émettrice. [] désigne la fenêtre de l'iframe elle-même, [0] sa première fille.
const DEV = Object.freeze({
  actif: false,
  origineFormulaire: null,
  destination: null,
  origineRéponse: null,
  cheminFenêtre: null
});

export function vérifierDEV() {
  const origineHTTPS = valeur => {
    const url = new URL(valeur);
    return url.protocol === "https:" && url.origin === valeur && !valeur.includes("*");
  };
  if (DEV.actif !== true || location.origin !== DEV.origineFormulaire ||
      !origineHTTPS(DEV.origineFormulaire) || !origineHTTPS(DEV.origineRéponse) ||
      DEV.origineFormulaire === DEV.origineRéponse ||
      !Array.isArray(DEV.cheminFenêtre) ||
      !DEV.cheminFenêtre.every(i => Number.isSafeInteger(i) && i >= 0)) {
    throw new Error("Transport DEV verrouillé.");
  }
  const url = new URL(DEV.destination);
  if (url.protocol !== "https:" || url.username || url.password || url.search || url.hash) {
    throw new Error("Destination DEV invalide.");
  }
}

function fenêtreAttendue(iframe) {
  try {
    return DEV.cheminFenêtre.reduce((w, index) => w.frames[index], iframe.contentWindow);
  } catch {
    return null;
  }
}

// Une fenêtre par tentative. Seul un postMessage corrélé clôt l'attente.
export function envoyer(json) {
  vérifierDEV();
  const { action, year, requestId } = JSON.parse(json);
  const attente = { action, year, requestId };
  return new Promise((resolve, reject) => {
    const iframe = document.createElement("iframe");
    iframe.hidden = true;
    iframe.name = "cv77-" + crypto.randomUUID();
    iframe.referrerPolicy = "no-referrer";
    const post = document.createElement("form");
    post.hidden = true;
    post.method = "post";
    post.action = DEV.destination;
    post.target = iframe.name;
    const champ = document.createElement("input");
    champ.type = "hidden";
    champ.name = "payload";
    champ.value = json;
    post.append(champ);

    function terminer(résultat) {
      clearTimeout(délai);
      window.removeEventListener("message", recevoir);
      iframe.remove();
      if (résultat) resolve(résultat);
      else reject(new Error("Aucune réponse vérifiée."));
    }
    function recevoir(event) {
      if (messageValide(event, DEV.origineRéponse, fenêtreAttendue(iframe), attente)) {
        terminer(event.data);
      }
    }
    const délai = setTimeout(() => terminer(null), 45000);
    window.addEventListener("message", recevoir);
    try {
      document.body.append(iframe, post);
      post.submit();
    } catch {
      terminer(null);
    } finally {
      champ.value = "";
      post.remove();
    }
  });
}
