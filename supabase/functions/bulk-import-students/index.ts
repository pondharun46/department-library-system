import "@supabase/functions-js/edge-runtime.d.ts";
import { withSupabase } from "@supabase/server";

const STUDENT_EMAIL_REGEX =
  /^9536[0-9]{2}244[0-9]{3}@ritrjpm\.ac\.in$/;

interface BulkStudentInput {
  fullName?: unknown;
  email?: unknown;
  registerNumber?: unknown;
  department?: unknown;
  year?: unknown;
  section?: unknown;
}

interface ValidatedStudent {
  fullName: string;
  email: string;
  registerNumber: string;
  department: string;
  year: number;
  section: string;
}

interface BulkStudentImportRowResult {
  rowNumber: number;
  success: boolean;
  fullName: string;
  email: string;
  registerNumber: string;
  userId?: string;
  memberId?: string;
  initialPassword?: string;
  error?: string;
}

function errorResponse(
  message: string,
  status = 400,
) {
  return Response.json(
    { error: message },
    { status },
  );
}

function cleanString(value: unknown): string {
  return typeof value === "string"
    ? value.trim()
    : "";
}

function validateStudent(
  input: BulkStudentInput,
  rowNumber: number,
): {
  student?: ValidatedStudent;
  errors: string[];
} {
  const errors: string[] = [];

  const fullName = cleanString(input.fullName);
  const email = cleanString(input.email).toLowerCase();
  const registerNumber = cleanString(input.registerNumber);
  const department = cleanString(input.department);
  const section = cleanString(input.section);

  const yearValue =
    typeof input.year === "number"
      ? input.year
      : Number(
          cleanString(input.year),
        );

  if (!fullName) {
    errors.push(
      `Row ${rowNumber}: Full name is required.`,
    );
  }

  if (!email) {
    errors.push(
      `Row ${rowNumber}: College email is required.`,
    );
  } else if (!STUDENT_EMAIL_REGEX.test(email)) {
    errors.push(
      `Row ${rowNumber}: Invalid student email format.`,
    );
  }

  if (!registerNumber) {
    errors.push(
      `Row ${rowNumber}: Register number is required.`,
    );
  } else if (!/^\d+$/.test(registerNumber)) {
    errors.push(
      `Row ${rowNumber}: Register number must contain digits only.`,
    );
  }

  if (!department) {
    errors.push(
      `Row ${rowNumber}: Department is required.`,
    );
  }

  if (
    !Number.isInteger(yearValue) ||
    yearValue < 1 ||
    yearValue > 4
  ) {
    errors.push(
      `Row ${rowNumber}: Year must be between 1 and 4.`,
    );
  }

  if (!section) {
    errors.push(
      `Row ${rowNumber}: Section is required.`,
    );
  }

  if (errors.length > 0) {
    return { errors };
  }

  return {
    student: {
      fullName,
      email,
      registerNumber,
      department,
      year: yearValue,
      section,
    },
    errors: [],
  };
}

export default {
  fetch: withSupabase(
    { auth: "user" },
    async (req, ctx) => {
      if (req.method !== "POST") {
        return errorResponse(
          "Method not allowed.",
          405,
        );
      }

      const callerId =
        ctx.userClaims?.id;

      if (!callerId) {
        return errorResponse(
          "Authentication required.",
          401,
        );
      }

      try {
        /*
         * -------------------------------------------------------
         * 1. Verify caller is the active Administrator
         * -------------------------------------------------------
         */

        const {
          data: callerProfile,
          error: callerProfileError,
        } = await ctx.supabaseAdmin
          .from("profiles")
          .select(
            "id, role, is_active",
          )
          .eq("id", callerId)
          .single();

        if (
          callerProfileError ||
          !callerProfile
        ) {
          return errorResponse(
            "Administrator profile not found.",
            403,
          );
        }

        if (
          callerProfile.role !== "admin" ||
          !callerProfile.is_active
        ) {
          return errorResponse(
            "Only the active Administrator can import students.",
            403,
          );
        }

        /*
         * -------------------------------------------------------
         * 2. Verify exactly one Administrator exists
         * -------------------------------------------------------
         */

        const {
          count: adminCount,
          error: adminCountError,
        } = await ctx.supabaseAdmin
          .from("profiles")
          .select(
            "id",
            {
              count: "exact",
              head: true,
            },
          )
          .eq("role", "admin");

        if (adminCountError) {
          console.error(
            "Administrator count check failed:",
            adminCountError,
          );

          return errorResponse(
            "Unable to verify Administrator status.",
            500,
          );
        }

        if (adminCount !== 1) {
          return errorResponse(
            "System Administrator integrity check failed. Exactly one Administrator must exist.",
            409,
          );
        }

        /*
         * -------------------------------------------------------
         * 3. Read request
         * -------------------------------------------------------
         */

        let body: {
          students?: unknown;
        };

        try {
          body = await req.json();
        } catch {
          return errorResponse(
            "Invalid JSON request.",
          );
        }

        if (
          !Array.isArray(body.students)
        ) {
          return errorResponse(
            "The students field must be an array.",
          );
        }

        if (
          body.students.length === 0
        ) {
          return errorResponse(
            "At least one student row is required.",
          );
        }

        /*
         * -------------------------------------------------------
         * 4. Validate every row BEFORE creating anything
         * -------------------------------------------------------
         */

        const validatedStudents: ValidatedStudent[] = [];
        const validationResults: BulkStudentImportRowResult[] = [];

        const seenEmails =
          new Set<string>();

        const seenRegisterNumbers =
          new Set<string>();

        for (
          let index = 0;
          index < body.students.length;
          index += 1
        ) {
          const rowNumber = index + 2;

          const input =
            body.students[index];

          const {
            student,
            errors,
          } = validateStudent(
            (
              input &&
              typeof input === "object"
            )
              ? (input as BulkStudentInput)
              : {},
            rowNumber,
          );

          const rowErrors = [
            ...errors,
          ];

          if (student) {
            if (
              seenEmails.has(
                student.email,
              )
            ) {
              rowErrors.push(
                `Row ${rowNumber}: Duplicate email in this import.`,
              );
            }

            if (
              seenRegisterNumbers.has(
                student.registerNumber,
              )
            ) {
              rowErrors.push(
                `Row ${rowNumber}: Duplicate register number in this import.`,
              );
            }

            seenEmails.add(
              student.email,
            );

            seenRegisterNumbers.add(
              student.registerNumber,
            );
          }

          if (
            rowErrors.length > 0
          ) {
            validationResults.push({
              rowNumber,
              success: false,
              fullName:
                student?.fullName ??
                cleanString(
                  (
                    input as BulkStudentInput
                  )?.fullName,
                ),
              email:
                student?.email ??
                cleanString(
                  (
                    input as BulkStudentInput
                  )?.email,
                ).toLowerCase(),
              registerNumber:
                student?.registerNumber ??
                cleanString(
                  (
                    input as BulkStudentInput
                  )?.registerNumber,
                ),
              error:
                rowErrors.join(" "),
            });
          } else if (student) {
            validatedStudents.push(
              student,
            );
          }
        }

        /*
         * Never create anything when request validation fails.
         */

        if (
          validationResults.length > 0
        ) {
          return Response.json({
            success: false,
            totalRows:
              body.students.length,
            successCount: 0,
            failureCount:
              validationResults.length,
            results:
              validationResults,
            error:
              "Import validation failed. No student accounts were created.",
          });
        }

        /*
         * -------------------------------------------------------
         * 5. Check duplicates against existing profiles
         * -------------------------------------------------------
         */

        const emails =
          validatedStudents.map(
            (student) =>
              student.email,
          );

        const registerNumbers =
          validatedStudents.map(
            (student) =>
              student.registerNumber,
          );

        const {
          data: existingEmailProfiles,
          error: existingEmailError,
        } = await ctx.supabaseAdmin
          .from("profiles")
          .select(
            "id, email, register_number",
          )
          .in(
            "email",
            emails,
          );

        if (existingEmailError) {
          console.error(
            "Existing email check failed:",
            existingEmailError,
          );

          return errorResponse(
            "Unable to check existing student accounts.",
            500,
          );
        }

        if (
          existingEmailProfiles &&
          existingEmailProfiles.length > 0
        ) {
          const existingEmails =
            new Set(
              existingEmailProfiles.map(
                (profile) =>
                  profile.email
                    .trim()
                    .toLowerCase(),
              ),
            );

          return errorResponse(
            `Import rejected because one or more college emails already exist: ${emails
              .filter((email) =>
                existingEmails.has(
                  email,
                ),
              )
              .join(", ")}`,
            409,
          );
        }

        const {
          data: existingRegisterProfiles,
          error: existingRegisterError,
        } =
          await ctx.supabaseAdmin
            .from("profiles")
            .select(
              "id, email, register_number",
            )
            .in(
              "register_number",
              registerNumbers,
            );

        if (existingRegisterError) {
          console.error(
            "Existing register check failed:",
            existingRegisterError,
          );

          return errorResponse(
            "Unable to check existing register numbers.",
            500,
          );
        }

        if (
          existingRegisterProfiles &&
          existingRegisterProfiles.length >
            0
        ) {
          const existingRegisters =
            new Set(
              existingRegisterProfiles
                .map(
                  (profile) =>
                    profile.register_number,
                )
                .filter(
                  (
                    value,
                  ): value is string =>
                    typeof value ===
                    "string",
                ),
            );

          return errorResponse(
            `Import rejected because one or more register numbers already exist: ${registerNumbers
              .filter((registerNumber) =>
                existingRegisters.has(
                  registerNumber,
                ),
              )
              .join(", ")}`,
            409,
          );
        }

        /*
         * -------------------------------------------------------
         * 6. Create each student
         * -------------------------------------------------------
         */

        const results: BulkStudentImportRowResult[] =
          [];

        for (
          let index = 0;
          index <
          validatedStudents.length;
          index += 1
        ) {
          const student =
            validatedStudents[index];

          const rowNumber =
            index + 2;

          let createdUserId:
            | string
            | null = null;

          let createdProfileId:
            | string
            | null = null;

          try {
            /*
             * Create Supabase Auth user.
             *
             * Password is intentionally returned only in
             * this response and is NEVER stored in profiles
             * or members.
             */

            const {
              data: authData,
              error: authError,
            } =
              await ctx.supabaseAdmin.auth.admin.createUser(
                {
                  email:
                    student.email,
                  password: "123",
                  email_confirm: true,
                  user_metadata: {
                    full_name:
                      student.fullName,
                    role: "student",
                    register_number:
                      student.registerNumber,
                    department:
                      student.department,
                    year: student.year,
                    section:
                      student.section,
                  },
                },
              );

            if (
              authError ||
              !authData.user
            ) {
              throw new Error(
                authError?.message ??
                  "Unable to create authentication account.",
              );
            }

            createdUserId =
              authData.user.id;

            /*
             * Create profile.
             */

            const {
              data: profileData,
              error: profileError,
            } =
              await ctx.supabaseAdmin
                .from("profiles")
                .insert({
                  id: createdUserId,
                  full_name:
                    student.fullName,
                  email:
                    student.email,
                  department:
                    student.department,
                  role: "student",
                  register_number:
                    student.registerNumber,
                  year: student.year,
                  section:
                    student.section,
                  is_active: true,
                  provisioned_by_admin_id:
                    callerId,
                  provisioned_at:
                    new Date().toISOString(),
                })
                .select(
                  "id",
                )
                .single();

            if (
              profileError ||
              !profileData
            ) {
              throw new Error(
                profileError?.message ??
                  "Unable to create student profile.",
              );
            }

            createdProfileId =
              profileData.id;

            /*
             * Create library membership.
             *
             * Student:
             * member ID = full register number
             * maximum books = 2
             */

            const {
              data: memberData,
              error: memberError,
            } =
              await ctx.supabaseAdmin
                .from("members")
                .insert({
                  profile_id:
                    createdProfileId,
                  member_code:
                    student.registerNumber,
                  membership_type:
                    "student",
                  max_books: 2,
                  is_active: true,
                  expiry_date:
                    null,
                })
                .select(
                  "id",
                )
                .single();

            if (
              memberError ||
              !memberData
            ) {
              throw new Error(
                memberError?.message ??
                  "Unable to create library membership.",
              );
            }

            results.push({
              rowNumber,
              success: true,
              fullName:
                student.fullName,
              email:
                student.email,
              registerNumber:
                student.registerNumber,
              userId:
                createdUserId,
              memberId:
                memberData.id,
              initialPassword:
                "123",
            });
          } catch (cause) {
            console.error(
              `Bulk import failed for row ${rowNumber}:`,
              cause,
            );

            /*
             * Roll back membership/profile/auth
             * when a later step fails.
             */

            if (
              createdProfileId
            ) {
              await ctx.supabaseAdmin
                .from("members")
                .delete()
                .eq(
                  "profile_id",
                  createdProfileId,
                );

              await ctx.supabaseAdmin
                .from("profiles")
                .delete()
                .eq(
                  "id",
                  createdProfileId,
                );
            }

            if (
              createdUserId
            ) {
              await ctx.supabaseAdmin.auth.admin.deleteUser(
                createdUserId,
              );
            }

            results.push({
              rowNumber,
              success: false,
              fullName:
                student.fullName,
              email:
                student.email,
              registerNumber:
                student.registerNumber,
              error:
                cause instanceof Error
                  ? cause.message
                  : "Unable to create student.",
            });
          }
        }

        /*
         * -------------------------------------------------------
         * 7. Return result report
         * -------------------------------------------------------
         */

        const successCount =
          results.filter(
            (result) =>
              result.success,
          ).length;

        const failureCount =
          results.filter(
            (result) =>
              !result.success,
          ).length;

        return Response.json({
          success:
            failureCount === 0,
          totalRows:
            validatedStudents.length,
          successCount,
          failureCount,
          results,
        });
      } catch (error) {
        console.error(
          "Bulk student import error:",
          error,
        );

        return errorResponse(
          "An unexpected error occurred during bulk student import.",
          500,
        );
      }
    },
  ),
};