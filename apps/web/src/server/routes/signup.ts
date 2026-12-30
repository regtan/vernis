import { signupRequestSchema } from "@vernis/shared";
import { Hono } from "hono";
import { createAuth } from "../auth/config";
import type { Env } from "../env";
import { failure } from "../errors";
import { limitByIp } from "../rate-limit";
import { InvalidInvitation, signup } from "../services/signup";
import { validate } from "../validate";

export const signupRoutes = new Hono<{ Bindings: Env }>().post(
  "/",
  async (c, next) => {
    await limitByIp(c, c.env.SIGNUP_LIMITER);
    await next();
  },
  validate("json", signupRequestSchema),
  async (c) => {
    // セッションの記録に使うものだけを渡す
    const headers = new Headers();
    for (const name of ["CF-Connecting-IP", "User-Agent"]) {
      const value = c.req.header(name);
      if (value) headers.set(name, value);
    }
    const auth = createAuth(c.env, c.executionCtx).api;
    try {
      const created = await signup(
        c.env.DB,
        auth,
        c.req.valid("json"),
        headers,
      );
      for (const cookie of created.getSetCookie())
        c.header("Set-Cookie", cookie, { append: true });
      return c.body(null, 201);
    } catch (error) {
      if (error instanceof InvalidInvitation)
        return failure(
          c,
          400,
          "INVITATION_INVALID",
          "この招待コードは使えません",
        );
      throw error;
    }
  },
);
