/**
 * Live validation on Vercel: the deployed twin of the dev server's proxy in
 * vite.config.ts.
 *
 * vercel.json rewrites the page's calls to this function:
 *   GET  /sn-api/runs        → list recent runs
 *   POST /sn-api/runs        → start a run
 *   GET  /sn-api/runs/<id>   → one run's report   (arrives as ?run=<id>)
 * and it forwards them to the instance's Training Validation API with the
 * API account's Basic-auth header. The account lives only in Vercel's
 * environment variables (SN_INSTANCE_URL, SN_USERNAME, SN_PASSWORD), so the
 * browser never sees the password. Nothing but those three calls is
 * forwarded, and only from TalentForge's own pages.
 *
 * The same three variables, present at build time, tell vite.config.ts to
 * build the page with live validation switched on.
 */

const RUN_ID = /^[0-9a-f]{32}$/i
const INSTANCE = /^https:\/\/[a-z0-9-]+\.service-now\.com$/i
/** A start-run request is a few hundred bytes. */
const MAX_BODY = 4096
/** Under the page's own 45-second limit, so the page hears why. */
const TIMEOUT_MS = 40_000

type Env = Record<string, string | undefined>

interface Connection {
  instance: string
  auth: string
}

/** The instance and its API account, or null when this deployment has none. */
export function connection(env: Env): Connection | null {
  const instance = env.SN_INSTANCE_URL?.trim().replace(/\/+$/, "")
  const user = env.SN_USERNAME?.trim()
  const password = env.SN_PASSWORD
  if (!instance || !user || !password || !INSTANCE.test(instance)) return null
  return { instance, auth: `Basic ${Buffer.from(`${user}:${password}`).toString("base64")}` }
}

/** In the API's own error shape, which the page's `apiErrorFrom` reads. */
function fail(status: number, code: string, message: string): Response {
  return Response.json({ error: { code, message } }, { status, headers: { "Cache-Control": "no-store" } })
}

export async function handle(request: Request, env: Env = process.env): Promise<Response> {
  const conn = connection(env)
  if (!conn) return fail(503, "NOT_CONFIGURED", "Live validation is not set up on this deployment.")

  // Only TalentForge's own pages: they send X-Workbench, and a browser marks them same-origin.
  const site = request.headers.get("sec-fetch-site")
  if (request.headers.get("x-workbench") !== "1" || (site !== null && site !== "same-origin")) {
    return fail(403, "FORBIDDEN", "Only TalentForge's own pages may call the validation service.")
  }

  const run = new URL(request.url).searchParams.get("run")
  if (run !== null && !RUN_ID.test(run)) return fail(404, "BAD_RUN_ID", "That is not a ServiceNow run id (32 hexadecimal characters).")
  if (request.method !== "GET" && !(request.method === "POST" && run === null)) {
    return fail(405, "METHOD_NOT_ALLOWED", "Only listing runs, starting a run and reading a report are allowed.")
  }

  let body: string | undefined
  if (request.method === "POST") {
    body = await request.text()
    if (body.length > MAX_BODY) return fail(400, "TOO_LARGE", "The run request is too large.")
    let parsed: unknown
    try {
      parsed = JSON.parse(body)
    } catch {
      parsed = null
    }
    if (!parsed || typeof parsed !== "object" || Array.isArray(parsed)) return fail(400, "BAD_REQUEST", "The run request must be a JSON object.")
  }

  let upstream: Response
  try {
    upstream = await fetch(`${conn.instance}/api/now/training_validation/runs${run ? `/${run}` : ""}`, {
      method: request.method,
      headers: {
        Accept: "application/json",
        Authorization: conn.auth,
        ...(body === undefined ? {} : { "Content-Type": "application/json" }),
      },
      body,
      redirect: "manual",
      signal: AbortSignal.timeout(TIMEOUT_MS),
    })
  } catch (e) {
    const timedOut = e instanceof Error && e.name === "TimeoutError"
    return fail(502, "UNREACHABLE", timedOut ? "The instance did not answer in time." : "The instance could not be reached.")
  }

  // Status and JSON only: no ServiceNow cookie and no browser login prompt (Set-Cookie, WWW-Authenticate).
  return new Response(await upstream.text(), {
    status: upstream.status,
    headers: {
      "Content-Type": upstream.headers.get("content-type") ?? "application/json",
      "Cache-Control": "no-store",
    },
  })
}

export function GET(request: Request): Promise<Response> {
  return handle(request)
}

export function POST(request: Request): Promise<Response> {
  return handle(request)
}
