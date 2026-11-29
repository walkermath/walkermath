-- migrations/0018_site_structure.sql
-- Courses, units, documents, each class's course, and the teacher's to-do list
-- (claude/teacher-site-structure-plan.md). Only new tables, each created only if missing, so
-- running this twice is harmless. Until it's run, the Courses pages and the to-do list are empty
-- and everything else works as before.

-- A course (Algebra 2): its units in order. Inactive courses can be hidden. `visible`: students in
-- classes following it see its structure (units they're allowed to see, visible documents).
CREATE TABLE IF NOT EXISTS courses (
  id         TEXT PRIMARY KEY,
  teacher_id TEXT NOT NULL REFERENCES teachers(id) ON DELETE CASCADE,
  title      TEXT NOT NULL,
  active     INTEGER NOT NULL DEFAULT 1,
  visible    INTEGER NOT NULL DEFAULT 0,
  position   INTEGER NOT NULL DEFAULT 0,
  created_at INTEGER NOT NULL,
  updated_at INTEGER NOT NULL
);
CREATE INDEX IF NOT EXISTS idx_courses_teacher ON courses (teacher_id, position);

CREATE TABLE IF NOT EXISTS units (
  id         TEXT PRIMARY KEY,
  course_id  TEXT NOT NULL REFERENCES courses(id) ON DELETE CASCADE,
  title      TEXT NOT NULL,
  visible    INTEGER NOT NULL DEFAULT 0,
  position   INTEGER NOT NULL DEFAULT 0,
  created_at INTEGER NOT NULL,
  updated_at INTEGER NOT NULL
);
CREATE INDEX IF NOT EXISTS idx_units_course ON units (course_id, position);

-- A unit points to library lessons: the chain (in order) and floating lessons (reteach, catch-up;
-- `floating` = 1, in the unit but not in the sequence). Lessons themselves live in the library: a
-- lesson can be in more than one unit, and deleting a unit never deletes a lesson.
CREATE TABLE IF NOT EXISTS unit_lessons (
  unit_id   TEXT NOT NULL REFERENCES units(id) ON DELETE CASCADE,
  lesson_id TEXT NOT NULL REFERENCES lessons(id) ON DELETE CASCADE,
  floating  INTEGER NOT NULL DEFAULT 0,
  position  INTEGER NOT NULL DEFAULT 0,
  PRIMARY KEY (unit_id, lesson_id)
);
CREATE INDEX IF NOT EXISTS idx_unit_lessons_lesson ON unit_lessons (lesson_id);

-- Documents on a course (unit_id NULL) or a unit: a title, Markdown, and "students can see this".
CREATE TABLE IF NOT EXISTS course_documents (
  id         TEXT PRIMARY KEY,
  course_id  TEXT NOT NULL REFERENCES courses(id) ON DELETE CASCADE,
  unit_id    TEXT REFERENCES units(id) ON DELETE CASCADE,
  title      TEXT NOT NULL,
  body       TEXT NOT NULL DEFAULT '',
  visible    INTEGER NOT NULL DEFAULT 0,
  position   INTEGER NOT NULL DEFAULT 0,
  created_at INTEGER NOT NULL,
  updated_at INTEGER NOT NULL
);
CREATE INDEX IF NOT EXISTS idx_course_documents ON course_documents (course_id, unit_id, position);

-- The course a class follows (one per class). A table of its own so this migration needs no ALTER.
CREATE TABLE IF NOT EXISTS class_courses (
  class_id  TEXT PRIMARY KEY REFERENCES classes(id) ON DELETE CASCADE,
  course_id TEXT NOT NULL REFERENCES courses(id) ON DELETE CASCADE
);
CREATE INDEX IF NOT EXISTS idx_class_courses_course ON class_courses (course_id);

-- The teacher's own to-do items (the home page's list). Automatic items (lessons to score, empty
-- days next week) are worked out from the data and never stored here.
CREATE TABLE IF NOT EXISTS teacher_todos (
  id         TEXT PRIMARY KEY,
  teacher_id TEXT NOT NULL REFERENCES teachers(id) ON DELETE CASCADE,
  text       TEXT NOT NULL,
  day        TEXT,                                   -- 'YYYY-MM-DD' it's about, or NULL
  lesson_id  TEXT REFERENCES lessons(id) ON DELETE SET NULL,
  done_at    INTEGER,
  created_at INTEGER NOT NULL
);
CREATE INDEX IF NOT EXISTS idx_teacher_todos ON teacher_todos (teacher_id, done_at);
