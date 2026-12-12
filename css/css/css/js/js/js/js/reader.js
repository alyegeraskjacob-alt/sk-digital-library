/* SK DIGITAL LIBRARY – Phase 4 : lecture numérique
   Lecteur PDF (PDF.js), lecteur audio, marque-pages, reprise de lecture, téléchargement autorisé.
   Les fichiers sont dans le bucket privé "library" et ouverts par des liens signés temporaires. */

var pdf = null, rPage = 1, rTotal = 0, rZoom = 1, rId = 0, rTask = null, rBm = {}, rPath = "", rSave = null;

if (window.pdfjsLib) {
  pdfjsLib.GlobalWorkerOptions.workerSrc = "https://cdnjs.cloudflare.com/ajax/libs/pdf.js/3.11.174/pdf.worker.min.js";
}

function access(b) {
  if (!sb) return "config";
  if (!user) return "login";
  if (b.p && !isPremium()) return "premium";
  return "ok";
}

function accessMsg(a) {
  return a === "login" ? "Connectez-vous pour lire ou écouter cet ouvrage."
    : a === "premium" ? "Cet ouvrage est réservé aux abonnés Premium." : "";
}

function setR(t) { $("rMsg").textContent = t || ""; }

function signed(path, opts) {
  return sb.storage.from("library").createSignedUrl(path, 3600, opts).then(function (r) {
    if (r.error) throw r.error;
    return r.data.signedUrl;
  });
}

/* Fiche d’un ouvrage : boutons Lire / Écouter selon les fichiers disponibles */
var _openBook2 = openBook;
openBook = function (i) {
  _openBook2(i);
  var b = BOOKS[i];
  show($("dRead"), !!b.f);
  show($("dListen"), !!b.au);
  $("dNote").textContent = (b.f || b.au) ? accessMsg(access(b)) : "Le fichier de cet ouvrage sera bientôt en ligne.";
};

function start(kind) {
  var b = curBook;
  if (!b) return;
  var a = access(b);
  if (a !== "ok") { $("dNote").textContent = accessMsg(a); return; }
  rPath = kind === "pdf" ? b.f : b.au;
  $("rTitle").textContent = b.t;
  setR("Chargement…");
  show($("pdfBox"), kind === "pdf");
  show($("audBox"), kind === "aud");
  show($("rDl"), !!b.dl);
  $("rdDlg").showModal();
  signed(rPath).then(function (url) {
    if (kind === "aud") { $("aud").src = url; setR(""); return; }
    openPdf(b, url);
  }).catch(function () { setR("Impossible d’ouvrir ce fichier. Réessayez plus tard."); });
}

function openPdf(b, url) {
  if (!window.pdfjsLib) { setR("Le lecteur PDF n’a pas pu se charger."); return; }
  pdfjsLib.getDocument(url).promise.then(function (doc) {
    pdf = doc; rTotal = doc.numPages; rZoom = 1; rBm = {};
    return Promise.all([
      sb.from("reading_history").select("last_page").eq("user_id", user.id).eq("book_id", b.id).maybeSingle(),
      sb.from("bookmarks").select("page").eq("user_id", user.id).eq("book_id", b.id).order("page")
    ]);
  }).then(function (r) {
    (r[1].data || []).forEach(function (x) { rBm[x.page] = true; });
    var p = (r[0].data && r[0].data.last_page) || 1;
    setR("");
    go(Math.min(Math.max(p, 1), rTotal));
  }).catch(function () { setR("Impossible d’ouvrir ce PDF."); });
}

function go(n) {
  if (!pdf || n < 1 || n > rTotal) return;
  rPage = n;
  render(); ui();
  clearTimeout(rSave);
  rSave = setTimeout(function () {
    sb.from("reading_history").upsert({
      user_id: user.id, book_id: curBook.id, last_page: rPage,
      progress: Math.round(rPage / rTotal * 100), last_read_at: new Date().toISOString()
    }, { onConflict: "user_id,book_id" });
  }, 800);
}

function render() {
  var my = ++rId;
  pdf.getPage(rPage).then(function (pg) {
    if (my !== rId) return;
    var c = $("rCanvas"), v1 = pg.getViewport({ scale: 1 });
    var s = Math.max($("rPage").clientWidth - 16, 200) / v1.width * rZoom, d = window.devicePixelRatio || 1;
    if (rTask) { try { rTask.cancel(); } catch (e) {} }
    c.width = Math.floor(v1.width * s * d); c.height = Math.floor(v1.height * s * d);
    c.style.width = Math.floor(v1.width * s) + "px"; c.style.height = Math.floor(v1.height * s) + "px";
    rTask = pg.render({ canvasContext: c.getContext("2d"), viewport: pg.getViewport({ scale: s * d }) });
    rTask.promise.catch(function () {});
  });
}

function ui() {
  $("rPos").textContent = rPage + " / " + rTotal;
  $("rPrev").disabled = rPage <= 1;
  $("rNext").disabled = rPage >= rTotal;
  $("rBm").textContent = rBm[rPage] ? "Retirer le marque-page" : "Marquer cette page";
  var pages = Object.keys(rBm).map(Number).sort(function (a, b) { return a - b; });
  $("rBmSel").innerHTML = '<option value="">Marque-pages (' + pages.length + ")</option>" +
    pages.map(function (p) { return '<option value="' + p + '">Page ' + p + "</option>"; }).join("");
}

$("dRead").onclick = function () { start("pdf"); };
$("dListen").onclick = function () { start("aud"); };
$("rPrev").onclick = function () { go(rPage - 1); };
$("rNext").onclick = function () { go(rPage + 1); };
$("rZm").onclick = function () { rZoom = Math.max(0.5, rZoom - 0.25); render(); };
$("rZp").onclick = function () { rZoom = Math.min(3, rZoom + 0.25); render(); };
$("rBmSel").onchange = function () { if (this.value) go(Number(this.value)); this.value = ""; };
$("rClose").onclick = function () { $("rdDlg").close(); };

$("rBm").onclick = function () {
  var p = rPage, was = !!rBm[p];
  var q = was
    ? sb.from("bookmarks").delete().match({ user_id: user.id, book_id: curBook.id, page: p })
    : sb.from("bookmarks").insert({ user_id: user.id, book_id: curBook.id, page: p });
  q.then(function (r) {
    if (r.error) { setR("Marque-page non enregistré. Réessayez."); return; }
    if (was) delete rBm[p]; else rBm[p] = true;
    ui();
  });
};

$("rDl").onclick = function () {
  var b = curBook, ext = (rPath.split(".").pop() || "pdf").toLowerCase();
  var name = b.t.replace(/[^\w\u00C0-\u024F]+/g, "-").replace(/^-|-$/g, "") + "." + ext;
  signed(rPath, { download: name }).then(function (url) {
    var a = document.createElement("a");
    a.href = url; a.download = name;
    document.body.appendChild(a); a.click(); a.remove();
  }).catch(function () { setR("Téléchargement impossible. Réessayez plus tard."); });
};

$("rdDlg").addEventListener("keydown", function (e) {
  if (!pdf || e.target.tagName === "SELECT" || e.target.tagName === "AUDIO") return;
  if (e.key === "ArrowRight") go(rPage + 1);
  if (e.key === "ArrowLeft") go(rPage - 1);
});

$("rdDlg").addEventListener("close", function () {
  rId++;
  if (rTask) { try { rTask.cancel(); } catch (e) {} rTask = null; }
  if (pdf) { pdf.destroy(); pdf = null; }
  $("aud").pause(); $("aud").removeAttribute("src"); $("aud").load();
});
