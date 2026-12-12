import { RaftResponse } from "@uw-datasci/raft";
import { supabase } from "@/lib/supabase";
import { withAuth } from "@/lib/auth/api";
import { dbFailure } from "@/lib/api/db-failure";

const ROUTE = "/api/form-submit";

const ALREADY_SUBMITTED = {
  error: "You have already submitted a response",
  message: "Only one submission per user is allowed",
};

export const POST = withAuth(async (request, _context, user) => {
  if (!user.email) {
    return RaftResponse.badRequest(undefined, "Your account has no email address");
  }

  console.log("[Form Submit API] Processing form submission...");

  // Check if form is active
  const { data: sessionState, error: sessionError } = await supabase
    .from("settings")
    .select("value")
    .eq("key", "session_state")
    .single();

  if (sessionError) return dbFailure("Failed to check form status", sessionError, ROUTE);

  if (sessionState?.value !== "form_active") {
    console.log(
      "[Form Submit API] Form submission rejected - form not active:",
      sessionState?.value
    );
    return RaftResponse.json(
      {
        error: "Form is not currently active",
        sessionState: sessionState?.value,
      },
      403
    );
  }

  // Get form data; the email always comes from the authenticated session,
  // never from the client payload.
  const formData = await request.json();
  formData.email = user.email;
  console.log("[Form Submit API] Form data received:", formData);

  // Validate required fields
  const requiredFields = ["name", "email", "program", "year"];
  const missingFields = requiredFields.filter(
    (field) => !formData[field] || formData[field].trim() === ""
  );

  if (missingFields.length > 0) {
    console.log("[Form Submit API] Missing required fields:", missingFields);
    return RaftResponse.json({ error: "Missing required fields", missingFields }, 400);
  }

  // Check if user has already submitted (using email field)
  const { data: existingSubmission, error: checkError } = await supabase
    .from("form_responses")
    .select("id")
    .eq("email", formData.email)
    .single();

  if (existingSubmission && !checkError) {
    console.log("[Form Submit API] User has already submitted:", formData.email);
    return RaftResponse.json(ALREADY_SUBMITTED, 409);
  }

  // Prepare data for insertion - map to actual database columns
  const submissionData = {
    name: formData.name.trim(),
    pronouns: formData.pronouns || null,
    email: formData.email.trim(), // Map to email column
    program: formData.program.trim(),
    year: formData.year.trim(),
    social_media_links: formData.social_media_links?.trim() || null,
    career: formData.career?.trim() || null,
    friend_traits: formData.friend_traits?.trim() || null,
    self_desc: formData.self_desc?.trim() || null,
    goal: formData.goal?.trim() || null,
    fun: formData.fun?.trim() || null,
    music: formData.music?.trim() || null,
    class_seat: formData.class_seat || null,
    evil_hobby: formData.evil_hobby || null,
    most_likely_to: formData.most_likely_to || null,
    caught_watching: formData.caught_watching || null,
    intention: formData.intention || null,
    stay_in_database: false,
  };

  console.log("[Form Submit API] Inserting submission data:", submissionData);

  // Insert into database
  const { data, error } = await supabase
    .from("form_responses")
    .insert(submissionData)
    .select();

  if (error) {
    // Handle specific constraint violations
    if (error.code === "23505") {
      if (error.message.includes("unique_email")) {
        return RaftResponse.json(ALREADY_SUBMITTED, 409);
      }
      if (error.message.includes("form_responses_name_key")) {
        return RaftResponse.json(
          {
            error: "A response with this name already exists",
            message: "Please use a different name or contact support",
          },
          409
        );
      }
    }

    // Handle length constraint violations
    if (error.code === "23514") {
      const fieldMap: { [key: string]: string } = {
        form_responses_music_genre_check: "music",
        form_responses_career_check: "career",
        form_responses_what_to_gain_check: "goal",
        form_responses_year_check: "year",
        form_responses_description_check: "self_desc",
        form_responses_friend_traits_check: "friend_traits",
        form_responses_fun_hobbies_check: "fun",
      };

      for (const [constraint, field] of Object.entries(fieldMap)) {
        if (error.message.includes(constraint)) {
          return RaftResponse.badRequest(
            `Please keep your ${field} response under 500 characters`,
            `${field} is too long`
          );
        }
      }
    }

    return dbFailure("Failed to save form response", error, ROUTE);
  }

  console.log("[Form Submit API] Form submission successful:", data);

  return RaftResponse.ok({
    success: true,
    message: "Form submitted successfully!",
    submissionId: data?.[0]?.id,
  });
});
