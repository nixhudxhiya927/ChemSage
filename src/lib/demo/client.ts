/**
 * Demo client: an in-memory stand-in for the Supabase browser client.
 *
 * It exists so the workspace can be opened without a backend. It implements
 * only the slice of the supabase-js surface this app calls — query builder,
 * auth, realtime channels, storage and a handful of RPCs — over the sample
 * rows in ./data. Nothing leaves the browser and nothing persists across a
 * reload, apart from whether the demo user is signed in.
 */

import type { SupabaseClient } from "@supabase/supabase-js";
import { createDemoDatabase, DEMO_USER_ID, type DemoDatabase, type DemoRow } from "./data";
import { DEMO_QUOTA } from "@/lib/quota";

const SESSION_KEY = "chemsage-demo-signed-in";

type Result<T = unknown> = { data: T; error: { message: string; code?: string } | null; count?: number | null };
type Predicate = (row: DemoRow) => boolean;

/* ─── Schema knowledge the query builder needs ───────────────────────────── */

/** Tables whose primary key is not a single `id` column. */
const COMPOSITE_KEYS: Record<string, string[]> = {
  registered_rollnos: ["roll_no"],
  courses: ["code"],
  profile_contacts: ["user_id"],
};

/** The column an embed matches on in the related table (default `id`). */
const PRIMARY_KEY: Record<string, string> = { courses: "code", profile_contacts: "user_id" };

/** Columns that point at profiles, tried in order when an embed doesn't name its foreign key. */
const PROFILE_FKS = ["user_id", "uploaded_by", "created_by", "admin_id"];

/** The foreign-key column for an embed that only names its table, e.g. downloads → paper:exam_papers(...). */
const TABLE_FKS: Record<string, string> = { exam_papers: "paper_id", resources: "resource_id", courses: "course_code" };

/** Rows removed together with their parent (column on the child; the parent's `id` unless `key` says otherwise). */
const CASCADES: Record<string, Array<{ table: string; fk: string; key?: string }>> = {
  exam_papers: [{ table: "downloads", fk: "paper_id" }],
  resources: [{ table: "downloads", fk: "resource_id" }],
  profiles: [
    { table: "profile_contacts", fk: "user_id" },
    { table: "downloads", fk: "user_id" },
    { table: "notifications", fk: "user_id" },
    { table: "schedule", fk: "user_id" },
    { table: "exam_papers", fk: "uploaded_by" },
    { table: "resources", fk: "uploaded_by" },
  ],
};

/** Defaults the database fills in, and the generated `search` columns of the two libraries (migration 018). */
function deriveRow(table: string, row: DemoRow, isInsert: boolean) {
  const text = (value: unknown) => (value == null ? "" : String(value));
  if (isInsert) {
    const now = new Date().toISOString();
    if (table === "exam_papers" || table === "resources") {
      row.download_count ??= 0;
      row.updated_at ??= now;
      if (table === "resources") row.tags ??= [];
    }
    if (table === "profile_contacts") row.phone_visible ??= true;
    if (table === "notifications") row.read ??= false;
    if (table === "downloads") row.downloaded_at ??= now;
    if (table === "library_folders") {
      row.created_by ??= DEMO_USER_ID;
      row.created_at ??= now;
    }
  } else if (table === "exam_papers" || table === "resources" || table === "profile_contacts") {
    row.updated_at = new Date().toISOString();
  }
  if (table === "exam_papers") {
    row.search = [row.title, row.course_code, row.exam_type, row.year, row.faculty].map(text).join(" ").toLowerCase();
  } else if (table === "resources") {
    const tags = Array.isArray(row.tags) ? row.tags.join(" ") : "";
    row.search = [row.title, row.course_code, row.category, row.faculty, row.description, tags].map(text).join(" ").toLowerCase();
  }
}

/* ─── Small helpers ──────────────────────────────────────────────────────── */

const newId = () =>
  typeof crypto !== "undefined" && "randomUUID" in crypto ? crypto.randomUUID() : `id-${Date.now()}-${Math.random().toString(36).slice(2)}`;

const compare = (a: unknown, b: unknown) => {
  if (a === b) return 0;
  if (a === null || a === undefined) return 1;
  if (b === null || b === undefined) return -1;
  if (typeof a === "number" && typeof b === "number") return a - b;
  return String(a).localeCompare(String(b));
};

const likeToRegExp = (pattern: string, flags: string) =>
  new RegExp(`^${pattern.replace(/[.*+?^${}()|[\]\\]/g, "\\$&").replace(/%/g, ".*").replace(/_/g, ".")}$`, flags);

function coerce(value: string): unknown {
  if (value === "null") return null;
  if (value === "true") return true;
  if (value === "false") return false;
  return value;
}

function testOperator(actual: unknown, op: string, expected: unknown): boolean {
  switch (op) {
    case "eq": return String(actual) === String(expected);
    case "neq": return String(actual) !== String(expected);
    case "gt": return compare(actual, expected) > 0;
    case "gte": return compare(actual, expected) >= 0;
    case "lt": return compare(actual, expected) < 0;
    case "lte": return compare(actual, expected) <= 0;
    case "is": return (actual ?? null) === (expected ?? null);
    // "s": a % also spans line breaks, as in Postgres
    case "like": return likeToRegExp(String(expected), "s").test(String(actual ?? ""));
    case "ilike": return likeToRegExp(String(expected), "is").test(String(actual ?? ""));
    case "in": return Array.isArray(expected) && expected.map(String).includes(String(actual));
    case "cs": return Array.isArray(actual) && Array.isArray(expected) && expected.every((item) => actual.includes(item));
    default: return true;
  }
}

/** Splits "a, b:tbl!fk(x, y), c" on top-level commas. */
function splitTopLevel(input: string): string[] {
  const parts: string[] = [];
  let depth = 0;
  let current = "";
  for (const char of input) {
    if (char === "(") depth += 1;
    if (char === ")") depth -= 1;
    if (char === "," && depth === 0) {
      parts.push(current.trim());
      current = "";
    } else {
      current += char;
    }
  }
  if (current.trim()) parts.push(current.trim());
  return parts;
}

/* ─── Realtime ───────────────────────────────────────────────────────────── */

type ChangeHandler = { event: string; table?: string; filter?: string; callback: (payload: unknown) => void };

class DemoChannel {
  topic: string;
  private changeHandlers: ChangeHandler[] = [];
  private presenceHandlers: Array<() => void> = [];

  constructor(name: string) {
    this.topic = `realtime:${name}`;
  }

  on(type: string, filter: { event?: string; table?: string; filter?: string }, callback: (payload: unknown) => void) {
    if (type === "postgres_changes") {
      this.changeHandlers.push({ event: filter.event ?? "*", table: filter.table, filter: filter.filter, callback });
    } else if (type === "presence") {
      this.presenceHandlers.push(callback as () => void);
    }
    return this;
  }

  subscribe(callback?: (status: string) => void) {
    setTimeout(() => {
      callback?.("SUBSCRIBED");
      this.presenceHandlers.forEach((handler) => handler());
    }, 0);
    return this;
  }

  async track() {
    setTimeout(() => this.presenceHandlers.forEach((handler) => handler()), 0);
    return "ok";
  }

  /** A few classmates are always "online" in the demo. */
  presenceState() {
    return {
      demo: [{ id: DEMO_USER_ID }],
      classmates: [{ id: "u-meera" }, { id: "u-ananya" }],
    };
  }

  async unsubscribe() {
    this.changeHandlers = [];
    this.presenceHandlers = [];
    return "ok";
  }

  dispatch(table: string, eventType: "INSERT" | "UPDATE" | "DELETE", next: DemoRow | null, previous: DemoRow | null) {
    const subject = next ?? previous ?? {};
    for (const handler of this.changeHandlers) {
      if (handler.table && handler.table !== table) continue;
      if (handler.event !== "*" && handler.event !== eventType) continue;
      if (handler.filter) {
        const [column, rest] = handler.filter.split("=");
        const [op, ...valueParts] = (rest ?? "").split(".");
        if (!testOperator(subject[column], op, valueParts.join("."))) continue;
      }
      handler.callback({ eventType, schema: "public", table, new: next ?? {}, old: previous ?? {} });
    }
  }
}

/* ─── Query builder ──────────────────────────────────────────────────────── */

class DemoQuery implements PromiseLike<Result> {
  private operation: "select" | "insert" | "update" | "delete" | "upsert" = "select";
  private predicates: Predicate[] = [];
  private ordering: Array<{ column: string; ascending: boolean }> = [];
  private limitTo?: number;
  private window?: [number, number];
  private singleMode: "single" | "maybe" | null = null;
  private payload: DemoRow | DemoRow[] | null = null;
  private returning = false;
  private columns = "*";
  private countRequested = false;
  private headOnly = false;

  constructor(private client: DemoClient, private table: string) {}

  /* Operations */
  select(columns = "*", options?: { count?: string; head?: boolean }) {
    if (this.operation !== "select") this.returning = true;
    this.columns = columns || "*";
    this.countRequested = Boolean(options?.count);
    this.headOnly = Boolean(options?.head);
    return this;
  }
  insert(values: DemoRow | DemoRow[]) { this.operation = "insert"; this.payload = values; return this; }
  upsert(values: DemoRow | DemoRow[]) { this.operation = "upsert"; this.payload = values; return this; }
  update(values: DemoRow) { this.operation = "update"; this.payload = values; return this; }
  delete() { this.operation = "delete"; return this; }

  /* Filters */
  private where(column: string, op: string, value: unknown) {
    this.predicates.push((row) => testOperator(row[column], op, value));
    return this;
  }
  eq(column: string, value: unknown) { return this.where(column, "eq", value); }
  neq(column: string, value: unknown) { return this.where(column, "neq", value); }
  gt(column: string, value: unknown) { return this.where(column, "gt", value); }
  gte(column: string, value: unknown) { return this.where(column, "gte", value); }
  lt(column: string, value: unknown) { return this.where(column, "lt", value); }
  lte(column: string, value: unknown) { return this.where(column, "lte", value); }
  is(column: string, value: unknown) { return this.where(column, "is", value); }
  like(column: string, pattern: string) { return this.where(column, "like", pattern); }
  ilike(column: string, pattern: string) { return this.where(column, "ilike", pattern); }
  in(column: string, values: unknown[]) { return this.where(column, "in", values); }
  contains(column: string, value: unknown) { return this.where(column, "cs", value); }
  filter(column: string, op: string, value: unknown) { return this.where(column, op, value); }
  match(query: DemoRow) {
    Object.entries(query).forEach(([column, value]) => this.where(column, "eq", value));
    return this;
  }
  not(column: string, op: string, value: unknown) {
    this.predicates.push((row) => !testOperator(row[column], op, value));
    return this;
  }
  /** Accepts the PostgREST form "col.op.value,col.op.value". */
  or(expression: string) {
    const clauses = splitTopLevel(expression).map((clause) => {
      const [column, op, ...rest] = clause.split(".");
      return { column, op, value: coerce(rest.join(".")) };
    });
    this.predicates.push((row) => clauses.some((clause) => testOperator(row[clause.column], clause.op, clause.value)));
    return this;
  }

  /* Modifiers */
  order(column: string, options?: { ascending?: boolean }) {
    this.ordering.push({ column, ascending: options?.ascending ?? true });
    return this;
  }
  limit(count: number) { this.limitTo = count; return this; }
  range(from: number, to: number) { this.window = [from, to]; return this; }
  single() { this.singleMode = "single"; return this; }
  maybeSingle() { this.singleMode = "maybe"; return this; }

  then<TResult1 = Result, TResult2 = never>(
    onfulfilled?: ((value: Result) => TResult1 | PromiseLike<TResult1>) | null,
    onrejected?: ((reason: unknown) => TResult2 | PromiseLike<TResult2>) | null,
  ): PromiseLike<TResult1 | TResult2> {
    return Promise.resolve().then(() => this.execute()).then(onfulfilled, onrejected);
  }

  /* Execution */
  private get rows(): DemoRow[] {
    if (!this.client.db[this.table]) this.client.db[this.table] = [];
    return this.client.db[this.table];
  }

  private matches(row: DemoRow) {
    return this.predicates.every((predicate) => predicate(row));
  }

  private keyOf(row: DemoRow) {
    const keys = COMPOSITE_KEYS[this.table] ?? ["id"];
    return keys.map((key) => String(row[key])).join("|");
  }

  private execute(): Result {
    switch (this.operation) {
      case "insert":
      case "upsert":
        return this.runInsert();
      case "update":
        return this.runUpdate();
      case "delete":
        return this.runDelete();
      default:
        return this.finish(this.rows.filter((row) => this.matches(row)));
    }
  }

  private runInsert(): Result {
    const incoming = Array.isArray(this.payload) ? this.payload : [this.payload ?? {}];
    const inserted: DemoRow[] = [];

    for (const values of incoming) {
      const row: DemoRow = { ...values };
      if (!COMPOSITE_KEYS[this.table] && (row.id === undefined || row.id === null)) row.id = newId();
      if (row.created_at === undefined && this.table !== "downloads") row.created_at = new Date().toISOString();

      const existing = this.rows.find((candidate) => this.keyOf(candidate) === this.keyOf(row));
      if (existing) {
        if (this.operation === "upsert") {
          const previous = { ...existing };
          Object.assign(existing, values);
          deriveRow(this.table, existing, false);
          this.client.emit(this.table, "UPDATE", existing, previous);
          inserted.push(existing);
          continue;
        }
        return { data: null, error: { message: `duplicate key value violates unique constraint on "${this.table}"`, code: "23505" } };
      }

      deriveRow(this.table, row, true);
      this.rows.push(row);
      inserted.push(row);
      this.client.emit(this.table, "INSERT", row, null);
    }

    return this.returning ? this.finish(inserted) : { data: null, error: null };
  }

  private runUpdate(): Result {
    const updated: DemoRow[] = [];
    for (const row of this.rows) {
      if (!this.matches(row)) continue;
      const previous = { ...row };
      Object.assign(row, this.payload);
      deriveRow(this.table, row, false);
      updated.push(row);
      this.client.emit(this.table, "UPDATE", row, previous);
    }
    return this.returning ? this.finish(updated) : { data: null, error: null };
  }

  private runDelete(): Result {
    const removed = this.rows.filter((row) => this.matches(row));
    this.client.db[this.table] = this.rows.filter((row) => !removed.includes(row));

    for (const row of removed) {
      for (const cascade of CASCADES[this.table] ?? []) {
        this.client.db[cascade.table] = (this.client.db[cascade.table] ?? []).filter((child) => child[cascade.fk] !== row[cascade.key ?? "id"]);
      }
      this.client.emit(this.table, "DELETE", null, row);
    }
    return this.returning ? this.finish(removed) : { data: null, error: null };
  }

  private finish(matched: DemoRow[]): Result {
    let rows = [...matched];
    const total = rows.length;

    for (const { column, ascending } of [...this.ordering].reverse()) {
      rows.sort((a, b) => (ascending ? compare(a[column], b[column]) : compare(b[column], a[column])));
    }
    if (this.window) rows = rows.slice(this.window[0], this.window[1] + 1);
    if (this.limitTo !== undefined) rows = rows.slice(0, this.limitTo);

    const count = this.countRequested ? total : null;
    if (this.headOnly) return { data: null, error: null, count };

    const projected = rows.map((row) => this.project(row));

    if (this.singleMode) {
      if (projected.length === 1) return { data: projected[0], error: null, count };
      if (projected.length === 0 && this.singleMode === "maybe") return { data: null, error: null, count };
      return { data: null, error: { message: "JSON object requested, multiple (or no) rows returned", code: "PGRST116" }, count };
    }
    return { data: projected, error: null, count };
  }

  /** Applies the column list, resolving embedded relations such as `uploader:profiles!uploaded_by(name)`. */
  private project(row: DemoRow): DemoRow {
    const parts = splitTopLevel(this.columns);
    const output: DemoRow = {};
    const wantsAll = parts.includes("*");
    if (wantsAll) Object.assign(output, row);

    for (const part of parts) {
      if (part === "*") continue;
      const embed = part.match(/^(?:(\w+):)?(\w+)(?:!(\w+))?\((.*)\)$/);
      if (!embed) {
        if (!wantsAll) output[part] = row[part] ?? null;
        continue;
      }

      const [, alias, target, explicitFk, inner] = embed;
      const name = alias ?? target;
      const isTable = Boolean(this.client.db[target]);

      // Reverse count, e.g. courses → exam_papers(count)
      if (isTable && inner.trim() === "count") {
        const fk = `${this.table.replace(/s$/, "")}_id`;
        output[name] = [{ count: this.client.db[target].filter((child) => child[fk] === row.id).length }];
        continue;
      }

      // Many-to-one, e.g. resources → uploader:profiles!uploaded_by(name); `admin:admin_id(name)` names only the column
      const relatedTable = isTable ? target : "profiles";
      const hint = explicitFk && explicitFk !== "inner" && explicitFk !== "left" ? explicitFk : undefined;
      const fk = hint ?? (isTable ? this.guessForeignKey(row, target) : target);
      const key = PRIMARY_KEY[relatedTable] ?? "id";
      const related = (this.client.db[relatedTable] ?? []).find((candidate) => candidate[key] === row[fk]);
      if (!related) {
        output[name] = null;
        continue;
      }
      const fields = splitTopLevel(inner);
      output[name] = fields.includes("*") ? { ...related } : Object.fromEntries(fields.map((field) => [field, related[field] ?? null]));
    }
    return output;
  }

  private guessForeignKey(row: DemoRow, target: string) {
    if (target === "profiles") return PROFILE_FKS.find((candidate) => candidate in row) ?? "user_id";
    if (TABLE_FKS[target] && TABLE_FKS[target] in row) return TABLE_FKS[target];
    return `${target.replace(/s$/, "")}_id`;
  }
}

/* ─── Client ─────────────────────────────────────────────────────────────── */

class DemoClient {
  db: DemoDatabase = (() => {
    const db = createDemoDatabase();
    for (const table of ["exam_papers", "resources"]) db[table].forEach((row) => deriveRow(table, row, false));
    return db;
  })();
  private channels: DemoChannel[] = [];
  private authListeners = new Set<(event: string, session: unknown) => void>();
  private uploads = new Map<string, string>();

  from(table: string) {
    return new DemoQuery(this, table);
  }

  emit(table: string, eventType: "INSERT" | "UPDATE" | "DELETE", next: DemoRow | null, previous: DemoRow | null) {
    // Asynchronous, like the real socket: callers finish their own state updates first.
    setTimeout(() => this.channels.forEach((channel) => channel.dispatch(table, eventType, next ? { ...next } : null, previous ? { ...previous } : null)), 0);
  }

  /* Realtime */
  channel(name: string) {
    const channel = new DemoChannel(name);
    this.channels.push(channel);
    return channel;
  }
  getChannels() {
    return this.channels;
  }
  async removeChannel(channel: DemoChannel) {
    this.channels = this.channels.filter((candidate) => candidate !== channel);
    await channel.unsubscribe();
    return "ok";
  }

  /* Auth */
  private get signedIn() {
    try {
      return typeof window !== "undefined" && window.localStorage.getItem(SESSION_KEY) === "1";
    } catch {
      return false;
    }
  }
  private set signedIn(value: boolean) {
    try {
      if (value) window.localStorage.setItem(SESSION_KEY, "1");
      else window.localStorage.removeItem(SESSION_KEY);
    } catch {
      // Storage unavailable: the session lasts until reload.
    }
  }
  private get session() {
    if (!this.signedIn) return null;
    const user = { id: DEMO_USER_ID, email: "cy25b013@smail.iitm.ac.in" };
    return { access_token: "demo", refresh_token: "demo", token_type: "bearer", expires_at: Math.floor(Date.now() / 1000) + 3600, user };
  }
  private notifyAuth(event: string) {
    const session = this.session;
    this.authListeners.forEach((listener) => listener(event, session));
  }

  auth = {
    getSession: async () => ({ data: { session: this.session }, error: null }),
    getUser: async () => ({ data: { user: this.session?.user ?? null }, error: null }),
    onAuthStateChange: (callback: (event: string, session: unknown) => void) => {
      this.authListeners.add(callback);
      return { data: { subscription: { unsubscribe: () => this.authListeners.delete(callback) } } };
    },
    signInWithPassword: async () => {
      this.signedIn = true;
      this.notifyAuth("SIGNED_IN");
      return { data: { session: this.session, user: this.session?.user ?? null }, error: null };
    },
    signOut: async (options?: { scope?: "global" | "local" | "others" }) => {
      // The sample account has no other devices to sign out
      if (options?.scope === "others") return { error: null };
      this.signedIn = false;
      this.notifyAuth("SIGNED_OUT");
      return { error: null };
    },
    resetPasswordForEmail: async () => ({ data: {}, error: null }),
    verifyOtp: async () => ({ data: { session: this.session, user: this.session?.user ?? null }, error: null }),
    updateUser: async () => ({ data: { user: this.session?.user ?? null }, error: null }),
  };

  /* Storage: files stay in the tab as object URLs */
  storage = {
    from: (bucket: string) => ({
      upload: async (path: string, file: Blob) => {
        this.uploads.set(`${bucket}/${path}`, URL.createObjectURL(file));
        return { data: { path }, error: null };
      },
      getPublicUrl: (path: string) => ({ data: { publicUrl: this.uploads.get(`${bucket}/${path}`) ?? "#" } }),
      remove: async (paths: string[]) => {
        paths.forEach((path) => this.uploads.delete(`${bucket}/${path}`));
        return { data: [], error: null };
      },
    }),
  };

  /* RPCs used by the library, dashboard and admin pages (same shapes as the SQL functions in migration 018) */
  async rpc(name: string, args: Record<string, unknown> = {}): Promise<Result> {
    const { db } = this;
    const sum = (rows: DemoRow[], column: string) => rows.reduce((total, row) => total + (Number(row[column]) || 0), 0);
    const userId = this.session?.user.id ?? null;

    switch (name) {
      case "record_download": {
        if (!userId) return { data: null, error: { message: "Only active members can download files.", code: "42501" } };
        const kind = args.p_kind;
        if (kind !== "paper" && kind !== "note") return { data: null, error: { message: `Unknown kind: ${String(kind)}` } };
        const table = kind === "paper" ? "exam_papers" : "resources";
        const column = kind === "paper" ? "paper_id" : "resource_id";
        const item = db[table].find((row) => row.id === args.p_id);
        if (!item) return { data: 0, error: null };
        const existing = db.downloads.find((row) => row.user_id === userId && row[column] === args.p_id);
        if (existing) {
          existing.downloaded_at = new Date().toISOString();
        } else {
          const nextId = db.downloads.reduce((max, row) => Math.max(max, Number(row.id) || 0), 0) + 1;
          db.downloads.push({ id: nextId, user_id: userId, paper_id: null, resource_id: null, [column]: args.p_id, downloaded_at: new Date().toISOString() });
          item.download_count = (Number(item.download_count) || 0) + 1;
        }
        return { data: Number(item.download_count) || 0, error: null };
      }
      case "library_facets": {
        const isPaper = args.p_kind === "paper";
        const rows = isPaper ? db.exam_papers : db.resources;
        const used = new Set(rows.map((row) => row.course_code).filter(Boolean));
        const semesters = [...new Set(rows.map((row) => row.semester).filter((value) => value != null).map(Number))].sort((a, b) => a - b);
        const years = isPaper ? [...new Set(rows.map((row) => Number(row.year)))].sort((a, b) => b - a) : [];
        return {
          data: {
            semesters,
            years,
            courses: db.courses
              .filter((course) => used.has(course.code))
              .map((course) => ({ code: course.code, name: course.name, semester: course.semester }))
              .sort((a, b) => String(a.code).localeCompare(String(b.code))),
          },
          error: null,
        };
      }
      case "get_admin_stats": {
        const DAY_MS = 86_400_000;
        const since = (days: number) => Date.now() - days * DAY_MS;
        const monday = new Date();
        monday.setHours(0, 0, 0, 0);
        monday.setDate(monday.getDate() - ((monday.getDay() + 6) % 7));
        const uploads_by_week = Array.from({ length: 8 }, (_, index) => {
          const start = monday.getTime() - (7 - index) * 7 * DAY_MS;
          const end = start + 7 * DAY_MS;
          const within = (row: DemoRow) => {
            const time = new Date(String(row.created_at)).getTime();
            return time >= start && time < end;
          };
          const d = new Date(start);
          const week = `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, "0")}-${String(d.getDate()).padStart(2, "0")}`;
          return { week, papers: db.exam_papers.filter(within).length, notes: db.resources.filter(within).length };
        });
        const uploadsBy = new Map<string, number>();
        for (const row of [...db.exam_papers, ...db.resources]) {
          uploadsBy.set(String(row.uploaded_by), (uploadsBy.get(String(row.uploaded_by)) ?? 0) + 1);
        }
        const top_contributors: Array<{ id: string; name: string; roll_no: string; uploads: number }> = [];
        for (const [id, uploads] of uploadsBy) {
          const person = db.profiles.find((profile) => profile.id === id);
          if (person) top_contributors.push({ id, name: String(person.name), roll_no: String(person.roll_no), uploads });
        }
        top_contributors.sort((a, b) => b.uploads - a.uploads || a.name.localeCompare(b.name));
        const downloadedSince = (days: number) => db.downloads.filter((row) => new Date(String(row.downloaded_at)).getTime() > since(days)).length;
        return {
          data: {
            users_active: db.profiles.filter((profile) => profile.status === "active").length,
            users_pending: db.profiles.filter((profile) => profile.status === "pending").length,
            users_banned: db.profiles.filter((profile) => profile.status === "banned").length,
            papers: db.exam_papers.length,
            notes: db.resources.length,
            courses: db.courses.length,
            storage_bytes: sum(db.resources, "file_size") + sum(db.exam_papers, "file_size"),
            database_bytes: 18 * 1024 * 1024,
            downloads_7d: downloadedSince(7),
            downloads_30d: downloadedSince(30),
            uploads_by_week,
            top_contributors: top_contributors.slice(0, 5),
          },
          error: null,
        };
      }
      case "admin_update_user_status":
      case "admin_update_user_role": {
        const profile = db.profiles.find((candidate) => candidate.id === args.target_user_id);
        if (profile) {
          if (args.new_status !== undefined) profile.status = args.new_status;
          if (args.new_role !== undefined) profile.role = args.new_role;
        }
        return { data: true, error: null };
      }
      case "my_quota":
        return { data: DEMO_QUOTA, error: null };
      case "my_sessions":
        return { data: [], error: null };
      case "revoke_my_session":
        return { data: true, error: null };
      case "library_tree": {
        const isPaper = args.p_kind === "paper";
        const rows = isPaper ? db.exam_papers : db.resources;
        const folders = db.library_folders.filter((folder) => folder.kind === args.p_kind);
        const used = new Set([...rows.map((row) => row.course_code), ...folders.map((folder) => folder.course_code)].filter(Boolean));
        return {
          data: {
            unfiled: rows.filter((row) => !row.course_code).length,
            courses: db.courses
              .filter((course) => used.has(course.code))
              .sort((a, b) => (Number(a.semester) || 99) - (Number(b.semester) || 99) || String(a.code).localeCompare(String(b.code)))
              .map((course) => ({
                code: course.code,
                name: course.name,
                semester: course.semester,
                files: rows.filter((row) => row.course_code === course.code).length,
                loose: rows.filter((row) => row.course_code === course.code && !row.folder_id).length,
                folders: folders
                  .filter((folder) => folder.course_code === course.code)
                  .map((folder) => ({ id: folder.id, name: folder.name, created_by: folder.created_by, files: rows.filter((row) => row.folder_id === folder.id).length })),
              })),
          },
          error: null,
        };
      }
      case "move_library_item": {
        const table = args.p_kind === "paper" ? "exam_papers" : "resources";
        const item = db[table].find((row) => row.id === args.p_id);
        if (!item) return { data: null, error: { message: "That file is no longer in the library." } };
        const course = db.courses.find((row) => row.code === args.p_course);
        const at = new Date().toISOString();
        const from = { course: item.course_code ?? null, folder: null, semester: item.semester ?? null };
        item.course_code = args.p_course ?? null;
        item.folder_id = args.p_folder ?? null;
        item.semester = args.p_semester ?? course?.semester ?? item.semester;
        item.moved_by = userId;
        item.moved_at = at;
        const folderName = db.library_folders.find((folder) => folder.id === item.folder_id)?.name ?? null;
        db.library_activity.push({
          id: db.library_activity.length + 1,
          kind: args.p_kind,
          item_id: item.id,
          actor_id: userId,
          action: "moved",
          details: { from, to: { course: item.course_code, folder: folderName, semester: item.semester } },
          at,
        });
        return { data: { id: item.id, course_code: item.course_code, folder_id: item.folder_id, semester: item.semester, moved_by: userId, moved_at: at }, error: null };
      }
      case "get_orphan_users":
        return { data: [], error: null };
      case "repair_user":
        return { data: true, error: null };
      default:
        return { data: null, error: null };
    }
  }
}

let instance: DemoClient | null = null;

/** One shared instance, so every page sees the same in-memory rows and channels. */
export function getDemoClient(): SupabaseClient {
  if (!instance) instance = new DemoClient();
  return instance as unknown as SupabaseClient;
}
