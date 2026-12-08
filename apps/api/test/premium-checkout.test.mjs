import test from "node:test";
import assert from "node:assert/strict";
import { PaymentStore } from "../dist/payments/payment-store.js";

test("premium reservation distinguishes an order ID conflict from a stale quote and a service error", async t => {
  const store = new PaymentStore();
  const previousEnv = process.env;
  process.env = { ...previousEnv, SUPABASE_URL: "https://db.example.test", SUPABASE_SECRET_KEY: "test-key" };
  t.after(() => { process.env = previousEnv; });

  let failure;
  t.mock.method(globalThis, "fetch", async () => Response.json(failure.body, { status: failure.status }));

  for (const name of ["reserve_premium_order", "reserve_premium_voucher"]) {
    failure = { status: 409, body: { code: "PT409", message: "Premium order conflict" } };
    await assert.rejects(store.rpc(name, {}), error =>
      error.getStatus() === 409 && error.getResponse().code === "PREMIUM_ORDER_CONFLICT");

    failure = { status: 409, body: { code: "PT409", message: "Premium product unavailable or terms changed" } };
    await assert.rejects(store.rpc(name, {}), {
      status: 409,
      message: "Data pesanan atau katalog telah berubah. Muat ulang katalog dan periksa invoice sebelum mencoba lagi.",
    });

    failure = { status: 503, body: { code: "PGRST002", message: "Database unavailable" } };
    await assert.rejects(store.rpc(name, {}), { status: 503 });
  }
});
