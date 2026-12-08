import { spawn } from "node:child_process";

const UA = "Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/156.0.8078.109 Safari/537.36";

function run(cmd, args, { timeoutMs = 60000, input } = {}) {
  return new Promise((resolve) => {
    const p = spawn(cmd, args, { windowsHide: true });
    let out = "", err = "";
    const t = setTimeout(() => { try { p.kill("SIGKILL"); } catch {} }, timeoutMs);
    p.stdout.on("data", (d) => (out += d));
    p.stderr.on("data", (d) => (err += d));
    p.on("error", (e) => { clearTimeout(t); resolve({ code: -1, out, err: err + e.message }); });
    p.on("close", (code) => { clearTimeout(t); resolve({ code, out, err }); });
    if (input) p.stdin.end(input);
  });
}

/** Plain fetch first; Cloudflare-fronted pages need curl or a Chrome TLS fingerprint. */
export async function fetchText(url, headers = {}) {
  try {
    const r = await fetch(url, { headers: { "User-Agent": UA, "Accept-Language": "es-ES,es;q=0.9", ...headers }, redirect: "follow" });
    const t = await r.text();
    if (r.ok && t.length > 500) return { ok: true, status: r.status, text: t, via: "fetch" };
  } catch {}

  const args = ["-sSL", "-m", "45", "-A", UA, "-H", "Accept-Language: es-ES,es;q=0.9"];
  for (const [k, v] of Object.entries(headers)) args.push("-H", `${k}: ${v}`);
  args.push("-w", "\n__STATUS__%{http_code}", url);
  const { out } = await run("curl", args);
  const i = out.lastIndexOf("__STATUS__");
  const text = i >= 0 ? out.slice(0, i) : out;
  const status = i >= 0 ? Number(out.slice(i + 10)) : 0;
  if (status >= 200 && status < 300 && text.length > 500) return { ok: true, status, text, via: "curl" };

  // Last resort: curl_cffi with a real Chrome TLS stack.
  const py = [
    "import sys,json,curl_cffi.requests as r",
    "u=sys.argv[1];h=json.loads(sys.argv[2])",
    "x=r.get(u,impersonate='chrome',timeout=45,headers=h)",
    "print(x.status_code);print(x.text)",
  ].join(";");
  const r2 = await run("py", ["-3", "-c", py, url, JSON.stringify({ "User-Agent": UA, ...headers })], { timeoutMs: 70000 });
  const nl = r2.out.indexOf("\n");
  if (nl < 0) return { ok: false, status: 0, text: "", via: "none", err: r2.err };
  const st = Number(r2.out.slice(0, nl));
  return { ok: st >= 200 && st < 300, status: st, text: r2.out.slice(nl + 1), via: "curl_cffi" };
}

export { UA, run };
