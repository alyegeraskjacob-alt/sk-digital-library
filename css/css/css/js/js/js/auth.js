/* SK DIGITAL LIBRARY – Phase 3 : comptes, profil, favoris, historique
   Utilise Supabase Auth. Sans configuration (js/config.js), le site reste en mode lecture seule. */

var sb = null, user = null, profile = null, FAVS = {}, curBook = null, authMode = "login";
if (window.supabase && SUPABASE_URL && SUPABASE_ANON_KEY) {
  sb = window.supabase.createClient(SUPABASE_URL, SUPABASE_ANON_KEY);
}

/* Premium actif : offre premium et date de fin non dépassée (ou sans limite) */
function isPremium() {
  return !!(profile && profile.plan === "premium" && (!profile.premium_until || new Date(profile.premium_until) > new Date()));
}

function show(el, on) { el.hidden = !on; }

function setMsg(t) { $("aMsg").textContent = t || ""; }

function setUser(u) {
  user = u;
  $("authBtn").setAttribute("aria-label", u ? "Mon espace" : "Connexion");
  $("authBtn").classList.toggle("on", !!u);
  if (!u) {
    profile = null; FAVS = {}; HIST = []; SHELVES = [];
    buildChips(); draw();
    return;
  }
  Promise.all([
    sb.from("profiles").select("display_name,plan,premium_until").eq("id", u.id).maybeSingle(),
    sb.from("favorites").select("book_id").eq("user_id", u.id),
    sb.from("reading_history").select("book_id").eq("user_id", u.id).order("last_read_at", { ascending: false }),
    sb.from("shelves").select("id,name,shelf_books(book_id)").eq("user_id", u.id).order("created_at")
  ]).then(function (r) {
    profile = r[0].data;
    FAVS = {};
    (r[1].data || []).forEach(function (f) { FAVS[f.book_id] = true; });
    HIST = (r[2].data || []).map(function (h) { return h.book_id; });
    SHELVES = (r[3].data || []).map(function (s) { return { id: s.id, name: s.name, ids: (s.shelf_books || []).map(function (x) { return x.book_id; }) }; });
    buildChips(); draw();
  });
}

/* Puce « Favoris » ajoutée à la liste des catégories quand on est connecté */
function onChips() {
  if (!user) return;
  var b = document.createElement("button");
  b.className = "chip"; b.type = "button"; b.textContent = "★ Favoris";
  b.setAttribute("aria-pressed", state.cat === "Favoris");
  b.onclick = function () {
    state.cat = "Favoris";
    [].forEach.call($("chips").children, function (x) { x.setAttribute("aria-pressed", x === b); });
    draw();
  };
  $("chips").appendChild(b);
}

/* Fiche d’un ouvrage : bouton favori + enregistrement dans l’historique */
var _openBook = openBook;
openBook = function (i) {
  _openBook(i);
  curBook = BOOKS[i];
  var ok = !!(user && curBook.id);
  show($("dFav"), ok);
  if (!ok) return;
  $("dFav").textContent = FAVS[curBook.id] ? "★ Retirer des favoris" : "☆ Ajouter aux favoris";
  sb.from("reading_history").upsert(
    { user_id: user.id, book_id: curBook.id, last_read_at: new Date().toISOString() },
    { onConflict: "user_id,book_id" }
  );
};

/* Ajouter ou retirer un favori (fiche ou menu ⋯ d’un livre) */
function toggleFav(b) {
  if (!b || !b.id) return;
  if (!user) { $("authBtn").click(); return; }
  var id = b.id, was = !!FAVS[id];
  var q = was
    ? sb.from("favorites").delete().match({ user_id: user.id, book_id: id })
    : sb.from("favorites").insert({ user_id: user.id, book_id: id });
  q.then(function (r) {
    if (r.error) return;
    if (was) delete FAVS[id]; else FAVS[id] = true;
    if (curBook && curBook.id === id) $("dFav").textContent = FAVS[id] ? "★ Retirer des favoris" : "☆ Ajouter aux favoris";
    draw();
  });
}
$("dFav").onclick = function () { toggleFav(curBook); };

/* Fenêtre compte */
function openAuth() {
  setMsg("");
  show($("authForm"), !user);
  show($("acct"), !!user);
  if (!sb) {
    $("aTitle").textContent = "Connexion";
    setMsg("Les comptes seront disponibles dès que Supabase sera configuré dans js/config.js.");
    $("aGo").disabled = true;
  } else if (!user) {
    $("aGo").disabled = false;
    $("aTitle").textContent = authMode === "login" ? "Connexion" : "Créer un compte";
  } else {
    $("aTitle").textContent = "Mon espace";
    $("pName").value = (profile && profile.display_name) || "";
    $("pMail").textContent = user.email;
    $("pPlan").textContent = isPremium() ? "Premium" + (profile.premium_until ? " jusqu’au " + new Date(profile.premium_until).toLocaleDateString("fr-FR") : "") : "Gratuit";
    $("hist").innerHTML = "<li>Chargement…</li>";
    sb.from("reading_history").select("last_read_at,books(title)").eq("user_id", user.id)
      .order("last_read_at", { ascending: false }).limit(5).then(function (r) {
        var rows = r.data || [];
        $("hist").innerHTML = rows.length
          ? rows.map(function (x) { return "<li>" + esc(x.books ? x.books.title : "") + "</li>"; }).join("")
          : "<li>Aucun ouvrage consulté pour l’instant.</li>";
      });
  }
  $("authDlg").showModal();
}

function setMode(m) {
  authMode = m;
  show($("nameRow"), m === "signup");
  $("aPass").autocomplete = m === "signup" ? "new-password" : "current-password";
  $("aGo").textContent = m === "signup" ? "Créer mon compte" : "Se connecter";
  $("aSwitch").textContent = m === "signup" ? "J’ai déjà un compte" : "Créer un compte";
  $("aTitle").textContent = m === "signup" ? "Créer un compte" : "Connexion";
  setMsg("");
}

$("authBtn").onclick = openAuth;
$("aSwitch").onclick = function () { setMode(authMode === "login" ? "signup" : "login"); };
$("authDlg").addEventListener("click", function (e) { if (e.target === $("authDlg")) $("authDlg").close(); });
$("aClose").onclick = $("pClose").onclick = function () { $("authDlg").close(); };

$("authForm").addEventListener("submit", function (e) {
  e.preventDefault();
  if (!sb) return;
  var mail = $("aMail").value.trim(), pass = $("aPass").value;
  $("aGo").disabled = true; setMsg("Un instant…");
  var req = authMode === "signup"
    ? sb.auth.signUp({ email: mail, password: pass, options: { data: { display_name: $("aName").value.trim() } } })
    : sb.auth.signInWithPassword({ email: mail, password: pass });
  req.then(function (r) {
    $("aGo").disabled = false;
    if (r.error) {
      setMsg(authMode === "signup"
        ? "Inscription impossible. Vérifiez l’e-mail et utilisez 8 caractères minimum pour le mot de passe."
        : "E-mail ou mot de passe incorrect.");
      return;
    }
    if (authMode === "signup" && !r.data.session) {
      setMsg("Compte créé. Ouvrez l’e-mail de confirmation, puis connectez-vous.");
      setMode("login");
      setMsg("Compte créé. Ouvrez l’e-mail de confirmation, puis connectez-vous.");
      return;
    }
    $("authForm").reset();
    $("authDlg").close();
  });
});

$("pSave").onclick = function () {
  var n = $("pName").value.trim();
  sb.from("profiles").update({ display_name: n }).eq("id", user.id).then(function (r) {
    if (!r.error && profile) profile.display_name = n;
    $("pMail").textContent = r.error ? "Enregistrement impossible. Réessayez." : "Nom enregistré.";
  });
};

$("pOut").onclick = function () {
  sb.auth.signOut().then(function () { $("authDlg").close(); });
};

if (sb) {
  sb.auth.getSession().then(function (r) { if (r.data.session) setUser(r.data.session.user); });
  sb.auth.onAuthStateChange(function (ev, s) {
    // setTimeout évite un blocage de supabase-js quand on appelle l’API dans ce callback
    setTimeout(function () { setUser(s ? s.user : null); }, 0);
  });
}
