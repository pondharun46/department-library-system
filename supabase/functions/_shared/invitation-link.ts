/**
 * Optional redirect origin for generated invitation links.
 * If APP_BASE_URL is unset, Supabase Auth's configured Site URL is used.
 * This is a public URL setting, not an email-provider credential.
 */
export function getInvitationRedirectTo(): string | undefined {
  const configuredUrl = Deno.env.get("APP_BASE_URL")?.trim();
  if (!configuredUrl) return undefined;

  let appUrl: URL;
  try {
    appUrl = new URL(configuredUrl);
  } catch {
    throw new Error("APP_BASE_URL must be a valid application origin.");
  }

  const isLocalDevelopment =
    appUrl.hostname === "localhost" ||
    appUrl.hostname === "127.0.0.1";

  if (
    appUrl.protocol !== "https:" &&
    !(isLocalDevelopment && appUrl.protocol === "http:")
  ) {
    throw new Error("APP_BASE_URL must use HTTPS outside local development.");
  }

  if (
    appUrl.username ||
    appUrl.password ||
    appUrl.pathname !== "/" ||
    appUrl.search ||
    appUrl.hash
  ) {
    throw new Error(
      "APP_BASE_URL must be an origin only, without credentials, paths, query parameters, or fragments.",
    );
  }

  return appUrl.origin;
}

export type InvitationVerificationType = "invite" | "recovery";

/**
 * Wraps the Auth token hash in the app's invitation landing route.
 * The token is placed in a URL fragment, which browsers do not send in the
 * HTTP request for the page. Link-preview crawlers can load the landing page
 * without consuming the one-time Supabase Auth token. The recipient must
 * explicitly press the button to call verifyOtp().
 *
 * Legacy invitation links omit `type` and are interpreted by the app as
 * `invite`. Recovery links include `type=recovery` so the app verifies the
 * token using the correct Auth OTP type.
 */
export function buildInvitationLandingLink(
  redirectTo: string,
  tokenHash: string,
  verificationType: InvitationVerificationType = "invite",
): string {
  if (!tokenHash) {
    throw new Error("Supabase did not return an invitation token hash.");
  }

  if (verificationType !== "invite" && verificationType !== "recovery") {
    throw new Error("The invitation verification type is invalid.");
  }

  const appUrl = new URL(redirectTo);
  const isLocalDevelopment =
    appUrl.hostname === "localhost" ||
    appUrl.hostname === "127.0.0.1";

  if (
    appUrl.protocol !== "https:" &&
    !(isLocalDevelopment && appUrl.protocol === "http:")
  ) {
    throw new Error("The invitation redirect must use HTTPS outside local development.");
  }

  if (appUrl.username || appUrl.password || appUrl.search) {
    throw new Error("The invitation redirect URL is invalid.");
  }

  const encodedTokenHash = encodeURIComponent(tokenHash);
  const typeParameter = verificationType === "recovery"
    ? "&type=recovery"
    : "";

  appUrl.hash = `accept-invitation?token_hash=${encodedTokenHash}${typeParameter}`;
  return appUrl.toString();
}
