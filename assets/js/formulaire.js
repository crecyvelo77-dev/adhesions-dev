import { chaîne, COURRIEL, CONTACT, IDENTITE, PAIEMENTS, PRATIQUES } from "./contrat.js";
import { photo, signature } from "./pieces.js";

const parId = id => document.getElementById(id);
const euros = new Intl.NumberFormat("fr-FR", { style: "currency", currency: "EUR" });
const nettoyer = s => s.trim().replace(/\s+/g, " ");

function choix(nom, valeur, texte, description) {
  const label = document.createElement("label");
  const radio = document.createElement("input");
  radio.type = "radio";
  radio.name = nom;
  radio.value = valeur;
  radio.required = true;
  if (description) radio.setAttribute("aria-label", description);
  label.append(radio, " " + texte);
  return label;
}

function afficherTarifs(grille, gratuité) {
  parId("gratuit").hidden = !gratuité;
  parId("paiement").hidden = Boolean(gratuité);
  parId("tarifs").querySelector(".tableau").hidden = Boolean(gratuité);
  if (gratuité) return;

  for (const nom of grille.colonnes) {
    const th = document.createElement("th");
    th.scope = "col";
    th.textContent = nom;
    parId("colonnes").append(th);
  }
  const tableau = parId("tarifsBody");
  for (const groupe of grille.groupes) {
    const titre = document.createElement("th");
    titre.colSpan = 4;
    titre.textContent = groupe.titre;
    tableau.insertRow().append(titre);
    for (const ligne of groupe.lignes) {
      const row = tableau.insertRow();
      const th = document.createElement("th");
      th.scope = "row";
      th.textContent = ligne.label;
      row.append(th);
      for (const prix of ligne.prix) {
        const cellule = row.insertCell();
        if (!prix) {
          cellule.textContent = "—";
          continue;
        }
        const montant = euros.format(prix.montant);
        cellule.append(choix("cotisation_choice", prix.code, montant, prix.libelle + " " + montant));
      }
    }
  }
  for (const mode of PAIEMENTS) {
    const label = choix("reglement", mode, mode);
    label.className = "pill";
    parId("modes").append(label);
  }
}

export function ouvrirFormulaire(année, grille, tarifs, initial, soumettre) {
  const form = parId("adhesionForm");
  const champs = form.elements;
  const valeur = nom => champs.namedItem(nom)?.value ?? "";
  const pratiques = () => [...champs.pratique].filter(c => c.checked).map(c => c.value);
  const tarif = () => initial?.cotisation ?? tarifs.get(valeur("cotisation_choice"));
  const mode = () => initial?.reglement ?? valeur("reglement");
  const bouton = parId("submitBtn");
  let figé = false;
  let attesté = false;

  afficherTarifs(grille, initial?.cotisation);
  parId("identiteFixe").hidden = !initial;
  const dessin = signature(parId("signaturePad"), parId("clearSig"));
  const image = photo(parId("photo_identite"), parId("photo"), parId("clearPhoto"),
    parId("photoInfo"), () => { bouton.disabled = figé || image.enCours(); });

  const erreurSignature = parId("erreurSignature");
  const textes = form.querySelectorAll('input[type="text"], input[type="date"], input[type="tel"], input[type="email"]');
  function erreurTexte(champ) {
    const s = champ.value;
    if (s.length > 512) return "Limite de 512 caractères dépassée (" + s.length + " unités UTF-16). Réduisez ce champ.";
    if (!chaîne(s)) return "Supprimez les caractères de contrôle, les caractères invalides ou les blancs seuls.";
    if (!s) return ""; // Les attributs required dépendent du parcours.
    if (champ.name === "email" && !COURRIEL.test(s)) return "Saisissez une adresse complète avec un domaine, par exemple nom@example.fr.";
    if (champ.name === "date_naissance" && !/^\d{4}-\d{2}-\d{2}$/.test(s)) return "Indiquez une année sur quatre chiffres.";
    return "";
  }

  function actualiser() {
    const étranger = valeur("pays_naissance") === "Etranger";
    parId("wrap_departement_naissance").hidden = étranger;
    parId("wrap_pays_etranger").hidden = !étranger;
    champs.pays_naissance_detail.required = étranger;
    if (étranger) champs.departement_naissance.value = "";
    else champs.pays_naissance_detail.value = "";

    champs.licence.required = valeur("type_adhesion") === "renouvellement";
    parId("licence_hint").textContent = champs.licence.required
      ? "Obligatoire en renouvellement (6 chiffres)." : "Facultatif en première adhésion.";
    champs.pratique[0].setCustomValidity(pratiques().length ? "" : "Choisissez au moins une pratique.");
    for (const champ of textes) champ.setCustomValidity(erreurTexte(champ));
    const cotisation = tarif();
    const montant = cotisation
      ? cotisation.libelle + " — " + euros.format(cotisation.montant) : "À sélectionner";
    parId("cotisation_affiche").textContent = montant;
    parId("recapBox").textContent = [
      [année, valeur("type_adhesion"), valeur("civilite"), valeur("prenom"), valeur("nom")].filter(Boolean).join(" "),
      [valeur("email"), valeur("telephone")].filter(Boolean).join(" · "),
      "Pratiques : " + pratiques().join(", ") + " · VAE : " + valeur("vae"),
      "Cotisation : " + montant,
      "Règlement : " + mode()
    ].join("\n");
  }

  function vider() {
    form.reset();
    attesté = false;
    champs.sante_ack.checked = false;
    dessin.vider();
    erreurSignature.hidden = true;
    image.vider();
    for (const champ of form.querySelectorAll("input")) champ.setCustomValidity("");
    parId("recapBox").textContent = "";
    parId("cotisation_affiche").textContent = "";
  }

  function réinitialiser() {
    if (figé) return;
    vider();
    if (initial) {
      for (const nom of [...IDENTITE, ...CONTACT, "vae"]) champs.namedItem(nom).value = initial[nom];
      for (const c of champs.pratique) c.checked = initial.pratique.includes(c.value);
      for (const nom of IDENTITE) {
        for (const c of form.querySelectorAll('[name="' + nom + '"]')) {
          if (c.type === "radio") c.disabled = !c.checked;
          else c.readOnly = true;
        }
      }
    }
    actualiser();
  }

  function normaliser(champ) {
    if (champ.readOnly || !["text", "tel", "email"].includes(champ.type)) return;
    if (erreurTexte(champ)) return;
    let v = nettoyer(champ.value);
    if (champ.name === "departement_naissance") {
      v = v.toUpperCase().replace(/\s+/g, "");
      if (/^\d$/.test(v)) v = "0" + v;
    }
    if (champ.name === "telephone") {
      const chiffres = v.replace(/^\+33\s*/, "0").replace(/\D/g, "");
      if (chiffres.length === 10) v = chiffres.match(/../g).join(" ");
    }
    champ.value = v;
  }

  for (const id of ["clearSig", "signaturePad"]) {
    parId(id).addEventListener(id === "clearSig" ? "click" : "pointerdown", () => { erreurSignature.hidden = true; });
  }
  form.addEventListener("input", actualiser);
  form.addEventListener("change", actualiser);
  form.addEventListener("focusout", e => {
    normaliser(e.target);
    if (!figé) actualiser();
  });
  champs.sante_ack.addEventListener("change", e => {
    attesté = e.isTrusted && champs.sante_ack.checked;
  });
  parId("resetBtn").addEventListener("click", réinitialiser);
  parId("printBtn").addEventListener("click", () => window.print());

  function fermer() {
    figé = true;
    bouton.disabled = true;
    form.hidden = true;
    vider();
    dessin.détacher();
    form.remove();
  }

  form.addEventListener("submit", e => {
    e.preventDefault();
    if (figé || image.enCours()) return;
    for (const champ of form.querySelectorAll("input")) normaliser(champ);
    actualiser();
    if (!attesté) champs.sante_ack.checked = false;
    if (!form.reportValidity() || !tarif() || !pratiques().every(v => PRATIQUES.includes(v))) return;
    if (initial && IDENTITE.some(k => valeur(k) !== initial[k])) {
      fermer();
      parId("status").textContent = "Identité modifiée. Contactez le club pour vérifier le lien.";
      return;
    }
    if (!initial?.cotisation && !PAIEMENTS.includes(mode())) return;

    const bulletin = { year: année };
    for (const nom of [...IDENTITE, ...CONTACT, "nom_naissance", "commune_naissance",
      "departement_naissance", "pays_naissance", "pays_naissance_detail", "vae"]) {
      bulletin[nom] = valeur(nom);
    }
    bulletin.pratique = pratiques();
    bulletin.cotisation = tarif();
    bulletin.reglement = mode();
    bulletin.sante_ack = true;
    try {
      bulletin.signature = dessin.lire();
    } catch {
      erreurSignature.hidden = false;
      erreurSignature.focus();
      return;
    }
    if (image.lire()) bulletin.photo = image.lire();

    fermer();
    soumettre(bulletin);
  });

  réinitialiser();
  form.hidden = false;
}
