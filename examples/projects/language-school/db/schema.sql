-- Schema of «Parla Subito» (Postgres 16)

CREATE TABLE users (
  id            serial PRIMARY KEY,
  email         text NOT NULL UNIQUE,
  password_hash text NOT NULL,              -- argon2id
  role          text NOT NULL CHECK (role IN ('student', 'parent', 'teacher', 'support', 'admin')),
  newsletter    boolean NOT NULL DEFAULT false,
  marketing_consent boolean NOT NULL DEFAULT false,
  marketing_consent_at timestamptz,
  created_at    timestamptz NOT NULL DEFAULT now(),
  deleted_at    timestamptz
);

CREATE TABLE students (
  id             serial PRIMARY KEY,
  user_id        int NOT NULL REFERENCES users(id),
  parent_id      int REFERENCES users(id),
  first_name     text NOT NULL,
  last_name      text NOT NULL,
  birth_date     date NOT NULL,
  birth_place    text,
  tax_code       text,
  phone          text,
  level          text,
  health_notes   text,                       -- optional, for the teachers
  school_id      int NOT NULL
);

CREATE TABLE payers (
  id             serial PRIMARY KEY,
  user_id        int NOT NULL REFERENCES users(id),
  first_name     text NOT NULL,
  last_name      text NOT NULL,
  tax_code       text NOT NULL,              -- for the invoice
  address        text NOT NULL,
  document_key   text                        -- scan of the document (storage, encrypted)
);

CREATE TABLE classes (
  id         serial PRIMARY KEY,
  school_id  int NOT NULL,
  teacher_id int NOT NULL REFERENCES users(id),
  name       text NOT NULL
);

CREATE TABLE enrollments (
  student_id int NOT NULL REFERENCES students(id),
  class_id   int NOT NULL REFERENCES classes(id),
  PRIMARY KEY (student_id, class_id)
);

CREATE TABLE bookings (
  id         serial PRIMARY KEY,
  student_id int NOT NULL REFERENCES students(id),
  lesson_at  timestamptz NOT NULL,
  present    boolean
);

CREATE TABLE invoices (
  id        serial PRIMARY KEY,
  payer_id  int NOT NULL REFERENCES payers(id),
  number    text NOT NULL UNIQUE,
  amount    numeric(10,2) NOT NULL,
  issued_on date NOT NULL
);

CREATE TABLE recordings (
  id          serial PRIMARY KEY,
  class_id    int NOT NULL REFERENCES classes(id),
  storage_key text NOT NULL,
  transcript  text,
  created_at  timestamptz NOT NULL DEFAULT now()
);

CREATE TABLE messages (
  id         serial PRIMARY KEY,
  user_id    int NOT NULL REFERENCES users(id),
  body       text NOT NULL,
  created_at timestamptz NOT NULL DEFAULT now()
);

CREATE TABLE audit_log (
  id         bigserial PRIMARY KEY,
  actor_id   int NOT NULL,
  action     text NOT NULL,
  target     text,
  at         timestamptz NOT NULL DEFAULT now()
);
