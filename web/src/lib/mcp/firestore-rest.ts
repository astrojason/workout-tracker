// A small Firestore client over the REST API, authenticated with the user's Firebase ID token.
// The server can't use the browser SDK as the user (it can't sign in with an ID token) and
// deliberately doesn't use an admin service account: going through REST as the user means
// Firestore's security rules still apply to every read and write the MCP server makes.

type FsValue =
  | { nullValue: null }
  | { booleanValue: boolean }
  | { integerValue: string }
  | { doubleValue: number }
  | { stringValue: string }
  | { timestampValue: string }
  | { arrayValue: { values?: FsValue[] } }
  | { mapValue: { fields?: Record<string, FsValue> } }
  | { referenceValue: string }
  | { geoPointValue: { latitude: number; longitude: number } }
  | { bytesValue: string };

export type Fields = Record<string, FsValue>;

export interface DocSnap<T = Record<string, unknown>> {
  id: string;
  path: string;
  data: T;
  updateTime: string;
}

export type Write = Record<string, unknown>;

// ── Value encoding ──

export function encodeValue(value: unknown): FsValue {
  if (value === null || value === undefined) return { nullValue: null };
  if (typeof value === "boolean") return { booleanValue: value };
  if (typeof value === "number") {
    if (!Number.isFinite(value)) throw new Error(`Cannot store ${value} in Firestore`);
    return Number.isInteger(value) ? { integerValue: String(value) } : { doubleValue: value };
  }
  if (typeof value === "string") return { stringValue: value };
  if (value instanceof Date) return { timestampValue: value.toISOString() };
  if (Array.isArray(value)) return { arrayValue: { values: value.filter((v) => v !== undefined).map(encodeValue) } };
  if (typeof value === "object") {
    // A Firestore Timestamp-like object ({ seconds, nanoseconds } with toDate) is stored as a timestamp.
    const maybeTs = value as { toDate?: () => Date };
    if (typeof maybeTs.toDate === "function") return { timestampValue: maybeTs.toDate().toISOString() };
    return { mapValue: { fields: encodeFields(value as Record<string, unknown>) } };
  }
  throw new Error(`Cannot store a ${typeof value} in Firestore`);
}

export function encodeFields(obj: Record<string, unknown>): Fields {
  const out: Fields = {};
  for (const [k, v] of Object.entries(obj)) {
    if (v !== undefined) out[k] = encodeValue(v);
  }
  return out;
}

export function decodeValue(v: FsValue): unknown {
  if ("nullValue" in v) return null;
  if ("booleanValue" in v) return v.booleanValue;
  if ("integerValue" in v) return Number(v.integerValue);
  if ("doubleValue" in v) return Number(v.doubleValue);
  if ("stringValue" in v) return v.stringValue;
  if ("timestampValue" in v) return new Date(v.timestampValue);
  if ("arrayValue" in v) return (v.arrayValue.values ?? []).map(decodeValue);
  if ("mapValue" in v) return decodeFields(v.mapValue.fields ?? {});
  if ("referenceValue" in v) return v.referenceValue;
  if ("geoPointValue" in v) return v.geoPointValue;
  if ("bytesValue" in v) return v.bytesValue;
  throw new Error(`Unknown Firestore value ${JSON.stringify(v)}`);
}

export function decodeFields(fields: Fields): Record<string, unknown> {
  return Object.fromEntries(Object.entries(fields).map(([k, v]) => [k, decodeValue(v)]));
}

// Dotted field paths, with segments that aren't plain identifiers quoted in backticks.
export function quoteFieldPath(path: string): string {
  return path.split(".").map((seg) => (/^[A-Za-z_][A-Za-z0-9_]*$/.test(seg) ? seg : `\`${seg.replace(/[\\`]/g, "\\$&")}\``)).join(".");
}

// { "weights.abc.currentWeight": 5 } → nested fields, for an update with a field mask.
function nestFlat(flat: Record<string, unknown>): Record<string, unknown> {
  const root: Record<string, unknown> = {};
  for (const [path, value] of Object.entries(flat)) {
    const parts = path.split(".");
    let node = root;
    for (const part of parts.slice(0, -1)) {
      node[part] = (node[part] as Record<string, unknown>) ?? {};
      node = node[part] as Record<string, unknown>;
    }
    node[parts.at(-1)!] = value;
  }
  return root;
}

const ID_CHARS = "ABCDEFGHIJKLMNOPQRSTUVWXYZabcdefghijklmnopqrstuvwxyz0123456789";

export function autoId(): string {
  const bytes = crypto.getRandomValues(new Uint8Array(20));
  return Array.from(bytes, (b) => ID_CHARS[b % ID_CHARS.length]).join("");
}

// ── Client ──

export interface FirestoreRestOptions {
  projectId: string;
  idToken: string;
  emulatorHost?: string | null; // e.g. "localhost:8080"
  fetchFn?: typeof fetch;
}

export class FirestoreRest {
  private readonly root: string;
  private readonly base: string;
  private readonly fetchFn: typeof fetch;

  constructor(private readonly opts: FirestoreRestOptions) {
    this.root = `projects/${opts.projectId}/databases/(default)/documents`;
    const host = opts.emulatorHost ? `http://${opts.emulatorHost}` : "https://firestore.googleapis.com";
    this.base = `${host}/v1`;
    this.fetchFn = opts.fetchFn ?? fetch;
  }

  name(path: string): string {
    return `${this.root}/${path}`;
  }

  // The URL of a document or collection: ids can hold spaces etc., so each segment is encoded.
  private url(path: string): string {
    return `${this.base}/${this.root}/${path.split("/").map(encodeURIComponent).join("/")}`;
  }

  private async call(url: string, init: RequestInit = {}): Promise<Response> {
    const res = await this.fetchFn(url, {
      ...init,
      headers: { "Content-Type": "application/json", Authorization: `Bearer ${this.opts.idToken}`, ...(init.headers ?? {}) },
    });
    return res;
  }

  private async fail(res: Response, what: string): Promise<never> {
    const body = await res.text();
    let message = body;
    try {
      message = (JSON.parse(body) as { error?: { message?: string } }).error?.message ?? body;
    } catch {
      // Not an error to surface: a non-JSON body is reported as-is below.
    }
    throw new Error(`Firestore ${what} failed (${res.status}): ${message}`);
  }

  private snap<T>(doc: { name: string; fields?: Fields; updateTime: string }): DocSnap<T> {
    const path = doc.name.slice(this.root.length + 1);
    return { id: path.split("/").at(-1)!, path, data: decodeFields(doc.fields ?? {}) as T, updateTime: doc.updateTime };
  }

  async get<T = Record<string, unknown>>(path: string): Promise<DocSnap<T> | null> {
    const res = await this.call(this.url(path));
    if (res.status === 404) return null;
    if (!res.ok) return this.fail(res, `read of ${path}`);
    return this.snap<T>(await res.json());
  }

  async list<T = Record<string, unknown>>(collectionPath: string): Promise<DocSnap<T>[]> {
    const out: DocSnap<T>[] = [];
    let pageToken: string | undefined;
    do {
      const qs = new URLSearchParams({ pageSize: "300", ...(pageToken ? { pageToken } : {}) });
      const res = await this.call(`${this.url(collectionPath)}?${qs}`);
      if (!res.ok) return this.fail(res, `list of ${collectionPath}`);
      const body = (await res.json()) as { documents?: { name: string; fields?: Fields; updateTime: string }[]; nextPageToken?: string };
      out.push(...(body.documents ?? []).map((d) => this.snap<T>(d)));
      pageToken = body.nextPageToken;
    } while (pageToken);
    return out;
  }

  // Runs a structured query over `collectionId` directly under `parentPath` (e.g. "users/u1").
  async query<T = Record<string, unknown>>(parentPath: string, structuredQuery: Record<string, unknown>): Promise<DocSnap<T>[]> {
    const res = await this.call(`${this.url(parentPath)}:runQuery`, {
      method: "POST",
      body: JSON.stringify({ structuredQuery }),
    });
    if (!res.ok) return this.fail(res, `query under ${parentPath}`);
    const rows = (await res.json()) as { document?: { name: string; fields?: Fields; updateTime: string } }[];
    return rows.filter((r) => r.document).map((r) => this.snap<T>(r.document!));
  }

  // Applies every write atomically: all succeed or none do.
  async commit(writes: Write[]): Promise<void> {
    if (writes.length === 0) return;
    const res = await this.call(`${this.base}/${this.root}:commit`, { method: "POST", body: JSON.stringify({ writes }) });
    if (!res.ok) await this.fail(res, "write");
  }

  // ── Write builders ──

  // Replaces the whole document. `precondition` guards against a concurrent change.
  setWrite(path: string, data: Record<string, unknown>, precondition?: { exists?: boolean; updateTime?: string }): Write {
    return { update: { name: this.name(path), fields: encodeFields(data) }, ...(precondition ? { currentDocument: precondition } : {}) };
  }

  // Changes only the given (dotted) fields. By default the document must exist; with
  // mustExist false it is created if missing (like the SDK's set with merge).
  updateWrite(path: string, flat: Record<string, unknown>, mustExist = true): Write {
    return {
      update: { name: this.name(path), fields: encodeFields(nestFlat(flat)) },
      updateMask: { fieldPaths: Object.keys(flat).map(quoteFieldPath) },
      ...(mustExist ? { currentDocument: { exists: true } } : {}),
    };
  }

  deleteWrite(path: string): Write {
    return { delete: this.name(path) };
  }
}

// ── Query helpers ──

export function where(field: string, op: "EQUAL" | "GREATER_THAN_OR_EQUAL" | "LESS_THAN_OR_EQUAL" | "LESS_THAN", value: unknown) {
  return { fieldFilter: { field: { fieldPath: quoteFieldPath(field) }, op, value: encodeValue(value) } };
}

export function and(...filters: Record<string, unknown>[]) {
  return filters.length === 1 ? filters[0] : { compositeFilter: { op: "AND", filters } };
}
