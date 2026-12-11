import { passwordProblem } from "../../shared/account.ts";

/** Read at startup, after the local environment has been loaded. Never log the value. */
export function demoPassword(): string {
  const password = process.env.ANIVAYA_DEMO_PASSWORD;
  if (!password) {
    throw new Error("Configure ANIVAYA_DEMO_PASSWORD in the local .env or backend secrets before enabling demo accounts.");
  }
  if (password.length > 256 || passwordProblem(password)) {
    throw new Error("ANIVAYA_DEMO_PASSWORD must contain 8–256 characters, including an uppercase letter, a lowercase letter and a special character.");
  }
  return password;
}
