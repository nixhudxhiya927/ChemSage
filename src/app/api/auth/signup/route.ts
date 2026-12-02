import { createClient } from "@supabase/supabase-js";
import { NextResponse } from "next/server";
import { isSupabaseConfigured } from "@/lib/env";
import { parseRollNo } from "@/lib/rollno";

/*
 * Never trust the browser: the roll number, programme and batch are derived
 * here from the email address, and every field is length-checked.
 */
const MAX_NAME = 80;
const MIN_PASSWORD = 8;
const MAX_PASSWORD = 72; // bcrypt ignores anything longer

/* Best-effort throttle: 5 attempts per IP per 10 minutes, per server instance. */
const WINDOW_MS = 10 * 60 * 1000;
const MAX_ATTEMPTS = 5;
const attempts = new Map<string, number[]>();

function rateLimited(ip: string) {
  const now = Date.now();
  const recent = (attempts.get(ip) ?? []).filter((t) => now - t < WINDOW_MS);
  recent.push(now);
  attempts.set(ip, recent);
  if (attempts.size > 5000) attempts.clear();
  return recent.length > MAX_ATTEMPTS;
}

// eslint-disable-next-line @typescript-eslint/no-explicit-any
async function findAuthUserByEmail(admin: any, email: string) {
  // listUsers is paginated; walk the pages instead of only checking the first 50
  for (let page = 1; page <= 50; page += 1) {
    const { data, error } = await admin.auth.admin.listUsers({ page, perPage: 1000 });
    if (error) return null;
    // eslint-disable-next-line @typescript-eslint/no-explicit-any
    const match = data?.users?.find((u: any) => u.email?.toLowerCase() === email);
    if (match) return match;
    if (!data?.users || data.users.length < 1000) return null;
  }
  return null;
}

export async function POST(request: Request) {
  if (!isSupabaseConfigured() || !process.env.SUPABASE_SERVICE_ROLE_KEY) {
    return NextResponse.json(
      { error: "Sign-up is switched off in demo mode. Add your Supabase keys to .env.local to enable it." },
      { status: 503 },
    );
  }

  try {
    const supabaseAdmin = createClient(
      process.env.NEXT_PUBLIC_SUPABASE_URL!,
      process.env.SUPABASE_SERVICE_ROLE_KEY!
    );

    const ip = request.headers.get("x-forwarded-for")?.split(",")[0]?.trim() || "unknown";
    if (rateLimited(ip)) {
      return NextResponse.json({ error: "Too many sign-up attempts. Wait a few minutes and try again." }, { status: 429 });
    }

    const body = await request.json().catch(() => null);
    if (!body || typeof body !== "object") {
      return NextResponse.json({ error: "Invalid request." }, { status: 400 });
    }

    const email = typeof body.email === "string" ? body.email.trim().toLowerCase() : "";
    const password = typeof body.password === "string" ? body.password : "";
    const name = typeof body.name === "string" ? body.name.trim().replace(/\s+/g, " ") : "";

    if (!/^[a-z0-9]+@smail\.iitm\.ac\.in$/.test(email)) {
      return NextResponse.json({ error: "Only @smail.iitm.ac.in emails are allowed." }, { status: 403 });
    }
    if (!name || name.length > MAX_NAME || /[<>]/.test(name)) {
      return NextResponse.json({ error: "Enter your full name (up to 80 characters)." }, { status: 400 });
    }
    if (password.length < MIN_PASSWORD || password.length > MAX_PASSWORD) {
      return NextResponse.json({ error: "Password must be 8 to 72 characters." }, { status: 400 });
    }

    // The roll number comes from the address itself, never from the request body
    let parsedRoll: ReturnType<typeof parseRollNo>;
    try {
      parsedRoll = parseRollNo(email.split("@")[0]);
    } catch {
      return NextResponse.json({ error: "That email doesn't contain a valid Chemistry roll number (e.g. CY25B013)." }, { status: 400 });
    }
    const rollNo = parsedRoll.roll_no;
    const programme = parsedRoll.programme;
    const batch_year = parsedRoll.batch_year;

    // 0. Check if roll number is in registered whitelist
    const { data: registered, error: rollError } = await supabaseAdmin
      .from('registered_rollnos')
      .select('name, programme, batch_year')
      .eq('roll_no', rollNo)
      .single();

    const isApproved = !rollError && registered;
    // All signups require admin approval — whitelist only used for data integrity
    const initialStatus = 'pending';

    const finalName = isApproved ? registered.name : name;
    const finalProgramme = isApproved ? registered.programme : programme;
    const finalBatchYear = isApproved ? registered.batch_year : batch_year;

    // 1. Check if user already exists in auth.users BEFORE attempting creation
    const existingUser = await findAuthUserByEmail(supabaseAdmin, email);

    if (existingUser) {
      // User already exists in auth.users — check if they have a profile
      const { data: existingProfile } = await supabaseAdmin
        .from('profiles')
        .select('id, status')
        .eq('id', existingUser.id)
        .single();

      if (existingProfile) {
        // Both auth.users AND profile exist — user is already fully registered
        if (existingProfile.status === 'pending') {
          return NextResponse.json({
            error: "Your account is already created and waiting for admin approval. Please sign in instead."
          }, { status: 409 });
        }
        return NextResponse.json({
          error: "This email is already registered. Please sign in instead."
        }, { status: 409 });
      }

      // ORPHAN: auth.users exists but profile is missing — repair it
      const meta = existingUser.user_metadata || {};
      const rName = meta.name || finalName;
      const rRoll = meta.rollNo || rollNo;
      const rProg = meta.programme || finalProgramme;
      const rBatch = meta.batch_year || finalBatchYear;

      // Update password if user is re-signing up (they may have forgotten it)
      await supabaseAdmin.auth.admin.updateUserById(existingUser.id, {
        password,
        email_confirm: true,
        user_metadata: {
          name: rName,
          rollNo: rRoll,
          programme: rProg,
          batch_year: rBatch
        }
      });

      const { error: repairError } = await supabaseAdmin.from('profiles').insert({
        id: existingUser.id,
        roll_no: rRoll,
        name: rName,
        programme: rProg,
        batch_year: parseInt(String(rBatch)) || 2024,
        status: initialStatus,
        role: 'student',
        email
      });

      if (repairError) {
        console.error('[REPAIR] Failed to recreate profile:', repairError);
        return NextResponse.json({ error: "Failed to repair account. Contact admin." }, { status: 500 });
      }

      // Log the re-signup
      try {
        await supabaseAdmin.from('admin_audit_logs').insert({
          action_type: 'Signup (Re-request after rejection)',
          target_type: 'Profile',
          target_id: existingUser.id,
          details: { roll_no: rRoll, email, reason: "User re-signed up after previous rejection or orphaned profile" }
        });

        // Notify admins about the new pending request
        const { data: admins } = await supabaseAdmin.from('profiles').select('id').eq('role', 'admin');
        if (admins && admins.length > 0) {
          const notifications = admins.map(admin => ({
            user_id: admin.id,
            title: "New Student Signup (Re-request)",
            type: 'Admin',
            message: `Re-signup request pending approval: ${rName} (${rRoll})`,
          }));
          await supabaseAdmin.from('notifications').insert(notifications);
        }
      } catch {}

      return NextResponse.json({ success: true, userId: existingUser.id });
    }

    // 2. No existing user — create fresh
    const { data: authData, error: signUpError } = await supabaseAdmin.auth.admin.createUser({
      email,
      password,
      email_confirm: true,
      user_metadata: {
        name: finalName,
        rollNo,
        programme: finalProgramme,
        batch_year: finalBatchYear
      }
    });

    if (signUpError) {
      console.error('[SIGNUP] Auth creation failed:', signUpError.message);
      return NextResponse.json({ error: signUpError.message }, { status: 400 });
    }

    const userId = authData.user.id;

    // 3. Create profile
    const { error: profileError } = await supabaseAdmin.from('profiles').insert({
      id: userId,
      roll_no: rollNo,
      name: finalName,
      programme: finalProgramme,
      batch_year: finalBatchYear,
      status: initialStatus,
      role: 'student',
      email
    });

    if (profileError) {
      // Rollback: delete the auth user if profile creation fails
      const { error: deleteError } = await supabaseAdmin.auth.admin.deleteUser(userId);
      if (deleteError) {
        console.error(`[CRITICAL] Orphan created: auth.users ${userId} has no profile. Rollback failed:`, deleteError);
      }
      return NextResponse.json({ error: profileError.message }, { status: 400 });
    }

    // 4. Log and notify admins
    try {
      await supabaseAdmin.from('admin_audit_logs').insert({
        action_type: 'Signup (Pending Approval)',
        target_type: 'Profile',
        target_id: userId,
        details: { roll_no: rollNo, email, in_whitelist: isApproved }
      });

      // Notify all admins about new pending signup
      const { data: admins } = await supabaseAdmin.from('profiles').select('id').eq('role', 'admin');
      if (admins && admins.length > 0) {
        const notifications = admins.map(admin => ({
          user_id: admin.id,
          title: "New Student Signup",
          type: 'Admin',
          message: `New signup request pending approval: ${finalName} (${rollNo})`,
        }));
        await supabaseAdmin.from('notifications').insert(notifications);
      }
    } catch {}

    return NextResponse.json({ success: true, userId });
  } catch (err) {
    const error = err as Error;
    console.error('[SIGNUP] Unexpected error:', error);
    // Internal details stay in the server log, not in the response
    return NextResponse.json({ error: "Something went wrong creating your account. Try again in a moment." }, { status: 500 });
  }
}
