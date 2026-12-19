/**
 * Sample data for demo mode (the app running without Supabase credentials).
 * Everything here is fictional. Timestamps are generated relative to "now" so
 * the workspace always looks lived-in, and the timetable always has classes
 * on whatever day you open it. The tables mirror the schema after migration 018.
 */

export type DemoRow = Record<string, unknown>;
export type DemoDatabase = Record<string, DemoRow[]>;

export const DEMO_USER_ID = "u-demo";

const MIN = 60_000;
const HOUR = 60 * MIN;
const DAY = 24 * HOUR;

const ago = (ms: number) => new Date(Date.now() - ms).toISOString();

/** Tiny inline document so "open file" works offline. */
const sampleFile = (title: string) => `/demo-file.html#${encodeURIComponent(title)}`;

const PDF = "application/pdf";
const MB = 1024 * 1024;

export function createDemoDatabase(): DemoDatabase {
  const person = (
    id: string,
    roll_no: string,
    name: string,
    programme: string,
    batch_year: number,
    status: string,
    createdDaysAgo: number,
    extra: DemoRow = {},
  ): DemoRow => ({
    id,
    roll_no,
    name,
    programme,
    batch_year,
    status,
    role: "student",
    created_at: ago(createdDaysAgo * DAY),
    email: `${roll_no.toLowerCase()}@smail.iitm.ac.in`,
    avatar_url: null,
    banner_url: null,
    bio: null,
    academic_interests: [],
    preferred_subjects: [],
    last_active: ago(createdDaysAgo * HOUR),
    ...extra,
  });

  const profiles: DemoRow[] = [
    person(DEMO_USER_ID, "CY25B013", "Aravind Krishnan", "BS", 2025, "active", 120, {
      role: "admin",
      last_active: ago(2 * MIN),
      bio: "BS Chemistry, batch of 2025. Usually in the organic lab or the CRC reading room.",
      academic_interests: ["Organic synthesis", "Spectroscopy"],
    }),
    person("u-meera", "CY25B021", "Meera Subramanian", "BS", 2025, "active", 118, { bio: "Organic mechanisms and too much coffee." }),
    person("u-rohan", "CY25B034", "Rohan Deshpande", "BS", 2025, "active", 117),
    person("u-ananya", "CY24B008", "Ananya Iyer", "BS", 2024, "active", 400, { bio: "Class representative, BS 2024. Ask me about past papers." }),
    person("u-karthik", "CY24S017", "Karthik Raman", "MSc", 2024, "active", 390),
    person("u-fatima", "CY23D004", "Fatima Sheikh", "PhD", 2023, "active", 700, { bio: "PhD, NMR spectroscopy group." }),
    person("u-ishaan", "CY25B041", "Ishaan Verma", "BS", 2025, "active", 110),
    person("u-priya", "CY24B019", "Priya Nair", "BS", 2024, "active", 380),
    person("u-dev", "CY25B047", "Dev Malhotra", "BS", 2025, "pending", 0.4),
    person("u-sneha", "CY25S006", "Sneha Pillai", "MSc", 2025, "pending", 2),
  ];

  const profile_contacts: DemoRow[] = [
    { user_id: DEMO_USER_ID, phone: "+91 98765 43210", phone_visible: true, updated_at: ago(30 * DAY) },
    { user_id: "u-meera", phone: "+91 91234 56780", phone_visible: true, updated_at: ago(40 * DAY) },
    { user_id: "u-ananya", phone: "+91 99887 76655", phone_visible: true, updated_at: ago(90 * DAY) },
    { user_id: "u-rohan", phone: "+91 90000 11122", phone_visible: false, updated_at: ago(20 * DAY) },
    { user_id: "u-fatima", phone: "+91 94444 33221", phone_visible: true, updated_at: ago(200 * DAY) },
  ];

  const registered_rollnos: DemoRow[] = profiles.map((p) => ({
    roll_no: p.roll_no,
    name: p.name,
    programme: p.programme,
    batch_year: p.batch_year,
    imported_at: ago(130 * DAY),
  }));

  const course = (code: string, name: string, semester: number | null): DemoRow => ({
    code,
    name,
    semester,
    created_by: "u-ananya",
    created_at: ago(300 * DAY),
  });
  const courses: DemoRow[] = [
    course("CY1010", "Inorganic Chemistry I", 1),
    course("CY1011", "General Chemistry Lab", 1),
    course("MA1102", "Calculus", 1),
    course("CY1020", "Organic Chemistry I", 2),
    course("CY1021", "Analytical Chemistry Lab", 2),
    course("CY1030", "Thermodynamics", 2),
    course("CY2010", "Spectroscopy", 3),
    course("CY2020", "Group Theory", 3),
    course("CY2030", "Quantum Chemistry", 4),
    course("CY2040", "Chemical Kinetics", 4),
  ];
  const courseOf = (code: string) => courses.find((c) => c.code === code);

  const resource = (
    id: string,
    title: string,
    category: string,
    code: string | null,
    semester: number | null,
    by: string,
    when: number,
    mb: number,
    downloads: number,
    extra: DemoRow = {},
  ): DemoRow => ({
    id,
    title,
    category,
    description: null,
    course_code: code,
    semester,
    faculty: null,
    tags: [],
    file_url: sampleFile(title),
    file_type: PDF,
    file_size: Math.round(mb * MB),
    uploaded_by: by,
    download_count: downloads,
    created_at: ago(when),
    updated_at: ago(when),
    ...extra,
  });

  const resources: DemoRow[] = [
    resource("r-aldol", "Aldol condensation, mechanism notes", "Notes", "CY1020", 2, "u-meera", 50 * MIN, 2.4, 41, {
      tags: ["mechanisms", "carbonyl"],
      faculty: "Prof. Murali",
      description: "Step-by-step enolate formation, with the crossed-aldol cases from Tuesday's lecture.",
    }),
    resource("r-lab-manual", "Quantitative analysis lab manual", "Faculty Material", "CY1021", 2, "u-ananya", 3 * DAY, 6.8, 132, { tags: ["lab", "titration"] }),
    resource("r-thermo", "Thermodynamics problem set 4 (solved)", "Assignments", "CY1030", 2, "u-rohan", 26 * HOUR, 0.9, 58, { tags: ["entropy", "gibbs"] }),
    resource("r-nmr", "1H NMR chemical shift cheat sheet", "References", "CY2010", 3, "u-fatima", 6 * DAY, 0.4, 207, { tags: ["nmr", "tables"] }),
    resource("r-solid", "Solid state, unit cells and packing", "Notes", "CY1010", 1, DEMO_USER_ID, 4 * DAY, 3.1, 64, { tags: ["crystals"] }),
    resource("r-clayden", "Clayden chapter 26, reading guide", "Books", "CY1020", 2, "u-karthik", 12 * DAY, 1.6, 29),
    resource("r-kinetics", "Rate law determination, sample lab report", "Lab Reports", "CY2040", 4, "u-meera", 9 * DAY, 2.2, 73, { tags: ["lab", "rate law"] }),
    resource("r-point", "Point group flowchart", "References", "CY2020", 3, "u-ananya", 20 * DAY, 0.3, 188),
    resource("r-sn", "SN1 vs SN2, comparison table", "Notes", "CY1020", 2, DEMO_USER_ID, 15 * DAY, 0.5, 96),
    resource("r-carnot", "Carnot cycle derivation", "Notes", "CY1030", 2, "u-rohan", 17 * DAY, 1.1, 37, { faculty: "Prof. Kumar" }),
    resource("r-vsepr", "VSEPR shapes, one-page summary", "Notes", "CY1010", 1, "u-ishaan", 8 * DAY, 0.6, 52),
    resource("r-genlab", "General chemistry lab safety briefing", "Faculty Material", "CY1011", 1, "u-ananya", 160 * DAY, 1.9, 211, {
      file_type: "application/vnd.openxmlformats-officedocument.presentationml.presentation",
      file_url: sampleFile("Lab safety briefing.pptx"),
    }),
    resource("r-calc", "Calculus tutorial sheets 1 to 6", "Assignments", "MA1102", 1, "u-priya", 150 * DAY, 2.8, 144),
    resource("r-ir", "IR absorption table with examples", "References", "CY2010", 3, "u-fatima", 30 * DAY, 0.7, 120, { tags: ["ir"] }),
    resource("r-character", "Character tables, C2v to Oh", "References", "CY2020", 3, "u-priya", 34 * DAY, 0.5, 97),
    resource("r-particle", "Particle in a box, worked problems", "Notes", "CY2030", 4, "u-karthik", 60 * DAY, 1.4, 61, { faculty: "Prof. Rao" }),
    resource("r-hydrogen", "Hydrogen atom wavefunctions, handwritten", "Notes", "CY2030", 4, "u-ishaan", 2 * DAY, 4.6, 12, {
      file_type: "image/jpeg",
      file_url: sampleFile("Hydrogen atom wavefunctions.jpg"),
    }),
    resource("r-arrhenius", "Arrhenius plots, practice questions", "Assignments", "CY2040", 4, "u-priya", 45 * DAY, 0.8, 44),
    resource("r-titration", "Titration curves explained", "Notes", "CY1021", 2, "u-meera", 70 * DAY, 1.2, 83, {
      file_type: "application/vnd.openxmlformats-officedocument.wordprocessingml.document",
      file_url: sampleFile("Titration curves.docx"),
    }),
    resource("r-atkins", "Atkins chapter 3, reading notes", "Books", "CY1030", 2, DEMO_USER_ID, 40 * DAY, 1.0, 22),
  ];

  const paper = (
    id: string,
    code: string,
    type: string,
    year: number,
    by: string,
    faculty: string | null,
    downloads: number,
    uploadedDaysAgo: number,
  ): DemoRow => {
    const entry = courseOf(code);
    return {
      id,
      title: String(entry?.name ?? code),
      course_code: code,
      exam_type: type,
      year,
      semester: Number(entry?.semester ?? 1),
      faculty,
      file_url: sampleFile(`${code} ${type} ${year}`),
      file_type: PDF,
      file_size: Math.round((0.4 + (downloads % 9) / 10) * MB),
      uploaded_by: by,
      download_count: downloads,
      created_at: ago(uploadedDaysAgo * DAY),
      updated_at: ago(uploadedDaysAgo * DAY),
    };
  };

  const exam_papers: DemoRow[] = [
    paper("p-1", "CY1020", "End Sem", 2025, "u-ananya", "Prof. Murali", 164, 2),
    paper("p-2", "CY1020", "Mid Sem", 2025, "u-ananya", "Prof. Murali", 121, 40),
    paper("p-3", "CY1020", "Quiz", 2025, "u-meera", "Prof. Murali", 77, 60),
    paper("p-4", "CY1020", "End Sem", 2024, "u-priya", "Prof. Iyer", 98, 300),
    paper("p-5", "CY1010", "End Sem", 2025, "u-karthik", "Prof. Sharma", 143, 150),
    paper("p-6", "CY1010", "Quiz", 2025, "u-meera", "Prof. Sharma", 88, 200),
    paper("p-7", "CY1010", "Mid Sem", 2024, "u-ananya", "Prof. Sharma", 69, 380),
    paper("p-8", "CY1030", "Mid Sem", 2025, "u-fatima", "Prof. Kumar", 97, 45),
    paper("p-9", "CY1030", "End Sem", 2024, "u-fatima", "Prof. Kumar", 110, 310),
    paper("p-10", "CY1021", "Lab Exam", 2025, "u-ananya", null, 59, 35),
    paper("p-11", "CY1011", "Lab Exam", 2025, DEMO_USER_ID, null, 31, 170),
    paper("p-12", "MA1102", "End Sem", 2025, "u-priya", "Prof. Menon", 156, 165),
    paper("p-13", "MA1102", "Quiz", 2024, "u-priya", "Prof. Menon", 48, 400),
    paper("p-14", "CY2010", "Quiz", 2025, "u-karthik", "Prof. Rao", 72, 12),
    paper("p-15", "CY2010", "Mid Sem", 2025, "u-fatima", "Prof. Rao", 66, 6),
    paper("p-16", "CY2010", "End Sem", 2024, "u-fatima", "Prof. Rao", 104, 330),
    paper("p-17", "CY2020", "End Sem", 2024, "u-ananya", "Prof. Pillai", 91, 320),
    paper("p-18", "CY2020", "Quiz", 2025, DEMO_USER_ID, "Prof. Pillai", 18, 9),
    paper("p-19", "CY2030", "End Sem", 2025, "u-karthik", "Prof. Rao", 83, 130),
    paper("p-20", "CY2040", "Mid Sem", 2025, "u-priya", "Prof. Gupta", 54, 140),
  ];

  // One row per person per file; most of them are the demo user's recent downloads
  let downloadSeq = 0;
  const dl = (user_id: string, item: { paper_id?: string; resource_id?: string }, when: number): DemoRow => ({
    id: (downloadSeq += 1),
    user_id,
    paper_id: item.paper_id ?? null,
    resource_id: item.resource_id ?? null,
    downloaded_at: ago(when),
  });
  const downloads: DemoRow[] = [
    dl(DEMO_USER_ID, { paper_id: "p-1" }, 3 * HOUR),
    dl(DEMO_USER_ID, { resource_id: "r-nmr" }, 9 * HOUR),
    dl(DEMO_USER_ID, { paper_id: "p-14" }, 26 * HOUR),
    dl(DEMO_USER_ID, { resource_id: "r-aldol" }, 2 * DAY),
    dl(DEMO_USER_ID, { paper_id: "p-8" }, 3 * DAY),
    dl(DEMO_USER_ID, { resource_id: "r-point" }, 5 * DAY),
    dl(DEMO_USER_ID, { resource_id: "r-lab-manual" }, 8 * DAY),
    dl("u-meera", { resource_id: "r-solid" }, 1 * DAY),
    dl("u-rohan", { paper_id: "p-18" }, 2 * DAY),
    dl("u-ishaan", { resource_id: "r-sn" }, 4 * DAY),
  ];

  // Every weekday gets classes, so "today" is never empty in the demo.
  const klass = (id: string, subject: string, type: string, room: string, day: string, start: string, end: string): DemoRow => ({
    id,
    user_id: DEMO_USER_ID,
    subject,
    type,
    room_no: room,
    day_of_week: day,
    start_time: start,
    end_time: end,
    created_at: ago(40 * DAY),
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

  const note = (id: string, type: string, title: string, message: string, when: number, read: boolean, link: string | null): DemoRow => ({
    id,
    user_id: DEMO_USER_ID,
    type,
    title,
    message,
    read,
    created_at: ago(when),
    link,
  });
  const notifications: DemoRow[] = [
    note("n-1", "Past Papers", "New past paper", "CY2010 Mid Sem 2025 was added for semester 3.", 6 * DAY - 2 * HOUR, false, "/papers?open=p-15"),
    note("n-2", "Resources", "New notes", "1H NMR chemical shift cheat sheet was added for semester 3.", 6 * DAY, false, "/vault?open=r-nmr"),
    note("n-3", "Admin", "Approval needed", "2 students are waiting for account approval.", 9 * HOUR, false, "/admin"),
    note("n-4", "Past Papers", "New past paper", "CY2010 Quiz 2025 was added for semester 3.", 12 * DAY, true, "/papers?open=p-14"),
    note("n-5", "Resources", "New notes", "Point group flowchart was added for semester 3.", 20 * DAY, true, "/vault?open=r-point"),
    note(
      "n-6",
      "System",
      "Welcome to ChemSAGE",
      "Past papers and notes, filed by semester and course. Add your phone number to your profile so classmates can reach you.",
      120 * DAY,
      true,
      `/profile/${DEMO_USER_ID}`,
    ),
  ];

  const admin_audit_logs: DemoRow[] = [
    { id: "a-1", admin_id: DEMO_USER_ID, action_type: "approve_user", target_type: "user", target_id: "u-rohan", details: { roll_no: "CY25B034" }, created_at: ago(6 * DAY) },
    { id: "a-2", admin_id: DEMO_USER_ID, action_type: "create_course", target_type: "course", target_id: "CY2040", details: { name: "Chemical Kinetics" }, created_at: ago(90 * DAY) },
  ];

  return {
    profiles,
    profile_contacts,
    registered_rollnos,
    courses,
    resources,
    exam_papers,
    downloads,
    schedule,
    notifications,
    admin_audit_logs,
    // Migration 021: folders, file history and larger-upload requests start empty
    library_folders: [],
    library_activity: [],
    upload_requests: [],
  };
}
