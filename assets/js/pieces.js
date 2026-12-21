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
    const ratio = window.devicePixelRatio || 1;
    canvas.width = Math.round(canvas.clientWidth * ratio);
    canvas.height = Math.round(canvas.clientHeight * ratio);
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
      ? { dataUrl: canvas.toDataURL("image/png"), mime: "image/png" } : null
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
