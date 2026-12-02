/**
 * Sample data for demo mode (the app running without Supabase credentials).
 * Everything here is fictional. Timestamps are generated relative to "now" so
 * the workspace always looks lived-in, and the timetable always has classes
 * on whatever day you open it.
 */

export type DemoRow = Record<string, unknown>;
export type DemoDatabase = Record<string, DemoRow[]>;

export const DEMO_USER_ID = "u-demo";

const MIN = 60_000;
const HOUR = 60 * MIN;
const DAY = 24 * HOUR;

const ago = (ms: number) => new Date(Date.now() - ms).toISOString();
/** A local calendar date (not UTC), so "due today" stays today between midnight and 5:30 IST. */
const inDays = (days: number) => {
  const d = new Date(Date.now() + days * DAY);
  return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, "0")}-${String(d.getDate()).padStart(2, "0")}`;
};

/** Tiny inline document so "open file" works offline. */
const sampleFile = (title: string) => `/demo-file.html#${encodeURIComponent(title)}`;

const PDF = "application/pdf";
const MB = 1024 * 1024;

export function createDemoDatabase(): DemoDatabase {
  const profiles: DemoRow[] = [
    {
      id: DEMO_USER_ID, roll_no: "CY25B013", name: "Aravind Krishnan", programme: "BS", batch_year: 2025,
      status: "active", role: "admin", created_at: ago(120 * DAY),
      bio: "Second-semester BS Chemistry. Usually found in the organic lab or the CRC reading room.",
      academic_interests: ["Organic synthesis", "Spectroscopy"], preferred_subjects: ["Organic Chemistry", "Physical Chemistry"],
      last_active: ago(2 * MIN), reputation_score: 128,
    },
    { id: "u-meera", roll_no: "CY25B021", name: "Meera Subramanian", programme: "BS", batch_year: 2025, status: "active", role: "student", created_at: ago(118 * DAY), last_active: ago(6 * MIN), reputation_score: 204 },
    { id: "u-rohan", roll_no: "CY25B034", name: "Rohan Deshpande", programme: "BS", batch_year: 2025, status: "active", role: "student", created_at: ago(117 * DAY), last_active: ago(3 * HOUR), reputation_score: 77 },
    { id: "u-ananya", roll_no: "CY24B008", name: "Ananya Iyer", programme: "BS", batch_year: 2024, status: "active", role: "student", created_at: ago(400 * DAY), last_active: ago(40 * MIN), reputation_score: 312 },
    { id: "u-karthik", roll_no: "CY24S017", name: "Karthik Raman", programme: "MSc", batch_year: 2024, status: "active", role: "student", created_at: ago(390 * DAY), last_active: ago(1 * DAY), reputation_score: 156 },
    { id: "u-fatima", roll_no: "CY23D004", name: "Fatima Sheikh", programme: "PhD", batch_year: 2023, status: "active", role: "student", created_at: ago(700 * DAY), last_active: ago(5 * HOUR), reputation_score: 241 },
    { id: "u-dev", roll_no: "CY25B047", name: "Dev Malhotra", programme: "BS", batch_year: 2025, status: "pending", role: "student", created_at: ago(9 * HOUR) },
    { id: "u-sneha", roll_no: "CY25S006", name: "Sneha Pillai", programme: "MSc", batch_year: 2025, status: "pending", role: "student", created_at: ago(2 * DAY) },
  ];

  const registered_rollnos: DemoRow[] = profiles.map((p) => ({
    roll_no: p.roll_no, name: p.name, programme: p.programme, batch_year: p.batch_year, imported_at: ago(130 * DAY),
  }));

  const folders: DemoRow[] = [
    { id: "f-lab", name: "Lab Manuals", parent_id: null, created_by: DEMO_USER_ID, created_at: ago(90 * DAY), type: "general", semester: null },
    { id: "f-ref", name: "Reference Tables", parent_id: null, created_by: "u-ananya", created_at: ago(200 * DAY), type: "general", semester: null },
    { id: "f-s2-org", name: "Organic Chemistry I", parent_id: null, created_by: "u-meera", created_at: ago(60 * DAY), type: "general", semester: "2" },
    { id: "f-s2-phy", name: "Thermodynamics", parent_id: null, created_by: "u-rohan", created_at: ago(58 * DAY), type: "general", semester: "2" },
    { id: "f-pp-cy1010", name: "CY1010 Papers", parent_id: null, created_by: "u-ananya", created_at: ago(300 * DAY), type: "past_papers", semester: "1", subject: "Inorganic Chemistry" },
    { id: "f-pp-cy1020", name: "CY1020 Papers", parent_id: null, created_by: "u-ananya", created_at: ago(280 * DAY), type: "past_papers", semester: "2", subject: "Organic Chemistry" },
  ];

  const resource = (
    id: string, title: string, category: string, by: string, when: number, extra: DemoRow = {},
  ): DemoRow => ({
    id, title, category, file_url: sampleFile(title), file_type: PDF, file_size: 1.2 * MB,
    uploaded_by: by, created_at: ago(when), updated_at: ago(when), version: "1.0", status: "active",
    folder_id: null, tags: [], download_count: 0, ...extra,
  });

  const resources: DemoRow[] = [
    resource("r-aldol", "Aldol condensation, mechanism notes", "Notes", "u-meera", 50 * MIN, { subject: "Organic Chemistry", semester: "2", course_code: "CY1020", file_size: 2.4 * MB, download_count: 41, version: "1.2", tags: ["mechanisms", "carbonyl"], description: "Step-by-step enolate formation, with the crossed-aldol cases from Tuesday's lecture." }),
    resource("r-lab-manual", "CY1021 Lab manual, quantitative analysis", "Faculty Material", "u-ananya", 3 * DAY, { subject: "Analytical Chemistry", semester: "2", course_code: "CY1021", file_size: 6.8 * MB, download_count: 132, folder_id: "f-lab", tags: ["lab", "titration"] }),
    resource("r-thermo", "Thermodynamics problem set 4 (solved)", "Assignments", "u-rohan", 26 * HOUR, { subject: "Physical Chemistry", semester: "2", course_code: "CY1030", file_size: 0.9 * MB, download_count: 58, tags: ["entropy", "gibbs"] }),
    resource("r-nmr", "¹H NMR chemical shift cheat sheet", "References", "u-fatima", 6 * DAY, { subject: "Spectroscopy", semester: "3", course_code: "CY2010", file_size: 0.4 * MB, download_count: 207, folder_id: "f-ref", tags: ["nmr", "tables"] }),
    resource("r-solid", "Solid state, unit cells and packing", "Notes", DEMO_USER_ID, 4 * DAY, { subject: "Inorganic Chemistry", semester: "1", course_code: "CY1010", file_size: 3.1 * MB, download_count: 64, tags: ["crystals"] }),
    resource("r-clayden", "Clayden ch. 26, reading guide", "Books", "u-karthik", 12 * DAY, { subject: "Organic Chemistry", semester: "2", course_code: "CY1020", file_size: 1.6 * MB, download_count: 29 }),
    resource("r-kinetics", "Chemical kinetics lab report (sample)", "Lab Reports", "u-meera", 9 * DAY, { subject: "Physical Chemistry", semester: "2", course_code: "CY1031", file_size: 2.2 * MB, download_count: 73, tags: ["lab", "rate law"] }),
    resource("r-point", "Point group flowchart", "References", "u-ananya", 20 * DAY, { subject: "Inorganic Chemistry", semester: "3", course_code: "CY2020", file_size: 0.3 * MB, download_count: 188, folder_id: "f-ref" }),
    resource("r-sn", "SN1 vs SN2, comparison table", "Notes", DEMO_USER_ID, 15 * DAY, { subject: "Organic Chemistry", semester: "2", course_code: "CY1020", file_size: 0.5 * MB, download_count: 96, folder_id: "f-s2-org" }),
    resource("r-carnot", "Carnot cycle derivation", "Notes", "u-rohan", 17 * DAY, { subject: "Physical Chemistry", semester: "2", course_code: "CY1030", file_size: 1.1 * MB, download_count: 37, folder_id: "f-s2-phy" }),
  ];

  const paper = (id: string, subject: string, code: string, type: string, year: number, sem: string, by: string, faculty: string, downloads: number): DemoRow => ({
    id, subject, course_code: code, exam_type: type, year, semester: sem, faculty,
    file_url: sampleFile(`${code} ${type} ${year}`), file_size: 0.8 * MB, uploaded_by: by,
    created_at: ago((2026 - year) * 200 * DAY + 10 * DAY), updated_at: ago(10 * DAY),
    download_count: downloads, version: "1.0", status: "active", folder_id: null,
  });

  const exam_papers: DemoRow[] = [
    paper("p-1", "Organic Chemistry", "CY1020", "End Sem", 2025, "2", "u-ananya", "Instructor A", 164),
    paper("p-2", "Organic Chemistry", "CY1020", "Mid Sem", 2025, "2", "u-ananya", "Instructor A", 121),
    paper("p-3", "Inorganic Chemistry", "CY1010", "End Sem", 2025, "1", "u-karthik", "Instructor B", 143),
    paper("p-4", "Inorganic Chemistry", "CY1010", "Quiz", 2025, "1", "u-meera", "Instructor B", 88),
    paper("p-5", "Physical Chemistry", "CY1030", "Mid Sem", 2024, "2", "u-fatima", "Instructor C", 97),
    paper("p-6", "Physical Chemistry", "CY1030", "End Sem", 2024, "2", "u-fatima", "Instructor C", 110),
    paper("p-7", "Analytical Chemistry", "CY1021", "Lab Exam", 2025, "2", "u-ananya", "Instructor D", 59),
    paper("p-8", "Spectroscopy", "CY2010", "Quiz", 2024, "3", "u-karthik", "Instructor E", 72),
  ];

  // Every weekday gets classes, so "today" is never empty in the demo.
  const klass = (id: string, subject: string, type: string, room: string, day: string, start: string, end: string): DemoRow => ({
    id, user_id: DEMO_USER_ID, subject, type, room_no: room, day_of_week: day, start_time: start, end_time: end, created_at: ago(40 * DAY),
  });

  const schedule: DemoRow[] = [
    klass("s-1", "CY1010 Inorganic Chemistry", "Lecture", "CRC 102", "Monday", "09:00", "09:50"),
    klass("s-2", "CY1030 Thermodynamics", "Lecture", "CRC 204", "Monday", "11:00", "11:50"),
    klass("s-3", "CY1021 Analytical Lab", "Lab", "Lab B", "Monday", "14:00", "16:50"),
    klass("s-4", "CY1020 Organic Chemistry", "Lecture", "CRC 101", "Tuesday", "10:00", "10:50"),
    klass("s-5", "MA1102 Calculus", "Tutorial", "CRC 305", "Tuesday", "13:00", "13:50"),
    klass("s-6", "CY1010 Inorganic Chemistry", "Lecture", "CRC 102", "Wednesday", "09:00", "09:50"),
    klass("s-7", "CY1031 Physical Lab", "Lab", "Lab D", "Wednesday", "14:00", "16:50"),
    klass("s-8", "CY1020 Organic Chemistry", "Lecture", "CRC 101", "Thursday", "10:00", "10:50"),
    klass("s-9", "CY1030 Thermodynamics", "Tutorial", "CRC 204", "Thursday", "15:00", "15:50"),
    klass("s-10", "CY1010 Inorganic Chemistry", "Lecture", "CRC 102", "Friday", "09:00", "09:50"),
    klass("s-11", "CY1020 Organic Chemistry", "Tutorial", "CRC 101", "Friday", "12:00", "12:50"),
    klass("s-12", "Organic problem session", "Tutorial", "CRC reading room", "Saturday", "10:30", "12:00"),
    klass("s-13", "Lab report writing block", "Tutorial", "Hostel common room", "Sunday", "17:00", "18:30"),
    // A classmate's entry (an extra Saturday lecture) on the shared timetable
    { ...klass("s-m1", "CY1020 Organic Chemistry", "Lecture", "CRC 101", "Saturday", "09:00", "09:50"), user_id: "u-meera" },
  ];

  const tasks: DemoRow[] = [
    { id: "t-1", user_id: DEMO_USER_ID, title: "CY1021 lab report, error analysis", notes: "Propagate burette and balance uncertainty; plot residuals.", priority: "High", status: "In Progress", due_date: inDays(0), created_at: ago(3 * DAY) },
    { id: "t-2", user_id: DEMO_USER_ID, title: "Quiz 1 prep, solid state", notes: "Packing fractions, Bragg's law problems 1 to 12.", priority: "High", status: "Pending", due_date: inDays(3), created_at: ago(2 * DAY) },
    { id: "t-3", user_id: DEMO_USER_ID, title: "Thermodynamics problem set 5", notes: "", priority: "Medium", status: "Pending", due_date: inDays(6), created_at: ago(30 * HOUR) },
    { id: "t-4", user_id: DEMO_USER_ID, title: "Read Clayden ch. 26", notes: "Enolate alkylation, sections 1 to 4.", priority: "Low", status: "Pending", due_date: null, created_at: ago(5 * DAY) },
    { id: "t-5", user_id: DEMO_USER_ID, title: "Submit prelab for kinetics", notes: "", priority: "Medium", status: "Completed", due_date: inDays(-2), created_at: ago(8 * DAY) },
    { id: "t-6", user_id: DEMO_USER_ID, title: "Upload solid state notes to Vault", notes: "", priority: "Low", status: "Completed", due_date: inDays(-4), created_at: ago(9 * DAY) },
  ];

  const dm = (a: string, b: string) => [a, b].sort().join("-");
  const dmMeera = dm(DEMO_USER_ID, "u-meera");
  const dmAnanya = dm(DEMO_USER_ID, "u-ananya");

  const rooms: DemoRow[] = [
    { id: "global", name: "Global Hub", description: "Department-wide channel", created_by: "u-ananya", is_public: true, created_at: ago(500 * DAY) },
    { id: "cy1020-organic", name: "CY1020 Organic", description: null, location: "Organic Chemistry", contact_info: "Mechanisms, named reactions and the weekly problem sheet.", created_by: "u-meera", is_public: true, created_at: ago(70 * DAY) },
    { id: "thermo-doubts", name: "Thermo Doubts", description: null, location: "Physical Chemistry", contact_info: "Stuck on a derivation? Post the step you can't justify.", created_by: "u-rohan", is_public: true, created_at: ago(45 * DAY) },
    { id: "lab-partners", name: "Lab Partners, Batch 25", description: null, location: "Labs", contact_info: "Swap slots, share readings, compare error analysis.", created_by: DEMO_USER_ID, is_public: true, created_at: ago(30 * DAY) },
    { id: "spectroscopy-club", name: "Spectroscopy Club", description: null, location: "Spectroscopy", contact_info: "One unknown spectrum every Friday. Solve it before Monday.", created_by: "u-fatima", is_public: true, created_at: ago(12 * DAY) },
    { id: "jam-prep", name: "JAM & GATE Prep", description: null, location: "Exams", contact_info: "Previous-year questions and a shared revision calendar.", created_by: "u-karthik", is_public: true, created_at: ago(5 * DAY) },
    { id: dmMeera, name: `DM_${dmMeera}`, description: null, created_by: DEMO_USER_ID, is_public: false, created_at: ago(20 * DAY) },
    { id: dmAnanya, name: `DM_${dmAnanya}`, description: null, created_by: "u-ananya", is_public: false, created_at: ago(14 * DAY) },
  ];

  const member = (room_id: string, user_id: string, extra: DemoRow = {}): DemoRow => ({
    room_id, user_id, joined_at: ago(20 * DAY), last_read_at: ago(10 * MIN), is_favorite: false, ...extra,
  });

  const room_members: DemoRow[] = [
    member("global", DEMO_USER_ID), member("global", "u-meera"), member("global", "u-rohan"), member("global", "u-ananya"), member("global", "u-karthik"), member("global", "u-fatima"),
    member("cy1020-organic", DEMO_USER_ID), member("cy1020-organic", "u-meera"), member("cy1020-organic", "u-rohan"), member("cy1020-organic", "u-ananya"),
    member("lab-partners", DEMO_USER_ID), member("lab-partners", "u-meera"), member("lab-partners", "u-rohan"),
    member("thermo-doubts", "u-rohan"), member("thermo-doubts", "u-meera"), member("thermo-doubts", "u-karthik"), member("thermo-doubts", "u-fatima"), member("thermo-doubts", "u-ananya"),
    member("spectroscopy-club", "u-fatima"), member("spectroscopy-club", "u-karthik"), member("spectroscopy-club", "u-ananya"),
    member("jam-prep", "u-karthik"), member("jam-prep", "u-ananya"),
    member(dmMeera, DEMO_USER_ID, { is_favorite: true, last_read_at: ago(30 * MIN) }), member(dmMeera, "u-meera"),
    member(dmAnanya, DEMO_USER_ID, { last_read_at: ago(1 * DAY) }), member(dmAnanya, "u-ananya"),
  ];

  let seq = 0;
  const msg = (room_id: string, sender_id: string, content: string, when: number, extra: DemoRow = {}): DemoRow => ({
    id: `m-${(seq += 1)}`, room_id, sender_id, content, is_anon: false, is_pinned: false, is_edited: false, created_at: ago(when), ...extra,
  });

  const messages: DemoRow[] = [
    msg("global", "u-ananya", "Reminder: the department seminar moved to **CRC 101**, 4 pm Friday.", 2 * DAY),
    msg("global", "u-karthik", "Is the library open during the quiz week?", 26 * HOUR),
    msg("global", "u-fatima", "Yes, extended hours till 2 am from Monday.", 25 * HOUR),
    msg("global", "u-rohan", "Anyone have the derivation of $\\Delta G = \\Delta H - T\\Delta S$ from the Clausius inequality?", 5 * HOUR),
    msg("global", "u-meera", "Start from $dS \\geq \\dfrac{\\delta q}{T}$ at constant $T, p$; full steps are in the Thermodynamics folder in the Vault.", 4.8 * HOUR),
    msg("global", DEMO_USER_ID, "Thanks, found it. Uploading my solid state notes tonight too.", 4.5 * HOUR),

    msg("cy1020-organic", "u-meera", "Does anyone have the mechanism for the aldol condensation lab?", 3 * HOUR),
    msg("cy1020-organic", "u-rohan", "Is it base-catalysed in our procedure, or acid?", 2.9 * HOUR),
    msg("cy1020-organic", "u-ananya", "Base. NaOH in ethanol, the enolate attacks the second carbonyl, then E1cB dehydration.", 2.7 * HOUR),
    msg("cy1020-organic", "u-meera", "Just uploaded a worked version to the Vault, under Organic Chemistry I.", 49 * MIN),
    msg("cy1020-organic", DEMO_USER_ID, "Perfect timing, thank you!", 48 * MIN),

    msg("lab-partners", "u-rohan", "My titre values: 24.30, 24.35, 24.30 mL. Concordant enough?", 20 * HOUR),
    msg("lab-partners", "u-meera", "Yes, within 0.05 mL. Use the mean of all three.", 19.5 * HOUR),

    msg(dmMeera, "u-meera", "Hey! Are you done with the error analysis section?", 2 * HOUR),
    msg(dmMeera, DEMO_USER_ID, "Halfway. Stuck on propagating the burette uncertainty.", 1.9 * HOUR),
    msg(dmMeera, "u-meera", "For a difference of two readings it's $\\sqrt{2}\\,\\times 0.05$ mL. Then relative errors add in quadrature.", 1.8 * HOUR),
    msg(dmMeera, DEMO_USER_ID, "That's the bit I was missing. Thanks!", 1.7 * HOUR),
    msg(dmMeera, "u-meera", "Sending you my spreadsheet in a minute.", 12 * MIN),
    msg(dmMeera, "u-meera", "Also, CRC reading room at 6 for the organic problem sheet?", 8 * MIN),

    msg(dmAnanya, "u-ananya", "The 2025 end-sem paper for CY1020 is up in Past Papers now.", 2 * DAY),
    msg(dmAnanya, DEMO_USER_ID, "Brilliant, thank you. Were the solutions released?", 47 * HOUR),
  ];

  const notifications: DemoRow[] = [
    { id: "n-1", user_id: DEMO_USER_ID, type: "Messages", title: "New message", message: "Meera Subramanian: CRC reading room at 6 for the organic problem sheet?", is_read: false, created_at: ago(8 * MIN), link: "/hub/u-meera" },
    { id: "n-2", user_id: DEMO_USER_ID, type: "Resources", title: "New upload", message: "Meera uploaded “Aldol condensation, mechanism notes” to the Vault.", is_read: false, created_at: ago(50 * MIN), link: "/vault" },
    { id: "n-3", user_id: DEMO_USER_ID, type: "Tasks", title: "Due today", message: "CY1021 lab report, error analysis is due today.", is_read: false, created_at: ago(3 * HOUR), link: "/tasks" },
    { id: "n-4", user_id: DEMO_USER_ID, type: "Admin", title: "Approval needed", message: "2 students are waiting for account approval.", is_read: true, created_at: ago(9 * HOUR), link: "/admin" },
    { id: "n-5", user_id: DEMO_USER_ID, type: "Past Papers", title: "New paper", message: "CY1020 End Sem 2025 was added to Past Papers.", is_read: true, created_at: ago(2 * DAY), link: "/archive" },
    { id: "n-6", user_id: DEMO_USER_ID, type: "Study Circles", title: "New circle", message: "Karthik created “JAM & GATE Prep”.", is_read: true, created_at: ago(5 * DAY), link: "/groups" },
  ];

  const stars: DemoRow[] = [
    { id: "st-1", user_id: DEMO_USER_ID, resource_id: "r-nmr", paper_id: null, room_id: null, created_at: ago(5 * DAY) },
    { id: "st-2", user_id: DEMO_USER_ID, resource_id: "r-lab-manual", paper_id: null, room_id: null, created_at: ago(2 * DAY) },
    { id: "st-3", user_id: DEMO_USER_ID, resource_id: null, paper_id: "p-1", room_id: null, created_at: ago(1 * DAY) },
  ];

  const comments: DemoRow[] = [
    { id: "c-1", resource_id: "r-aldol", paper_id: null, user_id: "u-rohan", content: "The crossed-aldol table on page 3 saved me. Thanks!", created_at: ago(30 * MIN) },
    { id: "c-2", resource_id: "r-aldol", paper_id: null, user_id: DEMO_USER_ID, content: "Could you add the retro-aldol case too?", created_at: ago(20 * MIN) },
    { id: "c-3", resource_id: "r-nmr", paper_id: null, user_id: "u-ananya", content: "Pinned this in the Spectroscopy Club.", created_at: ago(4 * DAY) },
  ];

  const resource_versions: DemoRow[] = [
    { id: "v-1", resource_id: "r-aldol", paper_id: null, version: "1.2", file_url: sampleFile("Aldol notes v1.2"), file_size: 2.4 * MB, changed_by: "u-meera", change_note: "Added crossed-aldol selectivity table.", created_at: ago(50 * MIN) },
    { id: "v-2", resource_id: "r-aldol", paper_id: null, version: "1.1", file_url: sampleFile("Aldol notes v1.1"), file_size: 2.1 * MB, changed_by: "u-meera", change_note: "Fixed arrow-pushing in step 3.", created_at: ago(2 * DAY) },
  ];

  const admin_audit_logs: DemoRow[] = [
    { id: "a-1", admin_id: DEMO_USER_ID, action_type: "approve_user", target_type: "user", target_id: "u-rohan", details: { roll_no: "CY25B034" }, created_at: ago(6 * DAY) },
    { id: "a-2", admin_id: DEMO_USER_ID, action_type: "create_folder", target_type: "folder", target_id: "f-lab", details: { name: "Lab Manuals" }, created_at: ago(90 * DAY) },
  ];

  const activity_feed: DemoRow[] = [
    { id: "af-1", user_id: DEMO_USER_ID, action: "uploaded", action_type: "upload", target_type: "resource", target_id: "r-solid", description: "Uploaded “Solid state, unit cells and packing”", details: { title: "Solid state, unit cells and packing" }, created_at: ago(4 * DAY) },
    { id: "af-2", user_id: DEMO_USER_ID, action: "joined", action_type: "join", target_type: "room", target_id: "cy1020-organic", description: "Joined CY1020 Organic", details: { name: "CY1020 Organic" }, created_at: ago(20 * DAY) },
    { id: "af-3", user_id: DEMO_USER_ID, action: "starred", action_type: "star", target_type: "resource", target_id: "r-nmr", description: "Starred “¹H NMR chemical shift cheat sheet”", details: { title: "¹H NMR chemical shift cheat sheet" }, created_at: ago(5 * DAY) },
  ];

  assertDemoFigures({ profiles, resources, exam_papers, schedule, tasks, rooms, room_members, messages, notifications, stars, admin_audit_logs });

  return {
    profiles, registered_rollnos, folders, resources, exam_papers, past_papers: [], schedule, tasks,
    rooms, room_members, messages, notifications, stars, comments, resource_versions,
    admin_audit_logs, activity_feed,
  };
}

/**
 * The figures the screens print must agree with the rows they come from. Every total on a
 * screen is computed from these rows; these checks catch a dataset edit that would make two
 * cards disagree. Read the browser console in demo mode: a failed assertion is a broken build.
 */
function assertDemoFigures(db: Record<string, DemoRow[]>) {
  const sum = (rows: DemoRow[], key: string) => rows.reduce((total, row) => total + Number(row[key] ?? 0), 0);
  const count = (rows: DemoRow[], test: (row: DemoRow) => boolean) => rows.filter(test).length;
  const { profiles, resources, exam_papers, schedule, tasks, rooms, room_members, messages, notifications, stars, admin_audit_logs } = db;

  // People: 8 profiles, 6 active and 2 waiting for approval
  console.assert(profiles.length === 8, "profiles: expected 8");
  console.assert(count(profiles, (p) => p.status === "active") + count(profiles, (p) => p.status === "pending") === profiles.length, "profiles: active + waiting must be all");
  console.assert(count(profiles, (p) => p.status === "pending") === 2, "profiles: expected 2 waiting");

  // Tasks: To do 3, In progress 1, Done 2; the columns add up to the board
  const todo = count(tasks, (t) => t.status === "Pending");
  const doing = count(tasks, (t) => t.status === "In Progress");
  const done = count(tasks, (t) => t.status === "Completed");
  console.assert(todo === 3 && doing === 1 && done === 2 && todo + doing + done === tasks.length, "tasks: columns must sum to 6");

  // Vault: 10 files, 19.3 MB and 925 downloads, summed from the rows as displayed
  const mbShown = resources.map((r) => Math.round((Number(r.file_size) / MB) * 10) / 10);
  console.assert(resources.length === 10, "vault: expected 10 files");
  console.assert(Math.round(mbShown.reduce((a, b) => a + b, 0) * 10) / 10 === 19.3, "vault: sizes must sum to 19.3 MB");
  console.assert(sum(resources, "download_count") === 925, "vault: downloads must sum to 925");

  // Past papers: 8 papers, 854 downloads, and the subject totals add up to it
  const bySubject = new Map<string, number>();
  for (const paper of exam_papers) bySubject.set(String(paper.subject), (bySubject.get(String(paper.subject)) ?? 0) + Number(paper.download_count));
  console.assert(exam_papers.length === 8 && sum(exam_papers, "download_count") === 854, "papers: expected 8 papers and 854 downloads");
  console.assert([...bySubject.values()].reduce((a, b) => a + b, 0) === 854, "papers: subject totals must sum to 854");

  // Timetable: 14 entries, 7 lectures + 2 labs + 5 tutorials, 1,020 min a week, 340 min of lab
  const minutes = (row: DemoRow) => {
    const [sh, sm] = String(row.start_time).split(":").map(Number);
    const [eh, em] = String(row.end_time).split(":").map(Number);
    return eh * 60 + em - (sh * 60 + sm);
  };
  const lectures = count(schedule, (c) => c.type === "Lecture");
  const labs = count(schedule, (c) => c.type === "Lab");
  const tutorials = count(schedule, (c) => c.type === "Tutorial");
  console.assert(schedule.length === 14 && lectures === 7 && labs === 2 && tutorials === 5, "timetable: expected 7 lectures, 2 labs, 5 tutorials");
  console.assert(schedule.reduce((t, c) => t + minutes(c), 0) === 1020, "timetable: classes must add up to 17 h");
  console.assert(schedule.filter((c) => c.type === "Lab").reduce((t, c) => t + minutes(c), 0) === 340, "timetable: labs must add up to 5 h 40 min");

  // Circles: 5 public circles with 17 members between them
  const circles = rooms.filter((r) => r.is_public && r.id !== "global");
  const circleMembers = room_members.filter((m) => circles.some((c) => c.id === m.room_id)).length;
  console.assert(circles.length === 5 && circleMembers === 17, "circles: expected 5 circles and 17 members");

  // Chats: the Global Hub has 6 messages from 6 people
  const hub = messages.filter((m) => m.room_id === "global");
  console.assert(hub.length === 6 && new Set(hub.map((m) => m.sender_id)).size === 6, "hub: expected 6 messages from 6 people");

  // Unread: the bell counts 3 unread notifications, of 6
  console.assert(notifications.length === 6 && count(notifications, (n) => !n.is_read) === 3, "notifications: expected 3 unread of 6");

  // Starred: 3, as 2 files and 1 paper
  console.assert(stars.length === 3 && count(stars, (s) => Boolean(s.resource_id)) === 2 && count(stars, (s) => Boolean(s.paper_id)) === 1, "stars: expected 2 files and 1 paper");

  // Admin: 18 files = 10 in the Vault + 8 papers; 2 audit entries
  console.assert(resources.length + exam_papers.length === 18, "admin: files must be 10 + 8");
  console.assert(admin_audit_logs.length === 2, "admin: expected 2 audit entries");
}
