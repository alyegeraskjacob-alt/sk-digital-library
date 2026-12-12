/* SK DIGITAL LIBRARY – catalogue, vues (Découvrir, Ma bibliothèque, Favoris), étagères,
   partage, menu, bulles et application installable. */

var BOOKS = [
  {t:"Introduction à l’algèbre linéaire",a:"A. Diallo (exemple)",c:"Cours universitaires",p:0,col:"#123a8f",d:"Cours complet avec exercices corrigés : matrices, espaces vectoriels et applications linéaires."},
  {t:"Les nuits de Bamako",a:"M. Traoré (exemple)",c:"Romans et littérature",p:0,col:"#7a2f5a",d:"Roman d’exemple : une famille, une ville et un secret qui traverse trois générations."},
  {t:"Anatomie : atlas de poche",a:"Dr K. Mensah (exemple)",c:"Médecine et santé",p:1,col:"#0b6b5c",d:"Planches annotées et résumés pour réviser l’anatomie en première et deuxième années."},
  {t:"Contes du fleuve",a:"Collectif (exemple)",c:"Livres audio",p:0,col:"#a2531a",d:"Recueil de contes à écouter, lus à voix haute, avec une durée d’environ deux heures."},
  {t:"Changement climatique en Afrique",a:"Pr S. Ndiaye (exemple)",c:"Documents scientifiques",p:1,col:"#1d4f7a",d:"Synthèse scientifique sur les effets du climat sur l’agriculture et l’eau."},
  {t:"Méthodologie du mémoire",a:"Dr F. Kouassi (exemple)",c:"Mémoires et travaux académiques",p:0,col:"#3b3f8f",d:"Guide pas à pas : choisir un sujet, construire un plan, citer ses sources, soutenir."},
  {t:"Chimie organique : les bases",a:"L. Camara (exemple)",c:"Livres PDF",p:0,col:"#0a1f52",d:"Les fonctions, les réactions et les mécanismes expliqués simplement, avec schémas."},
  {t:"Voix d’Afrique : anthologie",a:"Collectif (exemple)",c:"Romans et littérature",p:1,col:"#6b1f2e",d:"Anthologie d’exemple réunissant des textes d’auteurs africains contemporains."}
];

var CATINFO = [
  ["Livres PDF"], ["Cours universitaires"], ["Romans et littérature"], ["Médecine et santé"],
  ["Livres audio"], ["Documents scientifiques"], ["Mémoires et travaux académiques"]
];

var $ = function (id) { return document.getElementById(id); };
/* État partagé : auth.js le remplit à la connexion */
var sb = null, user = null, profile = null, FAVS = {}, HIST = [], SHELVES = [];
var state = { view: "discover", cat: "Toutes", acc: "", shelf: "all", mode: "grid" };
var RATE = {}; // notes moyennes par ouvrage (reviews.js)

function esc(s) {
  return String(s).replace(/[&<>"']/g, function (m) {
    return {"&":"&amp;","<":"&lt;",">":"&gt;",'"':"&quot;","'":"&#39;"}[m];
  });
}

function notify(t) {
  var b = $("banner");
  b.textContent = t; b.hidden = false;
  clearTimeout(notify.t); notify.t = setTimeout(function () { b.hidden = true; }, 5000);
}
$("banner").addEventListener("click", function () { this.hidden = true; });

/* ---------- Données ---------- */
function fetchBooks(extra) {
  var url = SUPABASE_URL + "/rest/v1/books?select=id,title,author,description,is_premium,cover_color,cover_url,file_path,audio_path,downloadable," +
    extra + "categories(name)&status=eq.published&order=created_at.desc";
  return fetch(url, { headers: { apikey: SUPABASE_ANON_KEY, Authorization: "Bearer " + SUPABASE_ANON_KEY } })
    .then(function (r) { if (!r.ok) throw new Error(r.status); return r.json(); });
}

/* Lit les ouvrages publiés dans Supabase ; sinon garde les exemples locaux. */
function loadBooks() {
  if (typeof SUPABASE_URL === "undefined" || !SUPABASE_URL || !SUPABASE_ANON_KEY) return Promise.resolve(BOOKS);
  return fetchBooks("external_url,").catch(function () { return fetchBooks(""); })
    .then(function (rows) {
      BOOKS = rows.map(function (x) {
        return {
          id: x.id, t: x.title, a: x.author, d: x.description || "",
          c: x.categories ? x.categories.name : "Autres",
          p: x.is_premium ? 1 : 0, col: x.cover_color || "#123a8f",
          u: x.cover_url, f: x.file_path, au: x.audio_path, dl: !!x.downloadable,
          x: x.external_url && /^https:\/\//.test(x.external_url) ? x.external_url : ""
        };
      });
      return BOOKS;
    })
    .catch(function () { return BOOKS; });
}

/* Style de couverture : image si cover_url existe, sinon couleur */
function coverCss(b) {
  var c = "background:" + b.col;
  if (b.u && /^https:\/\//.test(b.u)) {
    var u = encodeURI(b.u).replace(/['()]/g, function (m) { return "%" + m.charCodeAt(0).toString(16); });
    c = "background:linear-gradient(rgba(0,0,0,.1),rgba(0,0,0,.35)),url('" + u + "') center/cover," + b.col;
  }
  return c;
}

function bid(b) { return b.id || "ex" + BOOKS.indexOf(b); }
function bookUrl(b) { return location.origin + location.pathname + "?livre=" + encodeURIComponent(bid(b)); }

/* ---------- Vues et filtres ---------- */
function inLib(b) {
  return !!b.id && (FAVS[b.id] || HIST.indexOf(b.id) > -1 || SHELVES.some(function (s) { return s.ids.indexOf(b.id) > -1; }));
}

function curShelf() { return SHELVES.filter(function (s) { return String(s.id) === String(state.shelf); })[0]; }

function pool() {
  if (state.view === "favs") return BOOKS.filter(function (b) { return b.id && FAVS[b.id]; });
  if (state.view === "library") {
    var s = state.shelf, sh = curShelf();
    if (s === "fav") return BOOKS.filter(function (b) { return b.id && FAVS[b.id]; });
    if (s === "recent") return HIST.map(function (id) { return BOOKS.filter(function (b) { return b.id === id; })[0]; }).filter(Boolean);
    if (sh) return BOOKS.filter(function (b) { return b.id && sh.ids.indexOf(b.id) > -1; });
    return BOOKS.filter(inLib);
  }
  return BOOKS;
}

function sp(key, label, n, on) {
  return '<button class="sp" type="button" data-sp="' + key + '" aria-pressed="' + on + '">' + esc(label) + (n === null ? "" : "<i>" + n + "</i>") + "</button>";
}

function drawSubs(base) {
  var h = "";
  if (state.view === "discover") {
    var free = base.filter(function (b) { return !b.p; }).length;
    h = sp("acc:", "Tous les livres", base.length, state.acc === "") + sp("acc:0", "Gratuits", free, state.acc === "0") + sp("acc:1", "Premium", base.length - free, state.acc === "1");
  } else if (state.view === "library" && user) {
    var fav = BOOKS.filter(function (b) { return b.id && FAVS[b.id]; }).length;
    h = sp("shelf:all", "Tous mes livres", BOOKS.filter(inLib).length, state.shelf === "all") +
      sp("shelf:fav", "Favoris", fav, state.shelf === "fav") +
      sp("shelf:recent", "Récents", HIST.length, state.shelf === "recent") +
      SHELVES.map(function (s) { return sp("shelf:" + s.id, s.name, s.ids.length, String(state.shelf) === String(s.id)); }).join("") +
      '<button class="sp add" type="button" data-sp="new">+ Nouvelle étagère</button>';
  }
  $("subs").innerHTML = h;
}

function card(b) {
  var i = BOOKS.indexOf(b), r = RATE[b.id];
  return '<div class="bk" data-i="' + i + '">' +
    '<button class="cvbtn" type="button" data-open aria-label="Ouvrir ' + esc(b.t) + '"><span class="cv" style="' + esc(coverCss(b)) + '">' +
    (b.u ? "" : '<span class="cvt">' + esc(b.t) + "</span>") + "</span></button>" +
    (b.p ? '<span class="tag p">Premium</span>' : "") + '<span class="plank"></span>' +
    '<button class="ttl" type="button" data-open><b>' + esc(b.t) + "</b><small>Auteur : " + esc(b.a) + "</small>" +
    (r ? '<small class="stars">★ ' + r.avg.toFixed(1) + " (" + r.n + ")</small>" : "") + "</button>" +
    '<button class="dots" type="button" data-menu aria-label="Options" aria-haspopup="true">&#8943;</button></div>';
}

function draw() {
  var q = $("q").value.trim().toLowerCase(), v = state.view;
  var T = { discover: ["Catalogue", "Tous les livres"], library: ["Ma bibliothèque", "Ma collection"], favs: ["Favoris", "Mes favoris"] }[v];
  $("viewTitle").textContent = T[0]; $("allTitle").textContent = T[1];
  document.querySelectorAll("[data-view]").forEach(function (b) { b.setAttribute("aria-current", b.dataset.view === v ? "page" : "false"); });
  $("more").hidden = v !== "discover";
  $("activity").hidden = !(v === "library" && user);
  if (user) { $("aRead").textContent = HIST.length; $("aFav").textContent = Object.keys(FAVS).length; }
  $("grid").className = "lib" + (state.mode === "list" ? " list" : "");
  $("vGrid").setAttribute("aria-pressed", state.mode === "grid"); $("vList").setAttribute("aria-pressed", state.mode === "list");
  $("delShelf").hidden = !(v === "library" && curShelf());

  if (v !== "discover" && !user) {
    $("subs").innerHTML = ""; $("count").textContent = "";
    $("grid").innerHTML = '<div class="empty">Connectez-vous pour retrouver ' + (v === "favs" ? "vos favoris" : "votre bibliothèque") + '.<br><button class="btn" type="button" data-login>Se connecter</button></div>';
    return;
  }
  var base = pool();
  drawSubs(base);
  var list = base.filter(function (b) {
    return (state.cat === "Toutes" || b.c === state.cat) && (state.acc === "" || String(b.p) === state.acc || v !== "discover") &&
      (!q || (b.t + " " + b.a + " " + b.c + " " + b.d).toLowerCase().indexOf(q) > -1);
  });
  $("count").textContent = list.length + (list.length > 1 ? " ouvrages" : " ouvrage");
  $("grid").innerHTML = list.length ? list.map(card).join("") :
    '<p class="empty">' + (v === "discover" ? "Aucun résultat. Essayez un autre mot-clé ou une autre catégorie." : "Rien ici pour l’instant. Ajoutez des favoris depuis le catalogue.") + "</p>";
}

function buildChips() {
  var base = CATINFO.map(function (c) { return c[0]; });
  var extra = BOOKS.map(function (b) { return b.c; }).filter(function (c, i, a) { return a.indexOf(c) === i && base.indexOf(c) < 0; });
  $("chips").innerHTML = "";
  ["Toutes"].concat(base, extra).forEach(function (c) {
    var b = document.createElement("button");
    b.className = "chip"; b.type = "button"; b.textContent = c === "Toutes" ? "Tous" : c;
    b.setAttribute("aria-pressed", c === state.cat);
    b.onclick = function () {
      state.cat = c;
      [].forEach.call($("chips").children, function (x) { x.setAttribute("aria-pressed", x === b); });
      draw();
    };
    $("chips").appendChild(b);
  });
}

function setView(v) {
  state.view = v; state.shelf = "all";
  draw();
  $("catalogue").scrollIntoView();
}

document.querySelectorAll("[data-view]").forEach(function (b) { b.onclick = function () { setView(b.dataset.view); }; });
$("setBtn").onclick = function () { $("authBtn").click(); };
$("storeBtn").onclick = function () { $("goPremium").click(); };
$("vGrid").onclick = function () { state.mode = "grid"; draw(); };
$("vList").onclick = function () { state.mode = "list"; draw(); };
$("q").addEventListener("input", draw);
$("searchForm").addEventListener("submit", function (e) { e.preventDefault(); $("catalogue").scrollIntoView(); });

$("subs").addEventListener("click", function (e) {
  var b = e.target.closest("[data-sp]");
  if (!b) return;
  var k = b.dataset.sp;
  if (k === "new") return newShelf();
  if (k.indexOf("acc:") === 0) state.acc = k.slice(4); else state.shelf = k.slice(6);
  draw();
});

/* ---------- Fiche d’un ouvrage ---------- */
function shareHtml(b) {
  var u = encodeURIComponent(bookUrl(b)), t = encodeURIComponent(b.t + " – SK DIGITAL LIBRARY");
  var L = [["WhatsApp", "https://wa.me/?text=" + t + "%20" + u], ["Facebook", "https://www.facebook.com/sharer/sharer.php?u=" + u],
    ["X", "https://twitter.com/intent/tweet?text=" + t + "&url=" + u], ["Telegram", "https://t.me/share/url?url=" + u + "&text=" + t]];
  return L.map(function (x) { return '<a href="' + x[1] + '" target="_blank" rel="noopener noreferrer">' + x[0] + "</a>"; }).join("") +
    '<button type="button" data-copy>Copier le lien</button>';
}

function openBook(i) {
  var b = BOOKS[i];
  $("dCover").style.cssText = coverCss(b);
  $("dTag").textContent = b.p ? "Premium" : "Gratuit";
  $("dTag").className = "tag" + (b.p ? " p" : "");
  $("dTitle").textContent = b.t;
  $("dMeta").textContent = b.a + " · " + b.c;
  $("dDesc").textContent = b.d;
  $("dExt").hidden = !b.x; if (b.x) $("dExt").href = b.x;
  $("dShare").innerHTML = shareHtml(b);
  $("dShare").dataset.i = i;
  try { history.replaceState(null, "", "?livre=" + encodeURIComponent(bid(b))); } catch (e) {}
  $("dlg").showModal();
}

function shareBook(b) {
  if (navigator.share) { navigator.share({ title: b.t, text: b.t + " – SK DIGITAL LIBRARY", url: bookUrl(b) }).catch(function () {}); return; }
  copyLink(b);
}
function copyLink(b) {
  var u = bookUrl(b);
  if (navigator.clipboard) navigator.clipboard.writeText(u).then(function () { notify("Lien copié."); }, function () { prompt("Copiez ce lien :", u); });
  else prompt("Copiez ce lien :", u);
}

$("dShare").addEventListener("click", function (e) {
  if (e.target.closest("[data-copy]")) copyLink(BOOKS[+$("dShare").dataset.i]);
});
$("dClose").onclick = function () { $("dlg").close(); };
$("dlg").addEventListener("click", function (e) { if (e.target === $("dlg")) $("dlg").close(); });
$("dlg").addEventListener("close", function () { try { history.replaceState(null, "", location.pathname); } catch (e) {} });

/* ---------- Grille : ouverture et menu ⋯ ---------- */
$("grid").addEventListener("click", function (e) {
  if (e.target.closest("[data-login]")) { $("authBtn").click(); return; }
  var bk = e.target.closest(".bk");
  if (!bk) return;
  var i = +bk.dataset.i, m = e.target.closest("[data-menu]");
  if (m) return bookMenu(m, i);
  if (e.target.closest("[data-open]")) openBook(i);
});

var popAnchor = null;
function hidePop() { $("pop").hidden = true; popAnchor = null; }
function pop(anchor, html) {
  var p = $("pop");
  if (!p.hidden && popAnchor === anchor) return hidePop();
  p.innerHTML = html; p.hidden = false; popAnchor = anchor;
  var r = anchor.getBoundingClientRect(), w = p.offsetWidth, h = p.offsetHeight;
  p.style.left = Math.max(8, Math.min(r.right - w, innerWidth - w - 8)) + "px";
  p.style.top = (r.bottom + 6 + h > innerHeight - 8 ? Math.max(8, r.top - h - 6) : r.bottom + 6) + "px";
}

function bookMenu(btn, i) {
  var b = BOOKS[i], f = b.id && FAVS[b.id], a = ' data-i="' + i + '"';
  pop(btn, '<button data-a="open"' + a + ">Voir la fiche</button>" +
    (b.id ? '<button data-a="fav"' + a + ">" + (f ? "Retirer des favoris" : "Ajouter aux favoris") + '</button><button data-a="shelf"' + a + ">Ajouter à une étagère…</button>" : "") +
    '<button data-a="share"' + a + ">Partager</button>");
}

$("pop").addEventListener("click", function (e) {
  var a = e.target.closest("[data-a]");
  if (!a) return;
  var i = +a.dataset.i, b = BOOKS[i], act = a.dataset.a, anchor = popAnchor;
  if (act === "shelf") {
    if (!user) { hidePop(); $("authBtn").click(); return; }
    var h = SHELVES.map(function (s) { return '<button data-a="sh" data-s="' + s.id + '" data-i="' + i + '">' + (s.ids.indexOf(b.id) > -1 ? "✓ " : "") + esc(s.name) + "</button>"; }).join("");
    $("pop").innerHTML = h + '<button data-a="newsh" data-i="' + i + '">+ Nouvelle étagère</button>';
    return;
  }
  hidePop();
  if (act === "open") openBook(i);
  else if (act === "fav") toggleFav(b);
  else if (act === "share") shareBook(b);
  else if (act === "sh") toggleShelf(a.dataset.s, b);
  else if (act === "newsh") newShelf(b);
});

document.addEventListener("click", function (e) { if (!e.target.closest("#pop,[data-menu],#bellBtn")) hidePop(); });
addEventListener("scroll", hidePop, { passive: true });
addEventListener("resize", hidePop);
document.addEventListener("keydown", function (e) { if (e.key === "Escape") { hidePop(); closeDrawer(); } });

$("bellBtn").onclick = function (e) {
  pop(e.currentTarget, '<p class="pophd">Nouveautés</p>' + BOOKS.slice(0, 6).map(function (b) {
    return '<button data-a="open" data-i="' + BOOKS.indexOf(b) + '">' + esc(b.t) + "<small>" + esc(b.a) + "</small></button>";
  }).join(""));
};

/* ---------- Étagères ---------- */
function newShelf(book) {
  if (!user || !sb) { $("authBtn").click(); return; }
  var n = prompt("Nom de la nouvelle étagère :");
  if (!n || !n.trim()) return;
  sb.from("shelves").insert({ user_id: user.id, name: n.trim().slice(0, 40) }).select("id,name").single().then(function (r) {
    if (r.error || !r.data) { notify("Création impossible. Avez-vous lancé phase8_collection.sql ?"); return; }
    SHELVES.push({ id: r.data.id, name: r.data.name, ids: [] });
    if (book && book.id) { toggleShelf(r.data.id, book); return; }
    state.view = "library"; state.shelf = String(r.data.id); draw();
  });
}

function toggleShelf(sid, b) {
  var sh = SHELVES.filter(function (x) { return String(x.id) === String(sid); })[0];
  if (!sh || !b.id) return;
  var has = sh.ids.indexOf(b.id) > -1;
  var q = has ? sb.from("shelf_books").delete().match({ shelf_id: sh.id, book_id: b.id }) : sb.from("shelf_books").insert({ shelf_id: sh.id, book_id: b.id });
  q.then(function (r) {
    if (r.error) { notify("Action impossible."); return; }
    if (has) sh.ids.splice(sh.ids.indexOf(b.id), 1); else sh.ids.push(b.id);
    notify(has ? "Retiré de l’étagère." : "Ajouté à « " + sh.name + " ».");
    draw();
  });
}

$("delShelf").onclick = function () {
  var sh = curShelf();
  if (!sh || !confirm("Supprimer l’étagère « " + sh.name + " » ? Les livres ne sont pas supprimés.")) return;
  sb.from("shelves").delete().eq("id", sh.id).then(function (r) {
    if (r.error) { notify("Suppression impossible."); return; }
    SHELVES.splice(SHELVES.indexOf(sh), 1); state.shelf = "all"; draw();
  });
};

/* ---------- Menu mobile ---------- */
function closeDrawer() { $("drawer").hidden = true; $("scrim").hidden = true; $("menuBtn").setAttribute("aria-expanded", "false"); }
$("menuBtn").onclick = function () { $("drawer").hidden = false; $("scrim").hidden = false; $("menuBtn").setAttribute("aria-expanded", "true"); };
$("scrim").onclick = closeDrawer;
$("drawer").addEventListener("click", function (e) {
  var a = e.target.closest("a, [data-go]");
  if (!a) return;
  closeDrawer();
  var h = a.getAttribute("href") || "";
  if (h.charAt(0) === "#" && $("more").hidden) { state.view = "discover"; draw(); }
  if (a.dataset.go === "premium") $("goPremium").click();
});

/* ---------- Réseaux sociaux (js/config.js) ---------- */
function buildSocial() {
  var S = typeof SOCIAL !== "undefined" ? SOCIAL : {};
  var N = { facebook: "Facebook", instagram: "Instagram", x: "X", youtube: "YouTube", tiktok: "TikTok", linkedin: "LinkedIn", telegram: "Telegram", whatsapp: "WhatsApp" };
  var h = Object.keys(N).filter(function (k) { return /^https:\/\//.test(S[k] || ""); })
    .map(function (k) { return '<a href="' + esc(S[k]) + '" target="_blank" rel="noopener noreferrer">' + N[k] + "</a>"; });
  if (/^[^\s@]+@[^\s@]+$/.test(S.email || "")) h.push('<a href="mailto:' + esc(S.email) + '">E-mail</a>');
  document.querySelectorAll(".social").forEach(function (el) { el.innerHTML = h.join(""); el.hidden = !h.length; });
}

/* ---------- Application installable (Android) ---------- */
var installEvt = null;
addEventListener("beforeinstallprompt", function (e) { e.preventDefault(); installEvt = e; $("installBtn").hidden = false; });
$("installBtn").onclick = function () { if (installEvt) { installEvt.prompt(); installEvt = null; $("installBtn").hidden = true; } };
if ("serviceWorker" in navigator && /^https?:$/.test(location.protocol)) navigator.serviceWorker.register("sw.js").catch(function () {});

$("authorCta").onclick = function () { location.href = "auteur.html"; };

/* ---------- Démarrage ---------- */
var params = new URLSearchParams(location.search);
if (params.get("q")) $("q").value = params.get("q");
buildSocial();
loadBooks().then(function () {
  buildChips(); draw();
  var want = params.get("livre");
  if (want) {
    for (var i = 0; i < BOOKS.length; i++) if (bid(BOOKS[i]) === want) { openBook(i); break; }
  }
});
