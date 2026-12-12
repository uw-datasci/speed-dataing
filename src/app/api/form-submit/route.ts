import { RaftResponse } from "@uw-datasci/raft";
import { isPgError, PG_UNIQUE_VIOLATION, queryOne } from "@/lib/db";
import { withAuth } from "@/lib/auth/api";
import { getProfile } from "@/lib/auth/profile";
import { getSessionState } from "@/lib/settings";

const ALREADY_SUBMITTED = {
  error: "You have already submitted a response",
  message: "Only one submission per user is allowed",
};

/** Free-text answers capped at 500 characters (also enforced by CHECK constraints). */
const LONG_TEXT_FIELDS = [
  "career",
  "friend_traits",
  "self_desc",
  "goal",
  "fun",
  "music",
] as const;
const MAX_TEXT_LENGTH = 500;

type FormBody = Record<string, unknown>;

const text = (value: unknown): string | null => {
  if (typeof value !== "string") return null;
  const trimmed = value.trim();
  return trimmed === "" ? null : trimmed;
};

const intOrNull = (value: unknown): number | null => {
  const n = typeof value === "number" ? value : typeof value === "string" ? Number(value) : NaN;
  return Number.isInteger(n) ? n : null;
};

export const POST = withAuth(async (request, _context, user) => {
  if (!user.email) {
    return RaftResponse.badRequest(undefined, "Your account has no email address");
  }

  const sessionState = await getSessionState();
  if (sessionState !== "form_active") {
    return RaftResponse.json({ error: "Form is not currently active", sessionState }, 403);
  }

  let body: FormBody;
  try {
    body = (await request.json()) as FormBody;
  } catch {
    return RaftResponse.badRequest(undefined, "Invalid form data");
  }

  const name = text(body.name);
  const program = text(body.program);
  const year = text(body.year);
  const missingFields = [
    ["name", name],
    ["program", program],
    ["year", year],
  ]
    .filter(([, value]) => !value)
    .map(([field]) => field);
  if (missingFields.length > 0) {
    return RaftResponse.json({ error: "Missing required fields", missingFields }, 400);
  }

  const tooLong = LONG_TEXT_FIELDS.filter(
    (field) => (text(body[field])?.length ?? 0) > MAX_TEXT_LENGTH
  );
  if (tooLong.length > 0) {
    return RaftResponse.badRequest(
      `Please keep your responses under ${MAX_TEXT_LENGTH} characters: ${tooLong.join(", ")}`,
      `${tooLong[0]} is too long`
    );
  }

  // Identity always comes from the verified session and club profile, never the payload.
  const profile = await getProfile(user.id);

  try {
    const inserted = await queryOne<{ id: string }>(
      `INSERT INTO form_responses (
         user_id, email, wat_iam, name, pronouns, program, year, social_media_links,
         career, friend_traits, self_desc, goal, fun, music,
         class_seat, evil_hobby, most_likely_to, caught_watching, intention
       ) VALUES ($1, $2, $3, $4, $5, $6, $7, $8, $9, $10, $11, $12, $13, $14, $15, $16, $17, $18, $19)
       RETURNING id`,
      [
        user.id,
        user.email.trim().toLowerCase(),
        profile?.watIam ?? null,
        name,
        text(body.pronouns),
        program,
        year,
        text(body.social_media_links),
        text(body.career),
        text(body.friend_traits),
        text(body.self_desc),
        text(body.goal),
        text(body.fun),
        text(body.music),
        text(body.class_seat),
        text(body.evil_hobby),
        text(body.most_likely_to),
        text(body.caught_watching),
        intOrNull(body.intention),
      ]
    );

    return RaftResponse.ok({
      success: true,
      message: "Form submitted successfully!",
      submissionId: inserted?.id,
    });
  } catch (error) {
    // One response per SSO user (UNIQUE user_id); a double-submit race lands here.
    if (isPgError(error, PG_UNIQUE_VIOLATION)) return RaftResponse.json(ALREADY_SUBMITTED, 409);
    throw error;
  }
});
