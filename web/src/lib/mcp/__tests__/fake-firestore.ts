import { decodeValue, encodeFields, type Fields } from "../firestore-rest";

// An in-memory stand-in for the parts of the Firestore REST API the MCP server uses (get, list,
// runQuery, commit), served through a fake fetch. Paths are relative to the database root.

const ROOT = "projects/p/databases/(default)/documents";

interface StoredDoc { fields: Fields; updateTime: string }

export class FakeFirestore {
  docs = new Map<string, StoredDoc>();
  private tick = 0;
  requests: { method: string; url: string; body?: unknown }[] = [];

  seed(path: string, data: Record<string, unknown>) {
    this.docs.set(path, { fields: encodeFields(data), updateTime: this.nextTime() });
  }

  read(path: string): Record<string, unknown> | undefined {
    const d = this.docs.get(path);
    return d ? (decodeValue({ mapValue: { fields: d.fields } }) as Record<string, unknown>) : undefined;
  }

  private nextTime() {
    return new Date(1_700_000_000_000 + ++this.tick).toISOString();
  }

  private json(body: unknown, status = 200) {
    return new Response(JSON.stringify(body), { status, headers: { "Content-Type": "application/json" } });
  }

  private wire(path: string, d: StoredDoc) {
    return { name: `${ROOT}/${path}`, fields: d.fields, updateTime: d.updateTime };
  }

  fetch: typeof fetch = async (input, init) => {
    const url = new URL(String(input));
    const method = init?.method ?? "GET";
    const body = init?.body ? JSON.parse(String(init.body)) : undefined;
    this.requests.push({ method, url: url.toString(), body });
    const rest = decodeURIComponent(url.pathname.replace(`/v1/${ROOT}`, "").replace(/^\//, ""));

    if (method === "POST" && url.pathname.endsWith(":commit")) return this.commit(body.writes);
    if (method === "POST" && rest.endsWith(":runQuery")) return this.runQuery(rest.slice(0, -":runQuery".length), body.structuredQuery);
    if (method === "GET") {
      const segs = rest.split("/");
      if (segs.length % 2 === 0) {
        const d = this.docs.get(rest);
        return d ? this.json(this.wire(rest, d)) : this.json({ error: { message: "not found" } }, 404);
      }
      const docs = [...this.docs].filter(([p]) => p.startsWith(`${rest}/`) && p.split("/").length === segs.length + 1);
      return this.json({ documents: docs.map(([p, d]) => this.wire(p, d)) });
    }
    return this.json({ error: { message: `unsupported ${method} ${rest}` } }, 400);
  };

  private matches(fields: Fields, filter: Record<string, unknown> | undefined): boolean {
    if (!filter) return true;
    if ("compositeFilter" in filter) {
      return (filter.compositeFilter as { filters: Record<string, unknown>[] }).filters.every((f) => this.matches(fields, f));
    }
    const f = (filter as { fieldFilter: { field: { fieldPath: string }; op: string; value: never } }).fieldFilter;
    const raw = fields[f.field.fieldPath];
    if (!raw) return false;
    const a = decodeValue(raw) as number | string | Date;
    const b = decodeValue(f.value) as number | string | Date;
    const av = a instanceof Date ? a.getTime() : a;
    const bv = b instanceof Date ? b.getTime() : b;
    switch (f.op) {
      case "EQUAL": return av === bv;
      case "GREATER_THAN_OR_EQUAL": return av >= bv;
      case "LESS_THAN_OR_EQUAL": return av <= bv;
      case "LESS_THAN": return av < bv;
      default: throw new Error(`fake: op ${f.op}`);
    }
  }

  private runQuery(parent: string, q: { from: { collectionId: string }[]; where?: Record<string, unknown>; orderBy?: { field: { fieldPath: string }; direction: string }[]; limit?: number }) {
    const prefix = `${parent}/${q.from[0].collectionId}/`;
    let docs = [...this.docs].filter(([p]) => p.startsWith(prefix) && !p.slice(prefix.length).includes("/"));
    docs = docs.filter(([, d]) => this.matches(d.fields, q.where));
    for (const o of [...(q.orderBy ?? [])].reverse()) {
      const val = (d: StoredDoc) => {
        const v = d.fields[o.field.fieldPath] ? decodeValue(d.fields[o.field.fieldPath]) : null;
        return v instanceof Date ? v.getTime() : (v as number);
      };
      docs.sort(([, x], [, y]) => (o.direction === "DESCENDING" ? val(y) - val(x) : val(x) - val(y)));
    }
    if (q.limit) docs = docs.slice(0, q.limit);
    return this.json(docs.length ? docs.map(([p, d]) => ({ document: this.wire(p, d) })) : [{ readTime: "t" }]);
  }

  private commit(writes: Record<string, unknown>[]) {
    // Check every precondition first, so a failed commit changes nothing (atomic).
    for (const w of writes) {
      const name = ((w.update as { name: string } | undefined)?.name ?? (w.delete as string)).slice(ROOT.length + 1);
      const cur = w.currentDocument as { exists?: boolean; updateTime?: string } | undefined;
      const existing = this.docs.get(name);
      if (cur?.exists === true && !existing) return this.json({ error: { message: `NOT_FOUND ${name}` } }, 404);
      if (cur?.exists === false && existing) return this.json({ error: { message: `ALREADY_EXISTS ${name}` } }, 409);
      if (cur?.updateTime && existing?.updateTime !== cur.updateTime) return this.json({ error: { message: `FAILED_PRECONDITION ${name}` } }, 400);
    }
    for (const w of writes) {
      if (w.delete) {
        this.docs.delete((w.delete as string).slice(ROOT.length + 1));
        continue;
      }
      const u = w.update as { name: string; fields: Fields };
      const name = u.name.slice(ROOT.length + 1);
      const mask = (w.updateMask as { fieldPaths: string[] } | undefined)?.fieldPaths;
      if (!mask) {
        this.docs.set(name, { fields: u.fields, updateTime: this.nextTime() });
        continue;
      }
      const fields: Fields = structuredClone(this.docs.get(name)?.fields ?? {});
      for (const path of mask) {
        const parts = path.split(".").map((p) => p.replace(/^`|`$/g, ""));
        let src: Fields | undefined = u.fields;
        let dst: Fields = fields;
        for (const part of parts.slice(0, -1)) {
          src = (src?.[part] as { mapValue?: { fields?: Fields } } | undefined)?.mapValue?.fields;
          const next = dst[part] as { mapValue?: { fields?: Fields } } | undefined;
          if (!next?.mapValue) dst[part] = { mapValue: { fields: {} } };
          dst = (dst[part] as { mapValue: { fields: Fields } }).mapValue.fields;
        }
        const last = parts.at(-1)!;
        if (src && last in src) dst[last] = src[last];
        else delete dst[last];
      }
      this.docs.set(name, { fields, updateTime: this.nextTime() });
    }
    return this.json({ writeResults: [] });
  }
}
