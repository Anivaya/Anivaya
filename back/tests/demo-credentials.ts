import { randomBytes } from "node:crypto";
import { demoAccounts } from "../api/auth.ts";

// Disposable credentials: tests never depend on the password used by a real demo.
export const DEMO_PASSWORD = `Test-${randomBytes(24).toString("hex")}!`;
process.env.ANIVAYA_DEMO_PASSWORD = DEMO_PASSWORD;
export const demoCredentials = { email: demoAccounts[0].email, password: DEMO_PASSWORD };
