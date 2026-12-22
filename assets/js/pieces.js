const MAX_PNG = 512 * 1024;
const CÔTÉ = 4096;
const PIXELS = 8_000_000;

export function résolution(w, h, densité) {
  const ratio = Math.min(densité || 1, CÔTÉ / w, CÔTÉ / h, Math.sqrt(PIXELS / (w * h)));
  return { largeur: Math.max(1, Math.floor(w * ratio)), hauteur: Math.max(1, Math.floor(h * ratio)), ratio };
}

// Même contrôle de structure que checkImage_ sur les octets réellement exportés.
export function vérifierSignature(url, largeur, hauteur) {
  const préfixe = "data:image/png;base64,";
  const refuser = () => { throw new Error("Signature PNG invalide ou trop grande."); };
  if (!url.startsWith(préfixe) || largeur < 1 || hauteur < 1 || largeur > CÔTÉ ||
      hauteur > CÔTÉ || largeur * hauteur > PIXELS) refuser();
  const base64 = url.slice(préfixe.length);
  if (base64.length > 4 * Math.ceil(MAX_PNG / 3)) refuser();
  const brut = atob(base64);
  if (brut.length > MAX_PNG || brut.length < 45 || btoa(brut) !== base64) refuser();
  const vue = new DataView(Uint8Array.from(brut, c => c.charCodeAt(0)).buffer);
  const entier = i => vue.getUint32(i);
  if (entier(0) !== 0x89504e47 || entier(4) !== 0x0d0a1a0a ||
      entier(8) !== 13 || entier(12) !== 0x49484452 ||
      entier(16) !== largeur || entier(20) !== hauteur) refuser();
  let pixels = false;
  for (let i = 33; i + 12 <= brut.length;) {
    const taille = entier(i), type = entier(i + 4);
    i += taille + 12;
    if (i > brut.length || type === 0x49484452) refuser();
    if (type === 0x49444154 && taille) pixels = true;
    if (type === 0x49454e44) {
      if (!pixels || taille || i !== brut.length) refuser();
      return { dataUrl: url, mime: "image/png" };
    }
  }
  refuser();
}

export function signature(canvas, effacer) {
  const ctx = canvas.getContext("2d");
  let traits = [];
  let pointeur = null;

  function tracer(trait) {
    ctx.beginPath();
    for (const [x, y] of trait) ctx.lineTo(x * canvas.width, y * canvas.height);
    ctx.stroke();
  }
  function adapter() {
    if (!canvas.clientWidth || !canvas.clientHeight) return;
    const { largeur, hauteur, ratio } = résolution(canvas.clientWidth, canvas.clientHeight, window.devicePixelRatio);
    canvas.width = largeur;
    canvas.height = hauteur;
    ctx.lineWidth = 2 * ratio;
    ctx.lineCap = ctx.lineJoin = "round";
    traits.forEach(tracer);
  }
  function point(e) {
    const r = canvas.getBoundingClientRect();
    return [(e.clientX - r.left) / r.width, (e.clientY - r.top) / r.height];
  }
  canvas.addEventListener("pointerdown", e => {
    if (pointeur !== null || e.button !== 0) return;
    canvas.setPointerCapture(e.pointerId);
    pointeur = e.pointerId;
    traits.push([point(e)]);
  });
  canvas.addEventListener("pointermove", e => {
    if (e.pointerId !== pointeur) return;
    const trait = traits.at(-1);
    trait.push(point(e));
    tracer(trait.slice(-2));
  });
  canvas.addEventListener("lostpointercapture", e => {
    if (e.pointerId === pointeur) pointeur = null;
  });
  const observation = new ResizeObserver(adapter);
  observation.observe(canvas);
  window.addEventListener("resize", adapter);
  adapter();

  function vider() {
    traits = [];
    pointeur = null;
    ctx.clearRect(0, 0, canvas.width, canvas.height);
  }
  effacer.addEventListener("click", vider);
  return {
    vider,
    détacher() {
      observation.disconnect();
      window.removeEventListener("resize", adapter);
    },
    lire: () => traits.some(t => t.length > 1)
      ? vérifierSignature(canvas.toDataURL("image/png"), canvas.width, canvas.height) : null
  };
}

export function cadrage(w, h) {
  const largeur = Math.min(w, Math.round(h * 413 / 531));
  const hauteur = Math.min(h, Math.round(w * 531 / 413));
  return [Math.round((w - largeur) / 2), Math.round((h - hauteur) / 2), largeur, hauteur];
}

export async function préparerPhoto(fichier) {
  if (!["image/jpeg", "image/png"].includes(fichier.type)) throw new Error();
  const image = await createImageBitmap(fichier);
  const canvas = document.createElement("canvas");
  canvas.width = 413;
  canvas.height = 531;
  const ctx = canvas.getContext("2d");
  try {
    ctx.fillStyle = "white";
    ctx.fillRect(0, 0, 413, 531);
    ctx.imageSmoothingQuality = "high";
    ctx.drawImage(image, ...cadrage(image.width, image.height), 0, 0, 413, 531);
  } finally {
    image.close();
  }
  for (let qualité = 82; qualité >= 40; qualité -= 7) {
    const dataUrl = canvas.toDataURL("image/jpeg", qualité / 100);
    if (dataUrl.length * 0.75 <= 250 * 1024) return { dataUrl, mime: "image/jpeg" };
  }
  throw new Error();
}

// Ignorer toute lecture terminée après retrait, remplacement ou réinitialisation.
export function photo(champ, aperçu, retirer, info, actualiser) {
  let version = 0;
  let pièce = null;
  let occupé = false;
  function vider() {
    version++;
    occupé = false;
    champ.value = "";
    pièce = null;
    aperçu.removeAttribute("src");
    aperçu.hidden = retirer.hidden = true;
    info.textContent = "";
    actualiser();
  }
  retirer.addEventListener("click", vider);
  champ.addEventListener("change", async () => {
    const fichier = champ.files[0];
    if (!fichier) return vider();
    const id = ++version;
    occupé = true;
    pièce = null;
    aperçu.hidden = true;
    retirer.hidden = false;
    info.textContent = "Préparation de la photo…";
    actualiser();
    try {
      const résultat = await préparerPhoto(fichier);
      if (version !== id) return;
      pièce = résultat;
      aperçu.src = pièce.dataUrl;
      aperçu.hidden = false;
      info.textContent = "Photo recadrée au format 35 × 45 mm.";
    } catch {
      if (version !== id) return;
      vider();
      info.textContent = "Photo refusée. Choisissez un fichier JPEG ou PNG valide.";
    } finally {
      if (version === id) {
        occupé = false;
        actualiser();
      }
    }
  });
  return { vider, lire: () => pièce, enCours: () => occupé };
}
