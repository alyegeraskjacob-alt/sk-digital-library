/* SK DIGITAL LIBRARY – Phase 6 : abonnement Premium
   Le paiement passe par la fonction serveur "payments" (Flutterwave). Ce fichier ne contient aucune clé secrète. */

var PLANS = [], PRICES = [];

function money(amount, cur) {
  try { return new Intl.NumberFormat("fr-FR", { style: "currency", currency: cur }).format(amount); }
  catch (e) { return amount + " " + cur; }
}

function banner(t) {
  $("banner").textContent = t;
  $("banner").hidden = !t;
}

function loadPrices() {
  return Promise.all([
    sb.from("premium_plans").select("id,label,months").eq("active", true).order("sort"),
    sb.from("premium_prices").select("plan_id,currency,amount")
  ]).then(function (r) { PLANS = r[0].data || []; PRICES = r[1].data || []; });
}

function fillPlans() {
  var cur = $("payCur").value;
  $("payPlan").innerHTML = PLANS.filter(function (p) {
    return PRICES.some(function (x) { return x.plan_id === p.id && x.currency === cur; });
  }).map(function (p) {
    var x = PRICES.filter(function (y) { return y.plan_id === p.id && y.currency === cur; })[0];
    return '<option value="' + esc(p.id) + '">' + esc(p.label) + " : " + esc(money(x.amount, cur)) + "</option>";
  }).join("");
}

function openPay() {
  if (!sb) { banner("Les paiements seront disponibles dès que Supabase sera configuré."); return; }
  if (!user) { $("authBtn").click(); return; }
  $("payNote").textContent = "Chargement des offres…";
  $("payGo").disabled = true;
  $("payDlg").showModal();
  loadPrices().then(function () {
    var cur = PRICES.map(function (x) { return x.currency; }).filter(function (c, i, a) { return a.indexOf(c) === i; });
    if (!cur.length) { $("payNote").textContent = "Les tarifs Premium seront annoncés prochainement."; $("payCur").innerHTML = ""; $("payPlan").innerHTML = ""; return; }
    $("payNote").textContent = isPremium() ? "Votre abonnement est actif. Un nouveau paiement le prolonge." : "";
    $("payCur").innerHTML = cur.map(function (c) { return '<option value="' + esc(c) + '">' + esc(c) + "</option>"; }).join("");
    fillPlans();
    $("payGo").disabled = false;
  }).catch(function () { $("payNote").textContent = "Offres indisponibles. Réessayez plus tard."; });
}

$("goPremium").onclick = openPay;
$("pBuy").onclick = function () { $("authDlg").close(); openPay(); };
$("payCur").onchange = fillPlans;
$("payClose").onclick = function () { $("payDlg").close(); };
$("payDlg").addEventListener("click", function (e) { if (e.target === $("payDlg")) $("payDlg").close(); });

$("payForm").addEventListener("submit", function (e) {
  e.preventDefault();
  if (!$("payPlan").value) return;
  $("payGo").disabled = true; $("payNote").textContent = "Redirection vers le paiement sécurisé…";
  sb.functions.invoke("payments", { body: { action: "checkout", plan_id: $("payPlan").value, currency: $("payCur").value } })
    .then(function (r) {
      if (r.error || !r.data || !r.data.link) {
        $("payNote").textContent = "Paiement indisponible pour le moment. Réessayez plus tard.";
        $("payGo").disabled = false;
        return;
      }
      window.location.href = r.data.link;
    });
});

/* Retour depuis la page de paiement : l’adresse contient tx_ref, transaction_id et status */
(function () {
  var qs = new URLSearchParams(location.search), ref = qs.get("tx_ref"), tid = qs.get("transaction_id"), st = qs.get("status");
  if (!sb || !ref || ref.indexOf("skdl-") !== 0) return;
  history.replaceState(null, "", location.pathname);
  if (st === "cancelled" || st === "failed") { banner("Le paiement n’a pas abouti. Vous pouvez réessayer quand vous voulez."); return; }
  banner("Vérification du paiement…");
  sb.auth.getSession().then(function (s) {
    if (!s.data.session) { banner("Connectez-vous pour finaliser votre abonnement."); return; }
    sb.functions.invoke("payments", { body: { action: "confirm", tx_ref: ref, transaction_id: tid } }).then(function (r) {
      var res = r.data && r.data.result;
      if (res === "ok" || res === "deja_traite") {
        banner("Paiement confirmé. Merci ! Votre accès Premium est actif.");
        sb.auth.getSession().then(function (x) { if (x.data.session) setUser(x.data.session.user); });
      } else {
        banner("Nous n’avons pas pu confirmer ce paiement. S’il a été débité, il sera pris en compte automatiquement sous peu.");
      }
    });
  });
})();
