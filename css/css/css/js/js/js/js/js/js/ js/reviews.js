/* SK DIGITAL LIBRARY – Phase 7 : avis, notes et signalements
   Les avis sont publics ; seul le nom affiché apparaît (jamais l’e-mail).
   La modération se fait dans admin.html, onglet « Avis ». */

var revBook = null, myRev = null;

function stars(n) {
  var r = Math.max(0, Math.min(5, Math.round(n)));
  return "★★★★★".slice(0, r) + "☆☆☆☆☆".slice(0, 5 - r);
}

/* Notes moyennes affichées sur les fiches du catalogue */
function loadRatings() {
  if (!sb) return;
  sb.rpc("review_summaries").then(function (r) {
    if (r.error) return;
    RATE = {};
    (r.data || []).forEach(function (x) { RATE[x.book_id] = { avg: Number(x.avg), n: Number(x.n) }; });
    draw();
  });
}

var _openBook3 = openBook;
openBook = function (i) {
  _openBook3(i);
  var b = BOOKS[i];
  if (!sb || !b.id) { show($("revBox"), false); return; }
  show($("revBox"), true);
  loadReviews(b);
};

function loadReviews(b) {
  revBook = b; myRev = null;
  $("revList").innerHTML = '<p class="note">Chargement…</p>';
  $("revMsg").textContent = "";
  sb.rpc("book_reviews", { p_book: b.id }).then(function (r) {
    if (revBook !== b) return;
    var rows = r.data || [];
    if (r.error) { $("revList").innerHTML = ""; $("revSum").textContent = ""; show($("revForm"), false); return; }
    var s = RATE[b.id], avg = rows.length ? rows.reduce(function (a, x) { return a + x.rating; }, 0) / rows.length : 0;
    $("revSum").textContent = s ? stars(s.avg) + " " + s.avg.toFixed(1) + " (" + s.n + ")" : (rows.length ? stars(avg) + " " + avg.toFixed(1) + " (" + rows.length + ")" : "");
    $("revList").innerHTML = rows.length ? rows.map(function (x) {
      if (x.mine) myRev = x;
      return '<div class="rv"><b>' + esc(x.display_name) + '</b> <span class="stars" role="img" aria-label="' + x.rating + ' sur 5">' + stars(x.rating) + "</span><p>" + esc(x.comment) + "</p>" +
        (user && !x.mine ? '<button class="lnk" type="button" data-rep="' + x.id + '">Signaler</button>' : "") + "</div>";
    }).join("") : '<p class="note">Aucun avis pour l’instant.</p>';
    show($("revForm"), !!user);
    show($("revLogin"), !user);
    if (user) {
      $("revRate").value = myRev ? myRev.rating : "5";
      $("revText").value = myRev ? myRev.comment : "";
      $("revSend").textContent = myRev ? "Modifier mon avis" : "Publier mon avis";
      show($("revDel"), !!myRev);
      $("revMsg").textContent = "Votre avis sera publié sous le nom « " + ((profile && profile.display_name) || "Lecteur") + " ». Vous pouvez le changer dans Mon espace.";
    }
  });
}

$("revForm").addEventListener("submit", function (e) {
  e.preventDefault();
  if (!user || !revBook) return;
  $("revSend").disabled = true;
  sb.from("reviews").upsert({
    book_id: revBook.id, user_id: user.id, rating: Number($("revRate").value),
    comment: $("revText").value.trim(), updated_at: new Date().toISOString()
  }, { onConflict: "book_id,user_id" }).then(function (r) {
    $("revSend").disabled = false;
    if (r.error) { $("revMsg").textContent = "Votre avis n’a pas pu être enregistré."; return; }
    loadReviews(revBook); loadRatings();
  });
});

$("revDel").onclick = function () {
  if (!user || !revBook || !confirm("Supprimer votre avis ?")) return;
  sb.from("reviews").delete().match({ book_id: revBook.id, user_id: user.id }).then(function (r) {
    if (r.error) { $("revMsg").textContent = "Suppression impossible. Réessayez."; return; }
    loadReviews(revBook); loadRatings();
  });
};

$("revList").addEventListener("click", function (e) {
  var b = e.target.closest("[data-rep]");
  if (!b || !user) return;
  var why = prompt("Motif du signalement (facultatif) :");
  if (why === null) return;
  sb.from("review_reports").insert({ review_id: b.dataset.rep, reporter_id: user.id, reason: why.trim().slice(0, 300) || null })
    .then(function (r) {
      b.textContent = r.error && r.error.code !== "23505" ? "Signalement impossible" : "Signalé, merci";
      b.disabled = true;
    });
});

loadRatings();
