import { checkoutResponse } from "./index.ts";

function assert(condition: boolean, message = "assertion failed"): void {
  if (!condition) throw new Error(message);
}

const origin = "https://site.example.test";
const headers = {
  origin,
  authorization: "Bearer fixture-not-a-real-token",
  "content-type": "application/json",
};

Deno.test("checkout stays disabled and never returns a payment URL", async () => {
  const response = await checkoutResponse(
    new Request("https://edge.example.test", {
      method: "POST",
      headers,
      body: JSON.stringify({ plan: "30d", price_uah: 0 }),
    }),
    [origin],
  );
  const body = await response.json();
  assert(response.status === 503);
  assert(body.url === null && body.error === "checkout_not_configured");
  assert(response.headers.get("cache-control") === "no-store");
  assert(response.headers.get("access-control-allow-origin") === origin);
});

Deno.test("CORS, method, missing auth and malformed body are rejected", async () => {
  const cases = [
    {
      method: "POST",
      headers: { ...headers, origin: "https://evil.test" },
      body: "{}",
      status: 403,
    },
    { method: "GET", headers, body: undefined, status: 405 },
    { method: "POST", headers: { origin }, body: "{}", status: 401 },
    { method: "POST", headers, body: "not json", status: 400 },
    { method: "POST", headers, body: "null", status: 400 },
    { method: "POST", headers, body: '{"plan":1}', status: 400 },
    { method: "POST", headers, body: '{"plan":""}', status: 400 },
  ];
  for (const fixture of cases) {
    const response = await checkoutResponse(
      new Request("https://edge.example.test", fixture),
      [origin],
    );
    assert(response.status === fixture.status, `expected ${fixture.status}`);
  }
});

Deno.test("allowed preflight succeeds without auth; empty allowlist denies browsers", async () => {
  const response = await checkoutResponse(
    new Request("https://edge.example.test", {
      method: "OPTIONS",
      headers: { origin },
    }),
    [origin],
  );
  assert(response.status === 204);
  const denied = await checkoutResponse(
    new Request("https://edge.example.test", {
      method: "OPTIONS",
      headers: { origin },
    }),
    [],
  );
  assert(denied.status === 403);
});
