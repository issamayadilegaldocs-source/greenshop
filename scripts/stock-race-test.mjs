#!/usr/bin/env node
// T-004 — concurrence sur la dernière unité (cahier des charges §27.3, annexe B).
// Lance N commandes simultanées via la RPC create_order (même chemin que la boutique)
// sur UN variant dont le stock disponible est 1. Attendu : exactement 1 succès,
// N-1 erreurs insufficient_stock. Toute autre issue = échec du test.
//
// Prérequis : variant de test dédié, stock = 1 (créé et purgé par le propriétaire).
// Les commandes créées sont marquées « TEST T-004 » pour purge ultérieure.
//
//   SUPABASE_URL=https://<ref>.supabase.co \
//   SUPABASE_PUBLISHABLE_KEY=<clé publique> \
//   TEST_VARIANT_ID=<uuid> TEST_PHONE=<numéro propriétaire> TEST_EMAIL=<e-mail propriétaire> \
//   node scripts/stock-race-test.mjs [concurrence=10]
//
// ATTENTION : chaque commande enfile une notification (SMS/e-mail/WhatsApp) vers TEST_PHONE /
// TEST_EMAIL. Utiliser uniquement des coordonnées appartenant au propriétaire.

const url = process.env.SUPABASE_URL ?? process.env.VITE_SUPABASE_URL;
const key = process.env.SUPABASE_PUBLISHABLE_KEY ?? process.env.VITE_SUPABASE_PUBLISHABLE_KEY;
const variantId = process.env.TEST_VARIANT_ID;
const phone = process.env.TEST_PHONE;
const email = process.env.TEST_EMAIL;
const n = Number(process.argv[2] ?? "50");
const expectedStock = Number(process.env.EXPECTED_STOCK ?? "10");

if (!url || !key || !variantId || !phone || !email || !Number.isInteger(n) || n < 2) {
  console.error(
    "Variables requises : SUPABASE_URL, SUPABASE_PUBLISHABLE_KEY, TEST_VARIANT_ID, TEST_PHONE, TEST_EMAIL. Concurrence >= 2.",
  );
  process.exit(2);
}

if (url.toLowerCase().includes("msjlwxjsmijwnyywhknf")) {
  console.error(
    "REFUSED: stock-race-test.mjs must NEVER target production (msjlwxjsmijwnyywhknf). Use staging.",
  );
  process.exit(2);
}

// Un numéro distinct par requête : le garde anti-doublon (0095) refuse le même téléphone + même panier
// dans les 10 min. Numéros aléatoires au format TN (8 chiffres commençant par 9) ; SMS non configurés.
function randomPhone() {
  return "9" + String(Math.floor(Math.random() * 10_000_000)).padStart(7, "0");
}

function body(i) {
  return {
    _customer_name: `TEST T-004 ${i}`,
    _phone: randomPhone(),
    _city: "Tunis",
    _address: "TEST T-004 - à purger",
    _instructions: "TEST T-004",
    _email: email,
    _items: [{ variant_id: variantId, quantity: 1 }],
    _payment_method: "cod",
  };
}

async function attempt(i) {
  const res = await fetch(`${url}/rest/v1/rpc/create_order`, {
    method: "POST",
    headers: {
      apikey: key,
      authorization: `Bearer ${key}`,
      "content-type": "application/json",
    },
    body: JSON.stringify(body(i)),
  });
  const text = await res.text();
  if (res.ok) return { ok: true, text };
  return { ok: false, text };
}

const results = await Promise.all(Array.from({ length: n }, (_, i) => attempt(i + 1)));
const ok = results.filter((r) => r.ok);
const stock = results.filter((r) => !r.ok && /insufficient_stock/.test(r.text));
const other = results.filter((r) => !r.ok && !/insufficient_stock/.test(r.text));

console.log(`Tentatives : ${n}`);
console.log(`Succès : ${ok.length}`);
console.log(`insufficient_stock : ${stock.length}`);
console.log(`Autres erreurs : ${other.length}`);
for (const r of other) console.log(`  ${r.text.slice(0, 300)}`);

const pass =
  ok.length === expectedStock && stock.length === n - expectedStock && other.length === 0;
console.log(
  pass
    ? `TEST CONCURRENCE (${n} requêtes / ${expectedStock} unités) : RÉUSSI`
    : `TEST CONCURRENCE : ÉCHEC (attendu ${expectedStock} succès, reçu ${ok.length})`,
);
process.exit(pass ? 0 : 1);
