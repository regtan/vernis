import { betterAuth } from 'better-auth'
import { drizzleAdapter } from 'better-auth/adapters/drizzle'
import { username } from 'better-auth/plugins/username'
import { drizzle } from 'drizzle-orm/d1'
import * as schema from './schema'

export type Env = {
  DB: D1Database
  SPIKE_KEY?: string
  BETTER_AUTH_SECRET: string
  DISABLE_RATE_LIMIT?: string
}

export function createAuth(env: Env, baseURL: string, ctx: Pick<ExecutionContext, 'waitUntil'>) {
  let calls = 0
  const record = async () => { calls++ }
  const mailRule = { window: 60, max: 3 }
  const auth = betterAuth({
    baseURL, secret: env.BETTER_AUTH_SECRET,
    database: drizzleAdapter(drizzle(env.DB), { provider: 'sqlite', schema, transaction: false }),
    plugins: [username({
      immutableUsername: true, minUsernameLength: 3, maxUsernameLength: 30,
      usernameValidator: value => /^[A-Za-z0-9_-]{3,30}$/.test(value),
    })],
    emailAndPassword: {
      enabled: true, autoSignIn: true, requireEmailVerification: false,
      revokeSessionsOnPasswordReset: true,
      sendResetPassword: async ({ user }) => { if (user.emailVerified) await record() },
    },
    emailVerification: { sendOnSignUp: true, sendVerificationEmail: record },
    user: { changeEmail: { enabled: true } },
    advanced: {
      ipAddress: { ipAddressHeaders: ['cf-connecting-ip'] },
      backgroundTasks: { handler: task => ctx.waitUntil(task) },
    },
    rateLimit: {
      enabled: env.DISABLE_RATE_LIMIT !== 'true', storage: 'database',
      customRules: {
        '/sign-in/username': { window: 10, max: 3 },
        '/request-password-reset': mailRule, '/send-verification-email': mailRule,
      },
    },
    disabledPaths: ['/sign-up/email', '/sign-in/email', '/is-username-available', '/update-user'],
  })
  return { auth, mailCalls: () => calls }
}
