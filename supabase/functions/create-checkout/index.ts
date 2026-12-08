/**
 * Deliberately disabled payment boundary. Never grants access, creates an order,
 * accepts a client price, or returns an invented payment link.
 * Keep gateway JWT verification enabled when a deployment is approved.
 */
export function checkoutResponse(
  request: Request,
  allowedOrigins: string[],
): Promise<Response> {
  return handle(request, allowedOrigins);
}

async function handle(
  request: Request,
  allowedOrigins: string[],
): Promise<Response> {
  const origin = request.headers.get("origin");
  const headers: Record<string, string> = {
    "Content-Type": "application/json",
    "Cache-Control": "no-store",
    "Vary": "Origin",
  };
  if (origin && !allowedOrigins.includes(origin)) {
    return new Response(JSON.stringify({ error: "origin_not_allowed" }), {
      status: 403,
      headers,
    });
  }
  if (origin) headers["Access-Control-Allow-Origin"] = origin;
  headers["Access-Control-Allow-Headers"] =
    "authorization, apikey, content-type, x-client-info";
  headers["Access-Control-Allow-Methods"] = "POST, OPTIONS";
  if (request.method === "OPTIONS") {
    return new Response(null, { status: 204, headers });
  }
  if (request.method !== "POST") {
    return new Response(JSON.stringify({ error: "method_not_allowed" }), {
      status: 405,
      headers: { ...headers, "Allow": "POST, OPTIONS" },
    });
  }
  if (!/^Bearer \S+$/i.test(request.headers.get("authorization") ?? "")) {
    return new Response(JSON.stringify({ error: "authentication_required" }), {
      status: 401,
      headers,
    });
  }
  // Header presence is not JWT validation; the gateway is the auth boundary.
  let body: unknown;
  try {
    body = await request.json();
  } catch {
    return new Response(JSON.stringify({ error: "invalid_json" }), {
      status: 400,
      headers,
    });
  }
  const plan = (body as { plan?: unknown } | null)?.plan;
  if (typeof plan !== "string" || plan.length === 0 || plan.length > 64) {
    return new Response(JSON.stringify({ error: "invalid_plan" }), {
      status: 400,
      headers,
    });
  }
  return new Response(
    JSON.stringify({
      url: null,
      error: "checkout_not_configured",
      message:
        "Payment provider and prices are not configured. Use an activation key.",
    }),
    { status: 503, headers },
  );
}

if (import.meta.main) {
  const allowedOrigins = (Deno.env.get("CHECKOUT_ALLOWED_ORIGINS") ?? "")
    .split(",").map((value) => value.trim()).filter(Boolean);
  Deno.serve((request) => checkoutResponse(request, allowedOrigins));
}
