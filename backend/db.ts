import fs from 'node:fs'
import path from 'node:path'
import Database from 'better-sqlite3'

const WORKSPACE_ROOT = process.cwd()
const DEFAULT_DB_PATH = path.resolve(WORKSPACE_ROOT, 'backend', 'database.sqlite')

export function resolveSqliteDbPath(): string {
  const configured = process.env.SQLITE_DB_PATH?.trim()
  if (!configured) return DEFAULT_DB_PATH
  const resolved = path.resolve(WORKSPACE_ROOT, configured)
  if (!resolved.startsWith(WORKSPACE_ROOT + path.sep) && resolved !== WORKSPACE_ROOT) {
    throw new Error('SQLITE_DB_PATH must reside inside workspace root')
  }
  return resolved
}

let dbInstance: Database.Database | null = null

export function initSchema(db: Database.Database): void {
  db.exec(`
    PRAGMA journal_mode = WAL;
    PRAGMA foreign_keys = ON;

    CREATE TABLE IF NOT EXISTS users (
      id TEXT PRIMARY KEY,
      email TEXT NOT NULL UNIQUE,
      hashed_password TEXT NOT NULL,
      role TEXT NOT NULL DEFAULT 'student',
      created_at TEXT NOT NULL,
      full_name TEXT NOT NULL DEFAULT '',
      phone_number TEXT NOT NULL DEFAULT '',
      avatar_url TEXT NOT NULL DEFAULT '',
      timezone TEXT NOT NULL DEFAULT 'Asia/Tehran',
      bio TEXT NOT NULL DEFAULT '',
      years_of_experience INTEGER NOT NULL DEFAULT 0,
      current_level TEXT NOT NULL DEFAULT '',
      date_of_birth TEXT,
      education_level TEXT NOT NULL DEFAULT '',
      short_summary TEXT NOT NULL DEFAULT '',
      hourly_rate INTEGER NOT NULL DEFAULT 0,
      teaching_languages TEXT NOT NULL DEFAULT '[]',
      learning_goal TEXT NOT NULL DEFAULT '',
      resume_file_name TEXT NOT NULL DEFAULT '',
      certifications TEXT NOT NULL DEFAULT '[]',
      teaching_history TEXT NOT NULL DEFAULT '[]',
      rejection_reason TEXT,
      is_approved INTEGER NOT NULL DEFAULT 0,
      is_active INTEGER NOT NULL DEFAULT 1
    );

    CREATE TABLE IF NOT EXISTS roles (
      id TEXT PRIMARY KEY,
      code TEXT NOT NULL UNIQUE,
      name_fa TEXT NOT NULL,
      name_en TEXT NOT NULL,
      description TEXT NOT NULL DEFAULT '',
      is_system INTEGER NOT NULL DEFAULT 0,
      created_at TEXT NOT NULL
    );

    CREATE TABLE IF NOT EXISTS permissions (
      id TEXT PRIMARY KEY,
      code TEXT NOT NULL UNIQUE,
      module TEXT NOT NULL,
      label_fa TEXT NOT NULL,
      label_en TEXT NOT NULL
    );

    CREATE TABLE IF NOT EXISTS role_permissions (
      role_id TEXT NOT NULL,
      permission_id TEXT NOT NULL,
      PRIMARY KEY (role_id, permission_id),
      FOREIGN KEY (role_id) REFERENCES roles(id) ON DELETE CASCADE,
      FOREIGN KEY (permission_id) REFERENCES permissions(id) ON DELETE CASCADE
    );

    CREATE TABLE IF NOT EXISTS user_roles (
      user_id TEXT NOT NULL,
      role_id TEXT NOT NULL,
      assigned_at TEXT NOT NULL,
      PRIMARY KEY (user_id, role_id),
      FOREIGN KEY (user_id) REFERENCES users(id) ON DELETE CASCADE,
      FOREIGN KEY (role_id) REFERENCES roles(id) ON DELETE CASCADE
    );

    CREATE TABLE IF NOT EXISTS availability_slots (
      id TEXT PRIMARY KEY,
      instructor_id TEXT NOT NULL,
      start_at TEXT NOT NULL,
      end_at TEXT NOT NULL,
      is_booked INTEGER NOT NULL DEFAULT 0,
      booked_by_booking_id TEXT,
      FOREIGN KEY (instructor_id) REFERENCES users(id) ON DELETE CASCADE
    );

    CREATE TABLE IF NOT EXISTS time_off_blocks (
      id TEXT PRIMARY KEY,
      instructor_id TEXT NOT NULL,
      start_at TEXT NOT NULL,
      end_at TEXT NOT NULL,
      reason TEXT NOT NULL,
      created_at TEXT NOT NULL,
      FOREIGN KEY (instructor_id) REFERENCES users(id) ON DELETE CASCADE
    );

    CREATE TABLE IF NOT EXISTS packages (
      id TEXT PRIMARY KEY,
      instructor_id TEXT NOT NULL,
      title TEXT NOT NULL,
      total_sessions INTEGER NOT NULL,
      price INTEGER NOT NULL,
      duration_minutes INTEGER NOT NULL,
      day_of_week TEXT NOT NULL,
      start_time TEXT NOT NULL,
      alternating_weeks INTEGER NOT NULL DEFAULT 0,
      is_active INTEGER NOT NULL DEFAULT 1,
      created_at TEXT NOT NULL,
      FOREIGN KEY (instructor_id) REFERENCES users(id) ON DELETE CASCADE
    );

    CREATE TABLE IF NOT EXISTS enrollments (
      id TEXT PRIMARY KEY,
      student_id TEXT NOT NULL,
      package_id TEXT NOT NULL,
      status TEXT NOT NULL DEFAULT 'active',
      amount_paid INTEGER NOT NULL DEFAULT 0,
      payment_reference TEXT NOT NULL DEFAULT '',
      created_at TEXT NOT NULL,
      FOREIGN KEY (student_id) REFERENCES users(id) ON DELETE CASCADE,
      FOREIGN KEY (package_id) REFERENCES packages(id) ON DELETE CASCADE
    );

    CREATE TABLE IF NOT EXISTS bookings (
      id TEXT PRIMARY KEY,
      student_id TEXT NOT NULL,
      instructor_id TEXT NOT NULL,
      slot_id TEXT NOT NULL,
      enrollment_id TEXT,
      start_at TEXT NOT NULL,
      end_at TEXT NOT NULL,
      is_trial INTEGER NOT NULL DEFAULT 0,
      note TEXT NOT NULL DEFAULT '',
      status TEXT NOT NULL,
      session_status TEXT NOT NULL,
      attendance TEXT NOT NULL DEFAULT 'pending',
      attendance_dispute_reason TEXT,
      join_url TEXT NOT NULL,
      recording_url TEXT,
      materials_json TEXT NOT NULL DEFAULT '[]',
      created_at TEXT NOT NULL,
      FOREIGN KEY (student_id) REFERENCES users(id) ON DELETE CASCADE,
      FOREIGN KEY (instructor_id) REFERENCES users(id) ON DELETE CASCADE,
      FOREIGN KEY (enrollment_id) REFERENCES enrollments(id) ON DELETE SET NULL
    );

    CREATE TABLE IF NOT EXISTS classes (
      id TEXT PRIMARY KEY,
      booking_id TEXT NOT NULL UNIQUE,
      student_id TEXT NOT NULL,
      instructor_id TEXT NOT NULL,
      enrollment_id TEXT,
      start_at TEXT NOT NULL,
      end_at TEXT NOT NULL,
      session_status TEXT NOT NULL,
      join_url TEXT NOT NULL,
      recording_url TEXT,
      materials_json TEXT NOT NULL DEFAULT '[]',
      created_at TEXT NOT NULL,
      FOREIGN KEY (booking_id) REFERENCES bookings(id) ON DELETE CASCADE,
      FOREIGN KEY (student_id) REFERENCES users(id) ON DELETE CASCADE,
      FOREIGN KEY (instructor_id) REFERENCES users(id) ON DELETE CASCADE,
      FOREIGN KEY (enrollment_id) REFERENCES enrollments(id) ON DELETE SET NULL
    );

    CREATE TABLE IF NOT EXISTS booking_history (
      id TEXT PRIMARY KEY,
      booking_id TEXT NOT NULL,
      action TEXT NOT NULL,
      previous_value TEXT NOT NULL,
      new_value TEXT NOT NULL,
      actor_id TEXT NOT NULL,
      actor_email TEXT NOT NULL,
      reason TEXT NOT NULL DEFAULT '',
      created_at TEXT NOT NULL,
      FOREIGN KEY (booking_id) REFERENCES bookings(id) ON DELETE CASCADE
    );

    CREATE TABLE IF NOT EXISTS class_messages (
      id TEXT PRIMARY KEY,
      instructor_id TEXT NOT NULL,
      student_id TEXT NOT NULL,
      sender_id TEXT NOT NULL,
      sender_role TEXT NOT NULL,
      body TEXT NOT NULL,
      created_at TEXT NOT NULL
    );

    CREATE TABLE IF NOT EXISTS homework_templates (
      id TEXT PRIMARY KEY,
      instructor_id TEXT NOT NULL,
      title TEXT NOT NULL,
      instructions TEXT NOT NULL,
      language TEXT NOT NULL,
      max_grade INTEGER NOT NULL DEFAULT 20,
      rubric_notes TEXT NOT NULL DEFAULT '',
      created_at TEXT NOT NULL,
      FOREIGN KEY (instructor_id) REFERENCES users(id) ON DELETE CASCADE
    );

    CREATE TABLE IF NOT EXISTS homework (
      id TEXT PRIMARY KEY,
      student_id TEXT NOT NULL,
      instructor_id TEXT NOT NULL,
      booking_id TEXT,
      title TEXT NOT NULL,
      instructions TEXT NOT NULL,
      language TEXT NOT NULL,
      due_at TEXT NOT NULL,
      status TEXT NOT NULL,
      attachment_name TEXT,
      submission_text TEXT NOT NULL DEFAULT '',
      submission_file_name TEXT,
      submitted_at TEXT,
      grade REAL,
      max_grade INTEGER NOT NULL DEFAULT 20,
      feedback TEXT NOT NULL DEFAULT '',
      created_at TEXT NOT NULL,
      FOREIGN KEY (student_id) REFERENCES users(id) ON DELETE CASCADE,
      FOREIGN KEY (instructor_id) REFERENCES users(id) ON DELETE CASCADE
    );

    CREATE TABLE IF NOT EXISTS evaluations (
      id TEXT PRIMARY KEY,
      student_id TEXT NOT NULL,
      instructor_id TEXT NOT NULL,
      booking_id TEXT,
      title TEXT NOT NULL,
      completed_topics TEXT NOT NULL DEFAULT '[]',
      score REAL NOT NULL,
      cefr_level TEXT NOT NULL,
      skills_json TEXT NOT NULL,
      summary TEXT NOT NULL,
      created_at TEXT NOT NULL,
      FOREIGN KEY (student_id) REFERENCES users(id) ON DELETE CASCADE,
      FOREIGN KEY (instructor_id) REFERENCES users(id) ON DELETE CASCADE
    );

    CREATE TABLE IF NOT EXISTS weak_areas (
      id TEXT PRIMARY KEY,
      student_id TEXT NOT NULL,
      instructor_id TEXT NOT NULL,
      title TEXT NOT NULL,
      skill TEXT NOT NULL,
      severity TEXT NOT NULL,
      instructor_note TEXT NOT NULL,
      recommended_practice TEXT NOT NULL,
      completed INTEGER NOT NULL DEFAULT 0,
      created_at TEXT NOT NULL,
      FOREIGN KEY (student_id) REFERENCES users(id) ON DELETE CASCADE,
      FOREIGN KEY (instructor_id) REFERENCES users(id) ON DELETE CASCADE
    );

    CREATE TABLE IF NOT EXISTS reviews (
      id TEXT PRIMARY KEY,
      booking_id TEXT NOT NULL,
      instructor_id TEXT NOT NULL,
      student_id TEXT NOT NULL,
      student_name TEXT NOT NULL,
      rating INTEGER NOT NULL,
      comment TEXT NOT NULL,
      moderation_status TEXT NOT NULL DEFAULT 'published',
      moderation_reason TEXT,
      moderated_at TEXT,
      created_at TEXT NOT NULL
    );

    CREATE TABLE IF NOT EXISTS review_moderation_requests (
      id TEXT PRIMARY KEY,
      review_id TEXT NOT NULL,
      instructor_id TEXT NOT NULL,
      reason TEXT NOT NULL,
      status TEXT NOT NULL DEFAULT 'pending',
      admin_note TEXT,
      resolved_at TEXT,
      created_at TEXT NOT NULL
    );

    CREATE TABLE IF NOT EXISTS complaints (
      id TEXT PRIMARY KEY,
      user_id TEXT NOT NULL,
      subject TEXT NOT NULL,
      description TEXT NOT NULL,
      status TEXT NOT NULL DEFAULT 'open',
      admin_reply TEXT NOT NULL DEFAULT '',
      internal_note TEXT NOT NULL DEFAULT '',
      assigned_to TEXT,
      responded_at TEXT,
      created_at TEXT NOT NULL,
      FOREIGN KEY (user_id) REFERENCES users(id) ON DELETE CASCADE
    );

    CREATE TABLE IF NOT EXISTS notifications (
      id TEXT PRIMARY KEY,
      user_id TEXT NOT NULL,
      title TEXT NOT NULL,
      message TEXT NOT NULL,
      type TEXT NOT NULL,
      link TEXT NOT NULL,
      is_read INTEGER NOT NULL DEFAULT 0,
      created_at TEXT NOT NULL,
      FOREIGN KEY (user_id) REFERENCES users(id) ON DELETE CASCADE
    );

    CREATE TABLE IF NOT EXISTS favorites (
      student_id TEXT NOT NULL,
      instructor_id TEXT NOT NULL,
      created_at TEXT NOT NULL,
      PRIMARY KEY (student_id, instructor_id),
      FOREIGN KEY (student_id) REFERENCES users(id) ON DELETE CASCADE,
      FOREIGN KEY (instructor_id) REFERENCES users(id) ON DELETE CASCADE
    );

    CREATE TABLE IF NOT EXISTS instructor_student_notes (
      instructor_id TEXT NOT NULL,
      student_id TEXT NOT NULL,
      note TEXT NOT NULL DEFAULT '',
      updated_at TEXT NOT NULL,
      PRIMARY KEY (instructor_id, student_id),
      FOREIGN KEY (instructor_id) REFERENCES users(id) ON DELETE CASCADE,
      FOREIGN KEY (student_id) REFERENCES users(id) ON DELETE CASCADE
    );

    CREATE TABLE IF NOT EXISTS taxonomy_items (
      id TEXT PRIMARY KEY,
      kind TEXT NOT NULL,
      code TEXT NOT NULL,
      label_fa TEXT NOT NULL,
      label_en TEXT NOT NULL,
      active INTEGER NOT NULL DEFAULT 1,
      created_at TEXT NOT NULL
    );

    CREATE TABLE IF NOT EXISTS settings (
      key TEXT PRIMARY KEY,
      value_json TEXT NOT NULL,
      updated_at TEXT NOT NULL
    );

    CREATE TABLE IF NOT EXISTS notification_templates (
      key TEXT PRIMARY KEY,
      title_fa TEXT NOT NULL,
      title_en TEXT NOT NULL,
      channel_email INTEGER NOT NULL DEFAULT 1,
      channel_in_app INTEGER NOT NULL DEFAULT 1,
      subject_fa TEXT NOT NULL,
      body_fa TEXT NOT NULL
    );

    CREATE TABLE IF NOT EXISTS audit_logs (
      id TEXT PRIMARY KEY,
      actor_id TEXT NOT NULL,
      actor_email TEXT NOT NULL,
      actor_role TEXT NOT NULL,
      action TEXT NOT NULL,
      entity_type TEXT NOT NULL,
      entity_id TEXT NOT NULL,
      before_json TEXT,
      after_json TEXT,
      reason TEXT NOT NULL DEFAULT '',
      created_at TEXT NOT NULL
    );

    CREATE INDEX IF NOT EXISTS idx_user_roles_user ON user_roles(user_id);
    CREATE INDEX IF NOT EXISTS idx_user_roles_role ON user_roles(role_id);
    CREATE INDEX IF NOT EXISTS idx_slots_instructor ON availability_slots(instructor_id);
    CREATE INDEX IF NOT EXISTS idx_packages_instructor ON packages(instructor_id);
    CREATE INDEX IF NOT EXISTS idx_enrollments_student ON enrollments(student_id);
    CREATE INDEX IF NOT EXISTS idx_enrollments_package ON enrollments(package_id);
    CREATE INDEX IF NOT EXISTS idx_bookings_student ON bookings(student_id);
    CREATE INDEX IF NOT EXISTS idx_bookings_instructor ON bookings(instructor_id);
    CREATE INDEX IF NOT EXISTS idx_homework_student ON homework(student_id);
    CREATE INDEX IF NOT EXISTS idx_homework_instructor ON homework(instructor_id);
    CREATE INDEX IF NOT EXISTS idx_notifications_user ON notifications(user_id);
    CREATE INDEX IF NOT EXISTS idx_audit_created ON audit_logs(created_at);
  `)

  const ensureColumn = (
    tableName: 'bookings' | 'classes' | 'packages',
    columnName: string,
    ddl: string,
  ) => {
    const cols = db.prepare(`PRAGMA table_info(${tableName})`).all() as Array<{ name: string }>
    if (!cols.some((c) => c.name === columnName)) {
      db.exec(`ALTER TABLE ${tableName} ADD COLUMN ${ddl}`)
    }
  }

  ensureColumn('bookings', 'enrollment_id', 'enrollment_id TEXT REFERENCES enrollments(id) ON DELETE SET NULL')
  ensureColumn('classes', 'enrollment_id', 'enrollment_id TEXT REFERENCES enrollments(id) ON DELETE SET NULL')
  ensureColumn('packages', 'alternating_weeks', 'alternating_weeks INTEGER NOT NULL DEFAULT 0')

  db.exec(`
    CREATE INDEX IF NOT EXISTS idx_bookings_enrollment ON bookings(enrollment_id);
    CREATE INDEX IF NOT EXISTS idx_classes_enrollment ON classes(enrollment_id);
  `)
}

export function getDb(): Database.Database {
  if (dbInstance) return dbInstance
  const dbPath = resolveSqliteDbPath()
  fs.mkdirSync(path.dirname(dbPath), { recursive: true })
  const db = new Database(dbPath)
  initSchema(db)
  dbInstance = db
  return db
}

export function closeDb(): void {
  if (dbInstance) {
    dbInstance.close()
    dbInstance = null
  }
}
