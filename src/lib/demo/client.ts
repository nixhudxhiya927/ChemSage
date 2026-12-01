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

const SESSION_KEY = "chemsage-demo-signed-in";

type Result<T = unknown> = { data: T; error: { message: string; code?: string } | null; count?: number | null };
type Predicate = (row: DemoRow) => boolean;

/* ─── Schema knowledge the query builder needs ───────────────────────────── */

/** Tables whose primary key is not a single `id` column. */
const COMPOSITE_KEYS: Record<string, string[]> = {
  room_members: ["room_id", "user_id"],
  registered_rollnos: ["roll_no"],
};

/** Columns that point at profiles, tried in order when an embed doesn't name its foreign key. */
const PROFILE_FKS = ["user_id", "uploaded_by", "created_by", "sender_id", "changed_by", "admin_id"];

/** Rows removed together with their parent. */
const CASCADES: Record<string, Array<{ table: string; fk: string }>> = {
  rooms: [{ table: "messages", fk: "room_id" }, { table: "room_members", fk: "room_id" }],
  resources: [{ table: "comments", fk: "resource_id" }, { table: "stars", fk: "resource_id" }, { table: "resource_versions", fk: "resource_id" }],
  exam_papers: [{ table: "comments", fk: "paper_id" }, { table: "stars", fk: "paper_id" }],
};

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
    case "like": return likeToRegExp(String(expected), "").test(String(actual ?? ""));
    case "ilike": return likeToRegExp(String(expected), "i").test(String(actual ?? ""));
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
      if (row.created_at === undefined) row.created_at = new Date().toISOString();

      const existing = this.rows.find((candidate) => this.keyOf(candidate) === this.keyOf(row));
      if (existing) {
        if (this.operation === "upsert") {
          const previous = { ...existing };
          Object.assign(existing, values);
          this.client.emit(this.table, "UPDATE", existing, previous);
          inserted.push(existing);
          continue;
        }
        return { data: null, error: { message: `duplicate key value violates unique constraint on "${this.table}"`, code: "23505" } };
      }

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
        this.client.db[cascade.table] = (this.client.db[cascade.table] ?? []).filter((child) => child[cascade.fk] !== row.id);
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

      // Reverse count, e.g. rooms → room_members(count)
      if (isTable && inner.trim() === "count") {
        const fk = `${this.table.replace(/s$/, "")}_id`;
        output[name] = [{ count: this.client.db[target].filter((child) => child[fk] === row.id).length }];
        continue;
      }

      // Many-to-one, e.g. messages → sender:profiles!sender_id(name); `admin:admin_id(name)` names only the column
      const relatedTable = isTable ? target : "profiles";
      const fk = explicitFk ?? (isTable ? this.guessForeignKey(row, target) : target);
      const related = (this.client.db[relatedTable] ?? []).find((candidate) => candidate.id === row[fk]);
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
    return `${target.replace(/s$/, "")}_id`;
  }
}

/* ─── Client ─────────────────────────────────────────────────────────────── */

class DemoClient {
  db: DemoDatabase = createDemoDatabase();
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
    signOut: async () => {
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

  /* RPCs used by the admin, profile and library pages */
  async rpc(name: string, args: Record<string, unknown> = {}): Promise<Result> {
    const { db } = this;
    const sum = (rows: DemoRow[], column: string) => rows.reduce((total, row) => total + (Number(row[column]) || 0), 0);

    switch (name) {
      case "get_admin_stats": {
        const active = db.profiles.filter((profile) => profile.status === "active");
        return {
          data: {
            active_users: active.length,
            active_students: active.filter((profile) => profile.role === "student").length,
            pending_users: db.profiles.filter((profile) => profile.status === "pending").length,
            total_resources: db.resources.length,
            total_papers: db.exam_papers.length,
            total_rooms: db.rooms.filter((room) => room.is_public).length,
            total_storage_bytes: sum(db.resources, "file_size") + sum(db.exam_papers, "file_size"),
          },
          error: null,
        };
      }
      case "get_profile_analytics": {
        const userId = args.p_user_id;
        const uploads = db.resources.filter((resource) => resource.uploaded_by === userId);
        return {
          data: {
            resources_uploaded: uploads.length,
            total_downloads: sum(uploads, "download_count"),
            bookmarks: db.stars.filter((star) => star.user_id === userId).length,
            circles_joined: db.room_members.filter((member) => member.user_id === userId && db.rooms.some((room) => room.id === member.room_id && room.is_public && room.id !== "global")).length,
            activity_count: db.activity_feed.filter((item) => item.user_id === userId).length,
          },
          error: null,
        };
      }
      case "increment_download_count": {
        const row = (db[String(args.p_table)] ?? []).find((candidate) => candidate.id === args.p_id);
        if (!row) return { data: null, error: null };
        row.download_count = (Number(row.download_count) || 0) + 1;
        return { data: row.download_count, error: null };
      }
      case "admin_update_user_status":
      case "admin_update_user_role": {
        const profile = db.profiles.find((candidate) => candidate.id === args.target_user_id);
        if (profile) {
          if (args.new_status !== undefined) profile.status = args.new_status;
          if (args.new_role !== undefined) profile.role = args.new_role;
        }
        return { data: null, error: null };
      }
      case "get_orphan_users":
        return { data: [], error: null };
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
