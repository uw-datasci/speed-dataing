-- Initial Neon schema for speed-dataing.
--
-- Replaces the old Supabase data project (started fresh, no data copied).
-- People are identified by their uwdatascience.ca SSO user id (auth.users.id
-- on the club Supabase project), like the other UWDSC event apps. Email,
-- WatIAM and name are snapshots taken from the verified session and club
-- profile when the response is submitted.

-- ── App settings (round state machine, theme) ─────────────────────────────
CREATE TABLE settings (
  id         serial PRIMARY KEY,
  key        varchar(255) NOT NULL UNIQUE,
  value      text NOT NULL,
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now()
);

INSERT INTO settings (key, value) VALUES
  ('session_state', 'idle'),
  ('theme', 'default');

-- ── Survey responses, one per person per round ────────────────────────────
CREATE TABLE form_responses (
  id                 uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  -- SSO user id. NULL only for the placeholder that evens out an odd count.
  user_id            uuid UNIQUE,
  email              varchar(255) NOT NULL,
  wat_iam            text,
  name               varchar(255) NOT NULL,
  pronouns           varchar(50),
  program            varchar(255),
  year               varchar(50),
  social_media_links text,
  career             text,
  friend_traits      text,
  self_desc          text,
  goal               text,
  fun                text,
  music              text,
  class_seat         varchar(10),
  evil_hobby         varchar(10),
  most_likely_to     varchar(10),
  caught_watching    varchar(10),
  intention          integer,
  -- Opt-in to carry this response into the next round.
  stay_in_database   boolean NOT NULL DEFAULT false,
  is_placeholder     boolean NOT NULL DEFAULT false,
  vector_embedding   double precision[],
  created_at         timestamptz NOT NULL DEFAULT now(),

  CONSTRAINT form_responses_user_required CHECK (is_placeholder OR user_id IS NOT NULL),
  CONSTRAINT form_responses_career_length CHECK (char_length(career) <= 500),
  CONSTRAINT form_responses_friend_traits_length CHECK (char_length(friend_traits) <= 500),
  CONSTRAINT form_responses_self_desc_length CHECK (char_length(self_desc) <= 500),
  CONSTRAINT form_responses_goal_length CHECK (char_length(goal) <= 500),
  CONSTRAINT form_responses_fun_length CHECK (char_length(fun) <= 500),
  CONSTRAINT form_responses_music_length CHECK (char_length(music) <= 500)
);

CREATE INDEX idx_form_responses_created_at ON form_responses (created_at);

-- ── This round's matches ──────────────────────────────────────────────────
CREATE TABLE curr_matches (
  id                    uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  person1_id            uuid NOT NULL REFERENCES form_responses (id) ON DELETE CASCADE,
  person2_id            uuid NOT NULL REFERENCES form_responses (id) ON DELETE CASCADE,
  similarity_score      double precision NOT NULL,
  emoji                 text,
  conversation_starters jsonb,
  created_at            timestamptz NOT NULL DEFAULT now(),
  updated_at            timestamptz NOT NULL DEFAULT now()
);

CREATE INDEX idx_curr_matches_person1_id ON curr_matches (person1_id);
CREATE INDEX idx_curr_matches_person2_id ON curr_matches (person2_id);
CREATE UNIQUE INDEX idx_curr_matches_unique_pair
  ON curr_matches (LEAST(person1_id, person2_id), GREATEST(person1_id, person2_id));

-- ── Admin-forced pairs for the current round ──────────────────────────────
CREATE TABLE manual_match_pairs (
  id         uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  person1_id uuid NOT NULL REFERENCES form_responses (id) ON DELETE CASCADE,
  person2_id uuid NOT NULL REFERENCES form_responses (id) ON DELETE CASCADE,
  created_at timestamptz NOT NULL DEFAULT now(),
  CONSTRAINT manual_match_pairs_distinct_people CHECK (person1_id <> person2_id)
);

CREATE UNIQUE INDEX idx_manual_match_pairs_unique_pair
  ON manual_match_pairs (LEAST(person1_id, person2_id), GREATEST(person1_id, person2_id));

-- ── Released matches from every round, so pairs never repeat ──────────────
-- Keyed by SSO user id, which stays the same across rounds (response ids do not).
CREATE TABLE previous_matches (
  id               uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  person1_user_id  uuid NOT NULL,
  person2_user_id  uuid NOT NULL,
  similarity_score double precision NOT NULL,
  emoji            text,
  created_at       timestamptz NOT NULL DEFAULT now(),
  CONSTRAINT previous_matches_distinct_people CHECK (person1_user_id <> person2_user_id)
);

CREATE UNIQUE INDEX idx_previous_matches_unique_pair
  ON previous_matches (LEAST(person1_user_id, person2_user_id), GREATEST(person1_user_id, person2_user_id));
CREATE INDEX idx_previous_matches_person1_user_id ON previous_matches (person1_user_id);
CREATE INDEX idx_previous_matches_person2_user_id ON previous_matches (person2_user_id);
