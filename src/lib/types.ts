export type Programme = "BS" | "MSc" | "PhD";
export type ProfileStatus = "pending" | "active" | "banned";
export type ProfileRole = "student" | "admin";

export interface SessionUser {
  id: string;
  email?: string;
}

export interface Session {
  access_token: string;
  refresh_token?: string;
  expires_at?: number;
  token_type?: string;
  user: SessionUser;
}

export interface RegisteredRollNo {
  roll_no: string;
  name: string;
  programme: Programme;
  batch_year: number;
  imported_at?: string;
}

export interface Profile {
  id: string;
  roll_no: string;
  name: string;
  programme: Programme;
  batch_year: number;
  status: ProfileStatus;
  role: ProfileRole;
  email?: string | null;
  created_at?: string;
  updated_at?: string;
  avatar_url?: string | null;
  banner_url?: string | null;
  bio?: string | null;
  academic_interests?: string[];
  preferred_subjects?: string[];
  last_active?: string | null;
}

/** A phone number, visible to other members only when `phone_visible` is on. */
export interface ProfileContact {
  user_id: string;
  phone: string | null;
  phone_visible: boolean;
  updated_at?: string;
}

/** The course catalogue both libraries file under. */
export interface Course {
  code: string;
  name: string;
  semester: number | null;
  created_by?: string | null;
  created_at?: string;
}

export const NOTE_CATEGORIES = ["Notes", "Lab Reports", "Assignments", "References", "Books", "Faculty Material"] as const;
export type NoteCategory = (typeof NOTE_CATEGORIES)[number];

export const EXAM_TYPES = ["End Sem", "Mid Sem", "Quiz", "Lab Exam", "Other"] as const;
export type ExamType = (typeof EXAM_TYPES)[number];

/** A file in the Resource Vault (table: resources). */
export interface ResourceItem {
  id: string;
  title: string;
  category: NoteCategory;
  description?: string | null;
  course_code?: string | null;
  semester?: number | null;
  faculty?: string | null;
  tags: string[];
  file_url: string;
  file_type?: string | null;
  file_size?: number | null;
  uploaded_by: string;
  download_count: number;
  created_at: string;
  updated_at?: string;
  uploader?: Pick<Profile, "id" | "name" | "roll_no"> | null;
}

/** A past paper (table: exam_papers). */
export interface ExamPaper {
  id: string;
  title: string;
  exam_type: ExamType;
  year: number;
  semester?: number | null;
  course_code?: string | null;
  faculty?: string | null;
  file_url: string;
  file_type?: string | null;
  file_size?: number | null;
  uploaded_by: string;
  download_count: number;
  created_at: string;
  updated_at?: string;
  uploader?: Pick<Profile, "id" | "name" | "roll_no"> | null;
}

/** One person's latest download of one file. */
export interface DownloadRecord {
  id: number;
  user_id: string;
  paper_id: string | null;
  resource_id: string | null;
  downloaded_at: string;
  paper?: Pick<ExamPaper, "id" | "title" | "exam_type" | "year" | "course_code" | "file_url" | "file_type"> | null;
  resource?: Pick<ResourceItem, "id" | "title" | "category" | "course_code" | "file_url" | "file_type"> | null;
}

export interface ScheduleEntry {
  id: string;
  user_id: string;
  subject: string;
  type: "Lecture" | "Lab" | "Tutorial";
  room_no: string;
  day_of_week: string;
  start_time: string;
  end_time: string;
  user?: Pick<Profile, "id" | "name">;
  created_at?: string;
}

export interface AdminAuditLog {
  id: string;
  admin_id: string;
  action_type: string;
  target_id?: string;
  target_type: string;
  // eslint-disable-next-line @typescript-eslint/no-explicit-any
  details?: any;
  created_at: string;
  admin?: Pick<Profile, "id" | "name" | "roll_no">;
}

export interface AdminStats {
  users_active: number;
  users_pending: number;
  users_banned: number;
  papers: number;
  notes: number;
  courses: number;
  storage_bytes: number;
  database_bytes: number;
  downloads_7d: number;
  downloads_30d: number;
  uploads_by_week: Array<{ week: string; papers: number; notes: number }>;
  top_contributors: Array<{ id: string; name: string; roll_no: string; uploads: number }>;
}

export type NotificationCategory = "Resources" | "Past Papers" | "Admin" | "System";

/** A row of the notifications table. The column is `read`. */
export interface AppNotification {
  id: string;
  user_id: string;
  type: NotificationCategory | string;
  title?: string | null;
  message: string;
  read: boolean;
  created_at: string;
  link?: string | null;
}
