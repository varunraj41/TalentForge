import { afterEach, describe, expect, it, vi } from "vitest"
import { connection, handle } from "../../../api/validation"

/** The Vercel function that stands in for the dev server's /sn-api proxy. */

const ENV = { SN_INSTANCE_URL: "https://dev000001.service-now.com/", SN_USERNAME: "api.user", SN_PASSWORD: "s3cret" }
const RUN = "2553664983851310f2c798a6feaad3d8"
const PAGE = { "X-Workbench": "1", "Sec-Fetch-Site": "same-origin" }

function call(path: string, init: RequestInit = {}, env: Record<string, string | undefined> = ENV) {
  return handle(new Request(`https://talentforge.example${path}`, { ...init, headers: { ...PAGE, ...(init.headers as Record<string, string>) } }), env)
}

function upstream(status = 200, body: unknown = { result: [] }) {
  const fetchMock = vi.fn(async (_url: string | URL | Request, _init?: RequestInit) =>
    new Response(JSON.stringify(body), {
      status,
      headers: { "Content-Type": "application/json", "Set-Cookie": "JSESSIONID=abc", "WWW-Authenticate": "Basic" },
    }),
  )
  vi.stubGlobal("fetch", fetchMock)
  return fetchMock
}

afterEach(() => vi.unstubAllGlobals())

describe("validation function: configuration", () => {
  it("needs all three variables and a ServiceNow instance URL", () => {
    expect(connection(ENV)?.instance).toBe("https://dev000001.service-now.com")
    expect(connection({ ...ENV, SN_PASSWORD: "" })).toBeNull()
    expect(connection({ ...ENV, SN_INSTANCE_URL: "https://evil.example.com" })).toBeNull()
  })

  it("answers 503 when the deployment has no instance", async () => {
    const fetchMock = upstream()
    const res = await call("/api/validation", {}, {})
    expect(res.status).toBe(503)
    expect((await res.json()).error.code).toBe("NOT_CONFIGURED")
    expect(fetchMock).not.toHaveBeenCalled()
  })
})

describe("validation function: what it refuses", () => {
  it("refuses calls that do not come from TalentForge's own pages", async () => {
    const fetchMock = upstream()
    expect((await call("/api/validation", { headers: { "X-Workbench": "" } })).status).toBe(403)
    expect((await call("/api/validation", { headers: { "Sec-Fetch-Site": "cross-site" } })).status).toBe(403)
    expect(fetchMock).not.toHaveBeenCalled()
  })

  it("refuses a run id that is not 32 hex characters", async () => {
    upstream()
    expect((await call("/api/validation?run=../../table/sys_user")).status).toBe(404)
  })

  it("allows POST only to start a run, and no other method", async () => {
    upstream()
    expect((await call(`/api/validation?run=${RUN}`, { method: "POST", body: "{}" })).status).toBe(405)
    expect((await call("/api/validation", { method: "DELETE" })).status).toBe(405)
  })

  it("refuses a start-run body that is not a small JSON object", async () => {
    const fetchMock = upstream()
    expect((await call("/api/validation", { method: "POST", body: "not json" })).status).toBe(400)
    expect((await call("/api/validation", { method: "POST", body: "[1]" })).status).toBe(400)
    expect((await call("/api/validation", { method: "POST", body: JSON.stringify({ x: "y".repeat(5000) }) })).status).toBe(400)
    expect(fetchMock).not.toHaveBeenCalled()
  })
})

describe("validation function: forwarding", () => {
  it("lists runs with the API account, and passes back no cookie or login prompt", async () => {
    const fetchMock = upstream(200, { result: [{ run_id: RUN }] })
    const res = await call("/api/validation")
    const [url, init = {}] = fetchMock.mock.calls[0]
    expect(url).toBe("https://dev000001.service-now.com/api/now/training_validation/runs")
    expect(init.method).toBe("GET")
    expect((init.headers as Record<string, string>).Authorization).toBe(`Basic ${Buffer.from("api.user:s3cret").toString("base64")}`)
    expect(res.status).toBe(200)
    expect(await res.json()).toEqual({ result: [{ run_id: RUN }] })
    expect(res.headers.get("set-cookie")).toBeNull()
    expect(res.headers.get("www-authenticate")).toBeNull()
  })

  it("reads one run's report", async () => {
    const fetchMock = upstream()
    await call(`/api/validation?run=${RUN}`)
    expect(fetchMock.mock.calls[0][0]).toBe(`https://dev000001.service-now.com/api/now/training_validation/runs/${RUN}`)
  })

  it("starts a run with the page's request as sent", async () => {
    const fetchMock = upstream(202, { result: { run_id: RUN } })
    const body = JSON.stringify({ assignment: "itsm-log", candidate: "aryan.malhotra" })
    const res = await call("/api/validation", { method: "POST", body })
    const [, init = {}] = fetchMock.mock.calls[0]
    expect(init.method).toBe("POST")
    expect(init.body).toBe(body)
    expect((init.headers as Record<string, string>)["Content-Type"]).toBe("application/json")
    expect(res.status).toBe(202)
  })

  it("passes the instance's own errors through", async () => {
    upstream(409, { error: { message: "A full run is already in progress" } })
    const res = await call("/api/validation", { method: "POST", body: "{}" })
    expect(res.status).toBe(409)
    expect((await res.json()).error.message).toMatch(/already in progress/)
  })

  it("answers 502 when the instance cannot be reached", async () => {
    vi.stubGlobal("fetch", vi.fn(async () => Promise.reject(new TypeError("fetch failed"))))
    const res = await call("/api/validation")
    expect(res.status).toBe(502)
    expect((await res.json()).error.code).toBe("UNREACHABLE")
  })
})
