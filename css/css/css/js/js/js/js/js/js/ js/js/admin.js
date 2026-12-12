/* SK DIGITAL LIBRARY – Phase 5 : administration
   Tableau de bord, ouvrages (ajout, modification, validation, retrait), catégories, utilisateurs.
   Les droits sont contrôlés par Supabase (rôle "admin" + règles RLS), pas seulement par cette page. */

const $ = id => document.getElementById(id);
const esc = s => String(s ?? "").replace(/[&<>"']/g, m => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" }[m]));
const STATUS = { pending: "En attente", published: "Publié", rejected: "Rejeté" };
const ROLES = { reader: "Lecteur", author: "Auteur", admin: "Administrateur" };
const PLANS = { free: "Gratuit", premium: "Premium" };

let sb = null, me = null, CATS = [], BOOKS = [], USERS = [], editId = null;

function toast(t, bad) {
  const n = $("toast");
  n.textContent = t; n.className = "toast" + (bad ? " bad" : "");
  clearTimeout(toast.t); toast.t = setTimeout(() => { n.textContent = ""; }, 6000);
}

if (window.supabase && typeof SUPABASE_URL !== "undefined" && SUPABASE_URL && SUPABASE_ANON_KEY) {
  sb = supabase.createClient(SUPABASE_URL, SUPABASE_ANON_KEY);
} else {
  $("gMsg").textContent = "Renseignez js/config.js pour utiliser l’administration.";
}

/* ---------- Connexion ---------- */
async function enter(u) {
  const { data: p } = await sb.from("profiles").select("role,display_name").eq("id", u.id).maybeSingle();
  $("out").hidden = false;
  if (!p || p.role !== "admin") {
    $("gMsg").textContent = "Ce compte n’a pas les droits d’administration.";
    return;
  }
  me = u;
  $("me").textContent = p.display_name || u.email;
  $("gate").hidden = true; $("app").hidden = false;
  await loadCats();
  showTab("stats");
}

$("loginForm").addEventListener("submit", async e => {
  e.preventDefault();
  if (!sb) return;
  $("gMsg").textContent = "Un instant…";
  const { data, error } = await sb.auth.signInWithPassword({ email: $("lMail").value.trim(), password: $("lPass").value });
  if (error) { $("gMsg").textContent = "E-mail ou mot de passe incorrect."; return; }
  $("gMsg").textContent = "";
  enter(data.user);
});

$("out").onclick = async () => { await sb.auth.signOut(); location.reload(); };

if (sb) sb.auth.getSession().then(r => { if (r.data.session) enter(r.data.session.user); });

/* ---------- Onglets ---------- */
function showTab(t) {
  document.querySelectorAll(".tabs button").forEach(b => b.setAttribute("aria-selected", b.dataset.tab === t));
  ["stats", "books", "cats", "users", "revs"].forEach(x => { $("t-" + x).hidden = x !== t; });
  if (t === "stats") loadStats();
  if (t === "books") loadBooks();
  if (t === "cats") renderCats();
  if (t === "users") loadUsers();
  if (t === "revs") loadRevs();
}
document.querySelector(".tabs").addEventListener("click", e => {
  const b = e.target.closest("button[data-tab]");
  if (b) showTab(b.dataset.tab);
});

/* ---------- Tableau de bord ---------- */
async function loadStats() {
  const { data, error } = await sb.rpc("admin_stats");
  if (error) { $("t-stats").innerHTML = '<p class="empty">Statistiques indisponibles. Avez-vous lancé phase5_admin.sql ?</p>'; return; }
  const cards = [["Ouvrages publiés", data.published], ["En attente", data.pending], ["Rejetés", data.rejected],
    ["Utilisateurs", data.users], ["Comptes Premium", data.premium], ["Favoris", data.favorites], ["Consultations", data.reads]];
  $("t-stats").innerHTML =
    '<div class="stats">' + cards.map(c => `<div class="stat"><b>${c[1]}</b><span>${c[0]}</span></div>`).join("") + "</div>" +
    (data.pending ? '<p><button class="btn" id="goPending" type="button">Valider les ' + data.pending + " ouvrage(s) en attente</button></p>" : "") +
    "<h3>Les plus consultés</h3>" +
    (data.top.length ? "<ol>" + data.top.map(t => `<li>${esc(t.title)} (${t.reads})</li>`).join("") + "</ol>" : '<p class="empty">Pas encore de consultations.</p>');
  const g = $("goPending");
  if (g) g.onclick = () => { $("bFilter").value = "pending"; showTab("books"); };
}

/* ---------- Ouvrages ---------- */
async function loadBooks() {
  const { data, error } = await sb.from("books").select("*, categories(name)").order("created_at", { ascending: false });
  if (error) { toast("Chargement impossible : " + error.message, true); return; }
  BOOKS = data; drawBooks();
}

function drawBooks() {
  const f = $("bFilter").value, rows = BOOKS.filter(b => !f || b.status === f);
  $("bList").innerHTML = rows.length ? rows.map(b => `
    <div class="arow">
     <div class="info"><b>${esc(b.title)}</b><small>${esc(b.author)} · ${esc(b.categories ? b.categories.name : "Sans catégorie")}</small>
      <div class="tags"><span class="tag st-${b.status}">${STATUS[b.status]}</span>${b.is_premium ? '<span class="tag p">Premium</span>' : ""}${b.submitted_by ? '<span class="tag">Soumis par un auteur</span>' : ""}${b.file_path ? '<span class="tag">PDF</span>' : ""}${b.audio_path ? '<span class="tag">Audio</span>' : ""}</div></div>
     <div class="acts">
      ${b.status !== "published" ? `<button class="btn" data-act="publish" data-id="${b.id}">Publier</button>` : ""}
      ${b.status === "pending" ? `<button class="btn alt" data-act="reject" data-id="${b.id}">Rejeter</button>` : ""}
      ${b.status === "published" ? `<button class="btn alt" data-act="reject" data-id="${b.id}">Retirer</button>` : ""}
      <button class="btn alt" data-act="edit" data-id="${b.id}">Modifier</button>
      <button class="btn alt danger" data-act="del" data-id="${b.id}">Supprimer</button>
     </div></div>`).join("") : '<p class="empty">Aucun ouvrage dans cette liste.</p>';
}

$("bFilter").onchange = drawBooks;
$("bAdd").onclick = () => openBook(null);

$("bList").addEventListener("click", async e => {
  const b = e.target.closest("[data-act]");
  if (!b) return;
  const id = b.dataset.id, act = b.dataset.act;
  if (act === "edit") return openBook(id);
  if (act === "del") return delBook(id);
  const status = act === "publish" ? "published" : "rejected";
  const { error } = await sb.from("books").update({ status }).eq("id", id);
  if (error) return toast("Action impossible : " + error.message, true);
  toast(status === "published" ? "Ouvrage publié." : "Ouvrage retiré de la bibliothèque.");
  loadBooks();
});

function openBook(id) {
  editId = id;
  const b = BOOKS.find(x => x.id === id) || {};
  $("bkTitle").textContent = id ? "Modifier l’ouvrage" : "Ajouter un ouvrage";
  $("fTitle").value = b.title || ""; $("fAuthor").value = b.author || ""; $("fDesc").value = b.description || "";
  $("fCat").innerHTML = '<option value="">Sans catégorie</option>' + CATS.map(c => `<option value="${c.id}">${esc(c.name)}</option>`).join("");
  $("fCat").value = b.category_id || "";
  $("fStatus").value = b.status || "pending";
  $("fPrem").checked = !!b.is_premium; $("fDl").checked = !!b.downloadable;
  $("fCol").value = b.cover_color || "#123a8f"; $("fUrl").value = b.external_url || "";
  ["fCover", "fPdf", "fAud"].forEach(k => { $(k).value = ""; });
  $("fInfo").textContent = id ? "Fichiers actuels : " + [b.cover_url && "couverture", b.file_path && "PDF", b.audio_path && "audio"].filter(Boolean).join(", ") +
    ". Choisir un nouveau fichier remplace l’ancien." : "Taille maximale par fichier : 50 Mo (offre gratuite Supabase).";
  $("bkDlg").showModal();
}

async function upload(bucket, folder, file) {
  const clean = file.name.normalize("NFD").replace(/[\u0300-\u036f]/g, "").replace(/[^\w.\-]+/g, "-");
  const path = folder + "/" + Date.now() + "-" + clean;
  const { error } = await sb.storage.from(bucket).upload(path, file, { contentType: file.type || undefined });
  if (error) throw error;
  return path;
}

$("bkForm").addEventListener("submit", async e => {
  e.preventDefault();
  const btn = $("fSave"); btn.disabled = true; toast("Enregistrement en cours…");
  try {
    const rec = {
      title: $("fTitle").value.trim(), author: $("fAuthor").value.trim(), description: $("fDesc").value.trim(),
      category_id: Number($("fCat").value) || null, status: $("fStatus").value,
      is_premium: $("fPrem").checked, downloadable: $("fDl").checked, cover_color: $("fCol").value,
      external_url: $("fUrl").value.trim() || null
    };
    if ($("fCover").files[0]) {
      const p = await upload("covers", "img", $("fCover").files[0]);
      rec.cover_url = sb.storage.from("covers").getPublicUrl(p).data.publicUrl;
    }
    if ($("fPdf").files[0]) rec.file_path = await upload("library", "pdf", $("fPdf").files[0]);
    if ($("fAud").files[0]) rec.audio_path = await upload("library", "audio", $("fAud").files[0]);
    const { error } = editId ? await sb.from("books").update(rec).eq("id", editId) : await sb.from("books").insert(rec);
    if (error) throw error;
    $("bkDlg").close(); toast("Ouvrage enregistré."); loadBooks();
  } catch (err) {
    $("fInfo").textContent = "Enregistrement impossible : " + (err.message || err);
    toast("Enregistrement impossible.", true);
  }
  btn.disabled = false;
});
$("fCancel").onclick = () => $("bkDlg").close();

async function delBook(id) {
  const b = BOOKS.find(x => x.id === id);
  if (!b || !confirm("Supprimer définitivement « " + b.title + " » ?")) return;
  const files = [b.file_path, b.audio_path].filter(Boolean);
  if (files.length) await sb.storage.from("library").remove(files);
  const { error } = await sb.from("books").delete().eq("id", id);
  if (error) return toast("Suppression impossible : " + error.message, true);
  toast("Ouvrage supprimé."); loadBooks();
}

/* ---------- Catégories ---------- */
async function loadCats() {
  const { data } = await sb.from("categories").select("*").order("name");
  CATS = data || [];
}

function renderCats() {
  $("cList").innerHTML = CATS.map(c => `
    <div class="arow"><div class="info"><b>${esc(c.name)}</b></div>
     <div class="acts"><button class="btn alt" data-act="ren" data-id="${c.id}">Renommer</button>
     <button class="btn alt danger" data-act="del" data-id="${c.id}">Supprimer</button></div></div>`).join("") || '<p class="empty">Aucune catégorie.</p>';
}

$("catForm").addEventListener("submit", async e => {
  e.preventDefault();
  const { error } = await sb.from("categories").insert({ name: $("cName").value.trim() });
  if (error) return toast("Ajout impossible : " + error.message, true);
  $("cName").value = ""; await loadCats(); renderCats(); toast("Catégorie ajoutée.");
});

$("cList").addEventListener("click", async e => {
  const b = e.target.closest("[data-act]");
  if (!b) return;
  const c = CATS.find(x => x.id === Number(b.dataset.id));
  if (b.dataset.act === "ren") {
    const n = prompt("Nouveau nom de la catégorie :", c.name);
    if (!n || !n.trim()) return;
    const { error } = await sb.from("categories").update({ name: n.trim() }).eq("id", c.id);
    if (error) return toast("Modification impossible : " + error.message, true);
  } else {
    if (!confirm("Supprimer la catégorie « " + c.name + " » ?")) return;
    const { error } = await sb.from("categories").delete().eq("id", c.id);
    if (error) return toast("Suppression impossible : une catégorie utilisée par des ouvrages ne peut pas être supprimée.", true);
  }
  await loadCats(); renderCats(); toast("Catégories mises à jour.");
});

/* ---------- Utilisateurs ---------- */
async function loadUsers() {
  const { data, error } = await sb.rpc("admin_list_users");
  if (error) { $("uList").innerHTML = '<p class="empty">Liste indisponible. Avez-vous lancé phase5_admin.sql ?</p>'; return; }
  USERS = data; drawUsers();
}

const opts = (obj, cur) => Object.keys(obj).map(k => `<option value="${k}"${k === cur ? " selected" : ""}>${obj[k]}</option>`).join("");

function drawUsers() {
  const s = $("uSearch").value.trim().toLowerCase();
  const rows = USERS.filter(u => !s || (u.email + " " + (u.display_name || "")).toLowerCase().includes(s));
  $("uList").innerHTML = rows.length ? rows.map(u => `
    <div class="arow" data-uid="${u.id}">
     <div class="info"><b>${esc(u.display_name || "Sans nom")}</b><small>${esc(u.email)} · inscrit le ${new Date(u.created_at).toLocaleDateString("fr-FR")}</small></div>
     <div class="acts">
      <select class="uRole" aria-label="Rôle"${u.id === me.id ? " disabled" : ""}>${opts(ROLES, u.role)}</select>
      <select class="uPlan" aria-label="Offre">${opts(PLANS, u.plan)}</select>
     </div></div>`).join("") : '<p class="empty">Aucun utilisateur trouvé.</p>';
}

$("uSearch").addEventListener("input", drawUsers);
$("uList").addEventListener("change", async e => {
  const row = e.target.closest("[data-uid]");
  if (!row) return;
  const role = row.querySelector(".uRole").value, plan = row.querySelector(".uPlan").value;
  const { error } = await sb.rpc("admin_set_user", { uid: row.dataset.uid, new_role: role, new_plan: plan });
  if (error) { toast("Modification impossible : " + error.message, true); return loadUsers(); }
  const u = USERS.find(x => x.id === row.dataset.uid);
  if (u) { u.role = role; u.plan = plan; }
  toast("Utilisateur mis à jour.");
});

/* ---------- Avis : modération et signalements ---------- */
let REVS = [];

async function loadRevs() {
  const { data, error } = await sb.rpc("admin_reviews");
  if (error) { $("rvList").innerHTML = '<p class="empty">Avis indisponibles. Avez-vous lancé phase7_auteurs_avis.sql ?</p>'; return; }
  REVS = data; drawRevs();
}

function drawRevs() {
  const f = $("rvFilter").value;
  const rows = REVS.filter(r => f === "flag" ? r.reports > 0 : f === "hidden" ? r.status === "hidden" : true);
  $("rvList").innerHTML = rows.length ? rows.map(r => `
    <div class="arow"><div class="info">
     <b>${esc(r.book_title)}</b>
     <small>${esc(r.display_name || "Lecteur")} · ${esc(r.email)} · ${r.rating}/5 · ${new Date(r.created_at).toLocaleDateString("fr-FR")}</small>
     <span>${esc(r.comment)}</span>
     <div class="tags">${r.status === "hidden" ? '<span class="tag st-rejected">Masqué</span>' : '<span class="tag st-published">Visible</span>'}${r.reports ? `<span class="tag st-pending">${r.reports} signalement(s)</span>` : ""}</div>
     ${r.reasons ? `<small>Motifs : ${esc(r.reasons)}</small>` : ""}</div>
     <div class="acts">
      ${r.status === "visible" ? `<button class="btn alt" data-act="hide" data-id="${r.id}">Masquer</button>` : `<button class="btn" data-act="show" data-id="${r.id}">Rétablir</button>`}
      ${r.reports ? `<button class="btn alt" data-act="ignore" data-id="${r.id}">Ignorer les signalements</button>` : ""}
      <button class="btn alt danger" data-act="del" data-id="${r.id}">Supprimer</button>
     </div></div>`).join("") : '<p class="empty">Aucun avis dans cette liste.</p>';
}

$("rvFilter").onchange = drawRevs;
$("rvList").addEventListener("click", async e => {
  const b = e.target.closest("[data-act]");
  if (!b) return;
  const id = b.dataset.id, act = b.dataset.act;
  let error;
  if (act === "hide" || act === "show") ({ error } = await sb.from("reviews").update({ status: act === "hide" ? "hidden" : "visible" }).eq("id", id));
  else if (act === "ignore") ({ error } = await sb.from("review_reports").delete().eq("review_id", id));
  else { if (!confirm("Supprimer définitivement cet avis ?")) return; ({ error } = await sb.from("reviews").delete().eq("id", id)); }
  if (error) return toast("Action impossible : " + error.message, true);
  toast("Avis mis à jour."); loadRevs();
});
