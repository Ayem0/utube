import { Context } from "effect";

export class AuthService extends Context.Service<AuthService, {}>()(
  "AuthService",
) {}
