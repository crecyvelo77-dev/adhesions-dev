// Premier script, sans dépendance. Ne jamais transmettre l'URL initiale aux modules.
(() => {
  const année = /^\?annee=([1-9]\d{3})$/.exec(location.search)?.[1];
  const fragment = location.hash;
  const jeton = /^#token=([A-Za-z0-9_-]{43})$/.exec(fragment)?.[1];
  const invalide = !année || (fragment !== "" && !jeton);

  history.replaceState(null, "", location.pathname + (année ? "?annee=" + année : ""));
  const erreur = () => {
    document.getElementById("status").textContent =
      "Formulaire indisponible. Vérifiez le lien auprès du club.";
  };
  document.addEventListener("DOMContentLoaded", () => {
    if (invalide) return erreur();
    import("./adhesion.js").then(({ démarrer }) => démarrer(année, jeton)).catch(erreur);
  }, { once: true });
})();
