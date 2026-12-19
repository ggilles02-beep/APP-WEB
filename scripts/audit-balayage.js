// Balayage : visite toutes les pages /app accessibles depuis les menus, à 1366 et 1920. Signale : erreur HTTP/JS, débordement horizontal de la page, textes coupés.
const { chromium } = require("playwright");
const [email, mdp, base = "http://localhost:3000"] = process.argv.slice(2);
(async () => {
  const b = await chromium.launch();
  const ctx = await b.newContext({ viewport: { width: 1366, height: 768 } }); const p = await ctx.newPage();
  const erreurs = []; p.on("pageerror", (e) => erreurs.push(String(e).slice(0, 120)));
  await p.goto(base + "/connexion"); await p.fill("#email", email); await p.fill("#password", mdp);
  await p.click("button:has-text('Se connecter')"); await p.waitForTimeout(2500);
  const vus = new Set(["/app"]); const file = ["/app"]; const dangereux = /deconnexion|logout|supprimer|quitter|reset|fermer|caisse\/retour|imprimer|export|\.csv|\.xlsx|telecharg|sauvegardes\/(telecharger|restaurer)/i;
  while (file.length && vus.size < 220) {
    const u = file.shift();
    try { await p.goto(base + u, { waitUntil: "domcontentloaded", timeout: 20000 }); await p.waitForTimeout(600); } catch { continue; }
    const hs = await p.$$eval("a[href^='/app']", (as) => as.map((a) => a.getAttribute("href")));
    for (const h of hs) { const c = h.split("#")[0]; if (!vus.has(c) && !dangereux.test(c) && !/[0-9a-f]{8}-[0-9a-f]{4}/.test(c) && c.split("?").length < 3) { vus.add(c); file.push(c); } }
  }
  const rapport = [];
  for (const [w, h] of [[1366, 768], [1920, 1080]]) {
    await p.setViewportSize({ width: w, height: h });
    for (const u of vus) {
      erreurs.length = 0;
      let st = 0;
      try { const r = await p.goto(base + u, { waitUntil: "domcontentloaded", timeout: 20000 }); st = r ? r.status() : 0; await p.waitForTimeout(500); } catch { rapport.push([w, u, "TIMEOUT"]); continue; }
      const m = await p.evaluate(() => {
        const de = document.documentElement; const main = document.querySelector("main") || document.body;
        const coupes = [...main.querySelectorAll("label,th,button,h1,h2,h3,legend,span,a,td")].filter((e) => e.children.length === 0 && e.textContent.trim().length > 3 && e.scrollWidth > e.clientWidth + 2 && getComputedStyle(e).overflow !== "visible" && getComputedStyle(e).textOverflow === "ellipsis").length;
        // Éléments qui se recouvrent (GYL 18 déc.) : texte, champs ou boutons dont les rectangles visibles se superposent sans emboîtement.
        const vis = (e) => {
          let r = e.getBoundingClientRect(); let l = r.left, t = r.top, rr = r.right, bb = r.bottom;
          for (let a = e.parentElement; a && a !== document.body; a = a.parentElement) {
            const cs = getComputedStyle(a);
            if (cs.display === "none") return null;
            if (cs.overflow !== "visible" || cs.overflowX !== "visible" || cs.overflowY !== "visible") { const q = a.getBoundingClientRect(); l = Math.max(l, q.left); t = Math.max(t, q.top); rr = Math.min(rr, q.right); bb = Math.min(bb, q.bottom); }
          }
          return rr - l > 3 && bb - t > 3 ? { l, t, r: rr, b: bb } : null;
        };
        const cand = [...main.querySelectorAll("input:not([type=hidden]),select,textarea,button,label,th,td,a,h1,h2,h3,legend,p,small")].filter((e) => {
          const cs = getComputedStyle(e);
          if (cs.visibility === "hidden") return false;
          // menus déroulants, bulles et éléments flottants : volontairement superposés, ignorés
          for (let a = e; a && a !== main; a = a.parentElement) { const c2 = getComputedStyle(a); if (c2.position === "absolute" || c2.position === "fixed" || c2.position === "sticky" || c2.opacity === "0" || c2.pointerEvents === "none" || a.hidden || a.tagName === "DETAILS" && !a.open && a !== e) return false; }
          if (e.matches("label,td,th,a,p,small,h1,h2,h3,legend,button") && ![...e.childNodes].some((n) => n.nodeType === 3 && n.textContent.trim().length > 1) && !e.querySelector("input,select")) return false;
          return true;
        }).slice(0, 700);
        const rects = cand.map((e) => ({ e, v: vis(e) })).filter((x) => x.v);
        let chev = 0; let exemple = "";
        for (let i = 0; i < rects.length; i++) for (let j = i + 1; j < rects.length; j++) {
          const A = rects[i], B = rects[j];
          if (A.e.contains(B.e) || B.e.contains(A.e)) continue;
          const w = Math.min(A.v.r, B.v.r) - Math.max(A.v.l, B.v.l), h = Math.min(A.v.b, B.v.b) - Math.max(A.v.t, B.v.t);
          if (w > 4 && h > 4) { chev++; if (!exemple) exemple = (A.e.textContent || A.e.name || A.e.tagName).trim().slice(0, 25) + " × " + (B.e.textContent || B.e.name || B.e.tagName).trim().slice(0, 25); }
        }
        // Titre de section répétant l'en-tête de colonne du tableau qui le suit (ex. « Modules et rubriques » + « Module / rubrique »)
        const norm = (t) => t.toLowerCase().normalize("NFD").replace(/[\u0300-\u036f]/g, "").split(/[^a-z]+/).filter((w) => w.length > 2).map((w) => w.replace(/s$/, "")).sort().join(" ");
        let dblTitre = "";
        for (const t of main.querySelectorAll("table")) {
          const ths = [...t.querySelectorAll("th")].map((h) => norm(h.textContent || "")).filter(Boolean);
          if (!ths.length) continue;
          let prev = t.closest(".table-wrap, .vt-scroll, div") || t; let h = null;
          for (let e = t, n = 0; e && n < 4 && !h; e = e.parentElement, n++) { let q = e.previousElementSibling; if (q && /^(H[1-4]|LEGEND)$|se-sub|se-h|vt-head/.test(q.tagName + " " + q.className) || (q && q.querySelector && q.querySelector(":scope > b, :scope > h2, :scope > h3"))) h = q; }
          if (h) { const ht = norm((h.querySelector("b,h2,h3") || h).textContent || ""); if (ht && ths.includes(ht)) dblTitre = (h.textContent || "").trim().slice(0, 30); }
        }
        // Cartes de liste côte à côte (.vt-grid) : toutes de même largeur et de même hauteur par rangée
        let inegal = "";
        for (const g of main.querySelectorAll(".vt-grid")) {
          const cs = [...g.children].map((c) => c.getBoundingClientRect()).filter((r) => r.width > 0);
          if (cs.length > 1) { const w = cs.map((r) => Math.round(r.width)); if (Math.max(...w) - Math.min(...w) > 2) inegal = "largeurs " + w.join("/"); }
        }
        // Valeur courte = champ court (GYL 18 déc.) : nombre, date, heure, champ à maxlength court ou valeur de moins de 11 caractères dans un champ de plus de 260 px
        const longs = [...main.querySelectorAll("input:not([type=hidden]):not([type=checkbox]):not([type=radio]):not([type=file]):not([type=search]):not([type=color]):not([type=range])")].filter((e) => {
          if (e.closest("table,.entete,.pos,[role=dialog]") || e.readOnly) return false;
          const r = e.getBoundingClientRect(); if (r.width < 1 || getComputedStyle(e).visibility === "hidden") return false;
          const ml = Number(e.getAttribute("maxlength") || 999);
          const court = ["number", "date", "time", "datetime-local", "month"].includes(e.type) || ml <= 12 || (e.value && e.value.length <= 10 && !/search|recherche|q$/i.test(e.name));
          return court && r.width > (["number", "date", "time"].includes(e.type) ? 180 : 260);
        }).map((e) => (e.name || e.id || e.type) + " " + Math.round(e.getBoundingClientRect().width) + "px");
        // Dates initialisées au jour (GYL 18 déc.) : champ date de filtre ou de saisie laissé vide (liste à examiner, un vide peut être voulu : date facultative)
        const datesVides = [...main.querySelectorAll("input[type=date]")].filter((e) => !e.value && !e.closest("table") && e.getBoundingClientRect().width > 0).map((e) => e.name || e.id);
        const mr = main.getBoundingClientRect(); const mw = mr.width;
        const droite = Math.max(0, ...[...main.querySelectorAll("*")].map((e) => { const q = e.getBoundingClientRect(); return q.width > 0 ? q.right : 0; }));
        const vide = mw > 1000 ? Math.round(mr.right - 32 - droite) : 0;
        return { datesVides, longs, inegal, dblTitre, chev, exemple, vide, sx: de.scrollWidth - innerWidth, sy: de.scrollHeight - innerHeight, coupes, txt: document.body.innerText.slice(0, 200) };
      });
      const pbs = [];
      if (st >= 400) pbs.push("HTTP " + st);
      if (/Application error|Internal Server Error|This page couldn.t load/i.test(m.txt)) pbs.push("ERREUR AFFICHÉE");
      if (erreurs.length) pbs.push("JS: " + erreurs[0]);
      if (m.sx > 4) pbs.push("débordement horizontal +" + m.sx);
      if (m.coupes > 0) pbs.push(m.coupes + " texte(s) coupé(s)");
      if (m.dblTitre) pbs.push("titre répété dans l'en-tête du tableau : " + m.dblTitre);
      if (m.inegal) pbs.push("cartes de liste inégales : " + m.inegal);
      if (m.chev > 0) pbs.push(m.chev + " recouvrement(s) : " + m.exemple);
      if (m.datesVides.length && w === 1366) pbs.push("date(s) vide(s) : " + m.datesVides.join(", "));
      if (m.longs.length) pbs.push(m.longs.length + " champ(s) court(s) trop large(s) : " + m.longs.slice(0, 4).join(", "));
      if (m.vide > 250) pbs.push("vide à droite " + m.vide + " px");
      if (m.sy > 40 && u.includes("caisse")) pbs.push("défilement vertical +" + m.sy);
      if (pbs.length) rapport.push([w, u, pbs.join(" ; ")]);
    }
  }
  console.log(vus.size + " pages visitées ; " + rapport.length + " signalements");
  for (const r of rapport) console.log(r.join(" | "));
  await b.close(); process.exit(0);
})();
