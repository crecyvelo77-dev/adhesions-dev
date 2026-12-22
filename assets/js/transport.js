import { messageValide } from "./contrat.js";

// Paramètres à qualifier ensemble pour un déploiement donné. Aucun apprentissage.
const DEV = Object.freeze({
  actif: true,
  origineFormulaire: "https://crecyvelo77-dev.github.io",
  destination: "https://script.google.com/macros/s/AKfycbzXkEN_z3LiG1Zl_o0gAshn8F2vLGgMGyO9j52jEFvaLdhhoeAta0x-Qq4HBWzdwqLmpw/exec",
  origineRéponse: "https://n-g2cmeydn76gkt7zvjxe4sro2x2lnpufhbgbja5y-0lu-script.googleusercontent.com",
  cheminFenêtre: [0,0]
});

export function vérifierDEV() {
  const origineHTTPS = valeur => {
    const url = new URL(valeur);
    return url.protocol === "https:" && url.origin === valeur && !valeur.includes("*");
  };
  if (window !== window.top || DEV.actif !== true || location.origin !== DEV.origineFormulaire ||
      !origineHTTPS(DEV.origineFormulaire) || !origineHTTPS(DEV.origineRéponse) ||
      DEV.origineFormulaire === DEV.origineRéponse ||
      !Array.isArray(DEV.cheminFenêtre) ||
      DEV.cheminFenêtre.length !== 2 || DEV.cheminFenêtre[0] !== 0 || DEV.cheminFenêtre[1] !== 0 ||
      !/^https:\/\/(?:script\.google\.com|[a-z0-9-]+\.googleusercontent\.com)$/.test(DEV.origineRéponse)) {
    throw new Error("Transport DEV verrouillé.");
  }
  if (!/^https:\/\/script\.google\.com\/macros\/s\/[A-Za-z0-9_-]+\/exec$/.test(DEV.destination)) {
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
    if (new TextEncoder().encode(json).length > 2097152 ||
        new URLSearchParams({ payload: json }).toString().length > 4194304) {
      throw new Error("Demande trop volumineuse.");
    }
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
      window.removeEventListener("pagehide", interrompre);
      iframe.remove();
      if (résultat) resolve(résultat);
      else reject(new Error("Aucune réponse vérifiée."));
    }
    function recevoir(event) {
      if (event.isTrusted && messageValide(event, DEV.origineRéponse, fenêtreAttendue(iframe), attente)) {
        terminer(event.data);
      }
    }
    const interrompre = () => terminer(null);
    window.addEventListener("pagehide", interrompre);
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
