import type { SupabaseClient, User } from "@supabase/supabase-js";
import { NextResponse } from "next/server";
import { parseRollNo } from "@/lib/rollno";
import { adminClient, clientIp, rateLimit, sameOrigin, serverConfigured } from "@/lib/server/supabase";

/*
 * POST /api/auth/signup  { email, password, name }
 *
 * Creates an account that waits for an admin's approval. Nothing from the browser is
 * trusted: the roll number, programme and batch come from the email address, the name is
 * replaced by the one on the department's roll list when there is one, and every field is
 * length-checked. Attempts are limited per network, in memory and (once migration 021 has
 * run) in the database, so the limit holds across server instances.
 */

const MAX_NAME = 80;
const MIN_PASSWORD = 8;
const MAX_PASSWORD = 72; // bcrypt ignores anything longer
const NO_STORE = { "Cache-Control": "no-store" };

const WINDOW_MS = 10 * 60 * 1000;
const MAX_ATTEMPTS = 5;
const attempts = new Map<string, number[]>();

function rateLimitedHere(ip: string) {
  const now = Date.now();
  const recent = (attempts.get(ip) ?? []).filter((time) => now - time < WINDOW_MS);
  recent.push(now);
  attempts.set(ip, recent);
  if (attempts.size > 5000) attempts.clear();
  return recent.length > MAX_ATTEMPTS;
}

function fail(status: number, error: string) {
  return NextResponse.json({ error }, { status, headers: NO_STORE });
}

/** The sign-in account for an address. Only reached for the rare account left without a profile. */
async function findAuthUser(admin: SupabaseClient, email: string): Promise<User | null> {
  for (let page = 1; page <= 50; page += 1) {
    const { data, error } = await admin.auth.admin.listUsers({ page, perPage: 1000 });
    if (error) return null;
    const match = data.users.find((user) => user.email?.toLowerCase() === email);
    if (match) return match;
    if (data.users.length < 1000) return null;
  }
  return null;
}

export async function POST(request: Request) {
  if (!serverConfigured()) return fail(503, "Sign-up is switched off in demo mode. Add your Supabase keys to .env.local to enable it.");
  if (!sameOrigin(request)) return fail(403, "This request has to come from ChemSAGE itself.");

  const ip = clientIp(request);
  if (rateLimitedHere(ip) || !(await rateLimit(`signup:${ip}`, MAX_ATTEMPTS, WINDOW_MS / 1000))) {
    return fail(429, "Too many sign-up attempts. Wait a few minutes and try again.");
  }

  const body = (await request.json().catch(() => null)) as { email?: unknown; password?: unknown; name?: unknown } | null;
  const email = typeof body?.email === "string" ? body.email.trim().toLowerCase() : "";
  const password = typeof body?.password === "string" ? body.password : "";
  const typedName = typeof body?.name === "string" ? body.name.trim().replace(/\s+/g, " ") : "";

  if (!/^[a-z0-9]+@smail\.iitm\.ac\.in$/.test(email)) return fail(403, "Only @smail.iitm.ac.in emails are allowed.");
  if (typedName.length < 2 || typedName.length > MAX_NAME || /[<>\u0000-\u001f]/.test(typedName)) return fail(400, "Enter your full name (up to 80 characters).");
  if (password.length < MIN_PASSWORD || password.length > MAX_PASSWORD) return fail(400, "Password must be 8 to 72 characters.");

  // The roll number comes from the address itself, never from the request body
  let roll: ReturnType<typeof parseRollNo>;
  try {
    roll = parseRollNo(email.split("@")[0]);
  } catch {
    return fail(400, "That email doesn't contain a valid Chemistry roll number (e.g. CY25B013).");
  }

  try {
    const admin = adminClient();

    // The department's roll list, when it has this person, is the source of their name and batch
    const { data: listed } = await admin.from("registered_rollnos").select("name, programme, batch_year").eq("roll_no", roll.roll_no).maybeSingle();
    const account = {
      name: (listed?.name as string | undefined) ?? typedName,
      programme: (listed?.programme as string | undefined) ?? roll.programme,
      batch_year: (listed?.batch_year as number | undefined) ?? roll.batch_year,
    };
    const metadata = { name: account.name, rollNo: roll.roll_no, programme: account.programme, batch_year: account.batch_year };

    const create = () => admin.auth.admin.createUser({ email, password, email_confirm: true, user_metadata: metadata });
    let created = await create();
    let again = false;

    if (created.error) {
      const taken = created.error.code === "email_exists" || /already (been )?registered|already exists/i.test(created.error.message);
      if (!taken) {
        console.error("[signup] account creation failed:", created.error.message);
        return fail(400, "The account could not be created. Check the details and try again.");
      }
      const { data: profile } = await admin.from("profiles").select("id, status").eq("email", email).maybeSingle();
      if (profile) {
        return fail(409, profile.status === "pending" ? "Your account is already created and waiting for admin approval. Sign in instead." : "This email is already registered. Sign in instead.");
      }
      // A sign-in account with no profile (an earlier attempt that half-finished): start it over
      const leftover = await findAuthUser(admin, email);
      if (!leftover) return fail(409, "This email is already registered. Sign in instead.");
      const { data: owned } = await admin.from("profiles").select("id").eq("id", leftover.id).maybeSingle();
      if (owned) return fail(409, "This email is already registered. Sign in instead.");
      await admin.auth.admin.deleteUser(leftover.id);
      created = await create();
      again = true;
      if (created.error) {
        console.error("[signup] account re-creation failed:", created.error.message);
        return fail(400, "The account could not be created. Try again in a moment.");
      }
    }

    const userId = created.data.user!.id;
    const { error: profileError } = await admin.from("profiles").insert({
      id: userId,
      roll_no: roll.roll_no,
      name: account.name,
      programme: account.programme,
      batch_year: account.batch_year,
      // Every sign-up waits for an admin, on the roll list or not
      status: "pending",
      role: "student",
      email,
    });

    if (profileError) {
      // Take the sign-in account back out, so the address can be used again
      const { error: undoError } = await admin.auth.admin.deleteUser(userId);
      if (undoError) console.error(`[signup] account ${userId} has no profile and could not be removed:`, undoError.message);
      const duplicate = profileError.code === "23505";
      if (!duplicate) console.error("[signup] profile creation failed:", profileError.message);
      return fail(duplicate ? 409 : 400, duplicate ? "This roll number is already registered. Sign in instead." : "The account could not be created. Try again in a moment.");
    }

    // The audit log and the admins' notifications are best-effort: the account exists either way
    try {
      await admin.from("admin_audit_logs").insert({
        action_type: again ? "Signup (Re-request)" : "Signup (Pending Approval)",
        target_type: "Profile",
        target_id: userId,
        details: { roll_no: roll.roll_no, email, on_roll_list: Boolean(listed) },
      });
      const { data: admins } = await admin.from("profiles").select("id").eq("role", "admin").eq("status", "active");
      if (admins?.length) {
        await admin.from("notifications").insert(
          admins.map((person) => ({
            user_id: person.id,
            type: "Admin",
            title: "New sign-up",
            message: `${account.name} (${roll.roll_no}) is waiting for approval.`,
            link: "/admin?tab=approvals",
          })),
        );
      }
    } catch {
      // Nothing to do: admins still see the request under Approvals.
    }

    return NextResponse.json({ success: true }, { headers: NO_STORE });
  } catch (caught) {
    // Internal details stay in the server log, not in the response
    console.error("[signup] unexpected error:", caught);
    return fail(500, "Something went wrong creating your account. Try again in a moment.");
  }
}
