import { lookup } from "node:dns/promises";
import { parseRecipeHtml, type ParsedRecipe } from "./recipeImport";

const BLOCKED = "That address isn't allowed.";
const MAX_BYTES = 2 * 1024 * 1024;
const TIMEOUT_MS = 8_000;
const MAX_REDIRECTS = 3;

export class ImportError extends Error {
  readonly keepSource: boolean;
  constructor(message: string, keepSource = true) {
    super(message);
    this.name = "ImportError";
    this.keepSource = keepSource;
  }
}

export type Lookup = (hostname: string) => Promise<string[]>;
type FetchImpl = (input: string, init: RequestInit) => Promise<Response>;

export type ImportRecipeBody =
  | { ok: true; recipe: ParsedRecipe }
  | { ok: false; error: string; manual: true; source: string | null };

type FetchOptions = { lookup?: Lookup; fetchImpl?: FetchImpl; maxBytes?: number; timeoutMs?: number };

async function dnsLookup(hostname: string): Promise<string[]> {
  const records = await lookup(hostname, { all: true, verbatim: true });
  return records.map((record) => record.address);
}

export function isPrivateAddress(ip: string): boolean {
  const value = ip.toLowerCase().replace(/^\[|\]$/g, "");
  const mapped = value.startsWith("::ffff:") ? value.slice(7) : value;
  if (mapped.includes(":")) {
    if (mapped === "::1" || mapped === "::") return true;
    if (mapped.startsWith("fc") || mapped.startsWith("fd")) return true;
    if (/^fe[89ab]/.test(mapped)) return true;
    return mapped.startsWith("ff");
  }
  const parts = mapped.split(".").map((part) => Number(part));
  if (parts.length !== 4 || parts.some((part) => !Number.isInteger(part) || part < 0 || part > 255)) return true;
  const [a, b] = parts;
  if (a === 0 || a === 10 || a === 127) return true;
  if (a === 169 && b === 254) return true;
  if (a === 172 && b >= 16 && b <= 31) return true;
  if (a === 192 && b === 168) return true;
  if (a === 100 && b >= 64 && b <= 127) return true;
  return a >= 224;
}

function isIpLiteral(host: string): boolean {
  return /^\d{1,3}(\.\d{1,3}){3}$/.test(host) || host.includes(":");
}

export async function assertPublicHttpUrl(raw: string, resolve: Lookup = dnsLookup): Promise<URL> {
  let url: URL;
  try {
    url = new URL(raw.trim());
  } catch {
    throw new ImportError("That doesn't look like a web address.", false);
  }
  if (url.protocol !== "http:" && url.protocol !== "https:") {
    throw new ImportError("Use a link that starts with http:// or https://.", false);
  }
  if (url.username || url.password) {
    throw new ImportError("That link includes a username or password, so it was blocked.", false);
  }
  const host = url.hostname.toLowerCase().replace(/\.$/, "").replace(/^\[|\]$/g, "");
  if (
    !host ||
    host === "localhost" ||
    host.endsWith(".localhost") ||
    host.endsWith(".local") ||
    host.endsWith(".internal") ||
    host === "metadata.google.internal"
  ) {
    throw new ImportError(BLOCKED, false);
  }
  // A single long number, or a label like 0177, can hide a private address.
  if (/^\d+$/.test(host) || host.split(".").some((label) => label.length > 1 && /^0\d+$/.test(label))) {
    throw new ImportError(BLOCKED, false);
  }
  if (isIpLiteral(host)) {
    if (isPrivateAddress(host)) throw new ImportError(BLOCKED, false);
    return url;
  }
  let ips: string[] = [];
  try {
    ips = await resolve(host);
  } catch {
    throw new ImportError("We couldn't find that address.", false);
  }
  if (!ips.length || ips.some((ip) => isPrivateAddress(ip))) throw new ImportError(BLOCKED, false);
  return url;
}

export async function readPublicPage(rawUrl: string, options: FetchOptions = {}): Promise<string> {
  const resolve = options.lookup ?? dnsLookup;
  const fetchImpl = options.fetchImpl ?? ((input: string, init: RequestInit) => fetch(input, init));
  const maxBytes = options.maxBytes ?? MAX_BYTES;
  const timeoutMs = options.timeoutMs ?? TIMEOUT_MS;
  let current = rawUrl;
  for (let hop = 0; hop <= MAX_REDIRECTS; hop += 1) {
    const url = await assertPublicHttpUrl(current, resolve);
    let response: Response;
    try {
      response = await fetchImpl(url.href, {
        redirect: "manual",
        signal: AbortSignal.timeout(timeoutMs),
        headers: {
          accept: "text/html,application/xhtml+xml,application/xml;q=0.9,*/*;q=0.8",
          "accept-language": "en-US,en;q=0.9",
          "user-agent":
            "Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/131.0.0.0 Safari/537.36",
        },
      });
    } catch (error) {
      const name = error instanceof Error ? error.name : "";
      if (name === "TimeoutError" || name === "AbortError") throw new ImportError("That page took too long to load.");
      throw new ImportError("We couldn't open that page.");
    }
    if ([301, 302, 303, 307, 308].includes(response.status)) {
      const location = response.headers.get("location");
      if (!location || hop === MAX_REDIRECTS) throw new ImportError("That page redirected too many times.");
      current = new URL(location, url).href;
      continue;
    }
    if (response.status < 200 || response.status >= 300) throw new ImportError("We couldn't open that page.");
    const type = response.headers.get("content-type") ?? "";
    if (type && !/text\/html|application\/xhtml\+xml/i.test(type)) {
      throw new ImportError("That link doesn't point to a recipe page.");
    }
    return readLimited(response, maxBytes);
  }
  throw new ImportError("That page redirected too many times.");
}

async function readLimited(response: Response, maxBytes: number): Promise<string> {
  const reader = response.body?.getReader();
  if (!reader) {
    const text = await response.text();
    if (new TextEncoder().encode(text).byteLength > maxBytes) throw new ImportError("That page is too large to import.");
    return text;
  }
  const chunks: Uint8Array[] = [];
  let total = 0;
  while (true) {
    const { done, value } = await reader.read();
    if (done) break;
    if (!value) continue;
    total += value.byteLength;
    if (total > maxBytes) {
      await reader.cancel().catch(() => undefined);
      throw new ImportError("That page is too large to import.");
    }
    chunks.push(value);
  }
  const bytes = new Uint8Array(total);
  let offset = 0;
  for (const chunk of chunks) {
    bytes.set(chunk, offset);
    offset += chunk.byteLength;
  }
  return new TextDecoder().decode(bytes);
}

export async function importRecipeResponse(request: Request, options: FetchOptions = {}): Promise<Response> {
  if (request.method !== "POST") {
    return json({ ok: false, error: "Send the recipe link with POST.", manual: true, source: null }, 405);
  }
  let payload: unknown = null;
  try {
    payload = await request.json();
  } catch {
    payload = null;
  }
  const url = payload && typeof payload === "object" && "url" in payload ? (payload as { url: unknown }).url : "";
  if (typeof url !== "string" || !url.trim() || url.length > 2000) {
    return json({ ok: false, error: "Paste a recipe link.", manual: true, source: null }, 400);
  }
  try {
    const page = await assertPublicHttpUrl(url, options.lookup);
    const html = await readPublicPage(page.href, options);
    const recipe = parseRecipeHtml(html, page.href);
    if (!recipe) {
      return json(
        {
          ok: false,
          error: "No recipe was found on that page. You can enter it yourself.",
          manual: true,
          source: page.href,
        },
        422,
      );
    }
    return json({ ok: true, recipe }, 200);
  } catch (error) {
    if (error instanceof ImportError) {
      return json({ ok: false, error: error.message, manual: true, source: error.keepSource ? pageUrl(url) : null }, 400);
    }
    return json(
      { ok: false, error: "Something went wrong reading that page. You can enter it yourself.", manual: true, source: null },
      500,
    );
  }
}

function pageUrl(value: string): string | null {
  try {
    const url = new URL(value);
    if ((url.protocol === "http:" || url.protocol === "https:") && !url.username && !url.password) return url.href;
  } catch {
    return null;
  }
  return null;
}

function json(body: ImportRecipeBody, status: number): Response {
  return Response.json(body, { status });
}
