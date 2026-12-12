/* SK DIGITAL LIBRARY – Phase 7 : espace auteur
   Soumission d’ouvrages (toujours "en attente" de validation), suivi et statistiques.
   Les règles de sécurité sont dans Supabase (phase7_auteurs_avis.sql). */

const $ = id => document.getElementById(id);
const esc = s => String(s ?? "").replace(/[&<>"']/g, m => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" }[m]));
const STATUS = { pending: "En attente de validation", published: "Publié", rejected: "Rejeté" };

let sb = null, me = null, prof = null, CATS = [], BOOKS = [], STATS = {}, editId = null;

function toast(t, bad) {
  const n = $("toast");
  n.textContent = t; n.className = "toast" + (bad ? " bad" : "");
  clearTimeout(toast.t); toast.t = setTimeout(() => { n.textContent = ""; }, 6000);
}

if (window.supabase && typeof SUPABASE_URL !== "undefined" && SUPABASE_URL && SUPABASE_ANON_KEY) {
  sb = supabase.createClient(SUPABASE_URL, SUPABASE_ANON_KEY);
} else {
  $("gMsg").textContent = "Renseignez js/config.js pour utiliser l’espace auteur.";
}

/* ---------- Connexion ---------- */
async function enter(u) {
  me = u; $("out").hidden = false; $("gate").hidden = true;
  const { data } = await sb.from("profiles").select("role,display_name").eq("id", u.id).maybeSingle();
  prof = data || {};
  $("me").textContent = prof.display_name || u.email;
  if (prof.role === "reader") { $("become").hidden = false; $("app").hidden = true; return; }
  $("become").hidden = true; $("app").hidden = false;
  const c = await sb.from("categories").select("*").order("name");
  CATS = c.data || [];
  loadMine();
}

$("loginForm").addEventListener("submit", async e => {
  e.preventDefault();
  if (!sb) return;
  $("gMsg").textContent = "Un instant…";
  const { data, error } = await sb.auth.signInWithPassword({ email: $("lMail").value.trim(), password: $("lPass").value });
  if (error) { $("gMsg").textContent = "E-mail ou mot de passe incorrect."; return; }
  enter(data.user);
});
$("out").onclick = async () => { await sb.auth.signOut(); location.reload(); };
if (sb) sb.auth.getSession().then(r => { if (r.data.session) enter(r.data.session.user); });

$("becomeBtn").onclick = async () => {
  const { error } = await sb.rpc("become_author");
  if (error) { $("bMsg").textContent = "Impossible pour le moment. Avez-vous lancé phase7_auteurs_avis.sql ?"; return; }
  enter(me);
};

/* ---------- Mes ouvrages ---------- */
async function loadMine() {
  const [b, s] = await Promise.all([
    sb.from("books").select("*, categories(name)").eq("submitted_by", me.id).order("created_at", { ascending: false }),
    sb.rpc("author_stats")
  ]);
  if (b.error) { toast("Chargement impossible : " + b.error.message, true); return; }
  BOOKS = b.data; STATS = {};
  (s.data || []).forEach(x => { STATS[x.book_id] = x; });
  draw();
}

function draw() {
  $("list").innerHTML = BOOKS.length ? BOOKS.map(b => {
    const st = STATS[b.id];
    const line = b.status === "published" && st
      ? `${st.reads} consultation(s) · ${st.favorites} favori(s) · ${st.avg_rating ? "note " + st.avg_rating + "/5 (" + st.reviews + " avis)" : "pas encore d’avis"}`
      : (b.status === "rejected" ? "Vous pouvez corriger l’ouvrage et le renvoyer." : "Nous vérifions votre ouvrage avant de le publier.");
    return `<div class="arow">
      <div class="info"><b>${esc(b.title)}</b><small>${esc(b.categories ? b.categories.name : "Sans catégorie")}</small>
       <div class="tags"><span class="tag st-${b.status}">${STATUS[b.status]}</span>${b.file_path ? '<span class="tag">PDF</span>' : ""}${b.audio_path ? '<span class="tag">Audio</span>' : ""}</div>
       <small>${line}</small></div>
      <div class="acts">${b.status !== "published" ? `<button class="btn alt" data-act="edit" data-id="${b.id}">Modifier</button><button class="btn alt danger" data-act="del" data-id="${b.id}">Supprimer</button>` : ""}</div>
     </div>`;
  }).join("") : '<p class="empty">Vous n’avez pas encore soumis d’ouvrage.</p>';
}

$("list").addEventListener("click", e => {
  const b = e.target.closest("[data-act]");
  if (!b) return;
  if (b.dataset.act === "edit") openForm(b.dataset.id); else del(b.dataset.id);
});

async function del(id) {
  const b = BOOKS.find(x => x.id === id);
  if (!b || !confirm("Supprimer « " + b.title + " » ?")) return;
  const files = [b.file_path, b.audio_path].filter(Boolean);
  if (files.length) await sb.storage.from("library").remove(files);
  const { error } = await sb.from("books").delete().eq("id", id);
  if (error) return toast("Suppression impossible : " + error.message, true);
  toast("Ouvrage supprimé."); loadMine();
}

/* ---------- Formulaire ---------- */
$("addBtn").onclick = () => openForm(null);
$("fCancel").onclick = () => $("dlg").close();

function openForm(id) {
  editId = id;
  const b = BOOKS.find(x => x.id === id) || {};
  $("dTitle").textContent = id ? "Modifier l’ouvrage" : "Soumettre un ouvrage";
  $("fTitle").value = b.title || ""; $("fAuthor").value = b.author || prof.display_name || "";
  $("fDesc").value = b.description || "";
  $("fCat").innerHTML = '<option value="">Sans catégorie</option>' + CATS.map(c => `<option value="${c.id}">${esc(c.name)}</option>`).join("");
  $("fCat").value = b.category_id || "";
  ["fCover", "fPdf", "fAud"].forEach(k => { $(k).value = ""; });
  $("fRights").checked = false;
  $("fInfo").textContent = id ? "Choisir un nouveau fichier remplace l’ancien. Après modification, l’ouvrage repasse en validation."
    : "Ajoutez au moins un fichier (PDF ou audio). Taille maximale : 50 Mo par fichier.";
  $("dlg").showModal();
}

async function upload(bucket, file) {
  const clean = file.name.normalize("NFD").replace(/[\u0300-\u036f]/g, "").replace(/[^\w.\-]+/g, "-");
  const path = "submissions/" + me.id + "/" + Date.now() + "-" + clean;
  const { error } = await sb.storage.from(bucket).upload(path, file, { contentType: file.type || undefined });
  if (error) throw error;
  return path;
}

$("form").addEventListener("submit", async e => {
  e.preventDefault();
  const old = BOOKS.find(x => x.id === editId) || {};
  const pdf = $("fPdf").files[0], aud = $("fAud").files[0], cov = $("fCover").files[0];
  if (!pdf && !aud && !old.file_path && !old.audio_path) { $("fInfo").textContent = "Ajoutez un fichier PDF ou audio."; return; }
  $("fSave").disabled = true; $("fInfo").textContent = "Envoi en cours…";
  try {
    const rec = {
      title: $("fTitle").value.trim(), author: $("fAuthor").value.trim(), description: $("fDesc").value.trim(),
      category_id: Number($("fCat").value) || null,
      submitted_by: me.id, status: "pending", is_premium: false, downloadable: false, rights_confirmed: true
    };
    if (cov) rec.cover_url = sb.storage.from("covers").getPublicUrl(await upload("covers", cov)).data.publicUrl;
    if (pdf) rec.file_path = await upload("library", pdf);
    if (aud) rec.audio_path = await upload("library", aud);
    const { error } = editId ? await sb.from("books").update(rec).eq("id", editId) : await sb.from("books").insert(rec);
    if (error) throw error;
    $("dlg").close(); toast("Merci ! Votre ouvrage est envoyé pour validation."); loadMine();
  } catch (err) {
    $("fInfo").textContent = "Envoi impossible : " + (err.message || err);
  }
  $("fSave").disabled = false;
});
