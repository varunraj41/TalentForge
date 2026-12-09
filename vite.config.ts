import { defineConfig, loadEnv, type ProxyOptions } from "vite"
import react from "@vitejs/plugin-react"
import tailwindcss from "@tailwindcss/vite"
import { fileURLToPath } from "node:url"

/**
 * Live validation, without a backend yet.
 *
 * When `.env.local` names an instance and its API account (SN_INSTANCE_URL,
 * SN_USERNAME, SN_PASSWORD), the dev and preview servers proxy
 * `/sn-api/runs…` to that instance's Training Validation API and add the
 * Basic-auth header there, on the server. The browser never sees the
 * password, and the proxy forwards nothing but the three validation
 * endpoints. The Hyreo backend takes over this job later.
 */
const ALLOWED = /^\/sn-api\/runs(\/[0-9a-f]{32})?\/?(\?.*)?$/i

function validationProxy(env: Record<string, string>): Record<string, ProxyOptions> | undefined {
  const target = env.SN_INSTANCE_URL?.replace(/\/+$/, "")
  if (!target || !env.SN_USERNAME || !env.SN_PASSWORD) return undefined
  if (!/^https:\/\/[a-z0-9-]+\.service-now\.com$/i.test(target)) {
    throw new Error(`SN_INSTANCE_URL must look like https://<name>.service-now.com (got ${target})`)
  }
  const auth = `Basic ${Buffer.from(`${env.SN_USERNAME}:${env.SN_PASSWORD}`).toString("base64")}`
  return {
    "/sn-api": {
      target,
      changeOrigin: true,
      secure: true,
      rewrite: (path) => path.replace(/^\/sn-api/, "/api/now/training_validation"),
      // Only the Workbench's own pages, and only the validation endpoints.
      bypass: (req) => {
        const site = req.headers["sec-fetch-site"]
        const sameSite = !site || site === "same-origin"
        const fromWorkbench = req.headers["x-workbench"] === "1"
        const allowed = ALLOWED.test(req.url ?? "") && (req.method === "GET" || req.method === "POST")
        return sameSite && fromWorkbench && allowed ? undefined : false
      },
      configure: (proxy) => {
        proxy.on("proxyReq", (proxyReq) => {
          proxyReq.setHeader("Authorization", auth)
          proxyReq.removeHeader("cookie")
          proxyReq.removeHeader("x-workbench")
        })
        proxy.on("proxyRes", (res) => {
          // No ServiceNow session in the browser, and no native login prompt on a 401.
          delete res.headers["set-cookie"]
          delete res.headers["www-authenticate"]
        })
      },
    },
  }
}

export default defineConfig(({ mode }) => {
  const env = loadEnv(mode, process.cwd(), "SN_")
  const proxy = validationProxy(env)
  const live = proxy ? { instanceUrl: env.SN_INSTANCE_URL.replace(/\/+$/, ""), username: env.SN_USERNAME } : null
  return {
    plugins: [react(), tailwindcss()],
    resolve: {
      alias: {
        "@": fileURLToPath(new URL("./src", import.meta.url)),
      },
    },
    // What the page may know: which instance is connected and as whom. Never the password.
    define: { __SN_LIVE__: JSON.stringify(live) },
    server: { proxy },
    preview: { proxy },
  }
})
