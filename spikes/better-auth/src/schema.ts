import { integer, sqliteTable, text } from 'drizzle-orm/sqlite-core'

const id = () => text().primaryKey()
const required = () => text().notNull()
const date = () => integer({ mode: 'timestamp_ms' })
const timestamps = () => ({ createdAt: date().notNull(), updatedAt: date().notNull() })
const owner = () => required().references(() => user.id, { onDelete: 'cascade' })

export const user = sqliteTable('user', {
  id: id(), name: required(), email: required().unique(),
  emailVerified: integer({ mode: 'boolean' }).notNull(),
  image: text(), username: text().unique(), displayUsername: text(), ...timestamps(),
})
export const session = sqliteTable('session', {
  id: id(), userId: owner(), token: required().unique(), expiresAt: date().notNull(),
  ipAddress: text(), userAgent: text(), ...timestamps(),
})
export const account = sqliteTable('account', {
  id: id(), userId: owner(), accountId: required(), providerId: required(),
  accessToken: text(), refreshToken: text(), idToken: text(), scope: text(),
  accessTokenExpiresAt: date(), refreshTokenExpiresAt: date(), password: text(), ...timestamps(),
})
export const verification = sqliteTable('verification', {
  id: id(), identifier: required(), value: required(), expiresAt: date().notNull(), ...timestamps(),
})
export const rateLimit = sqliteTable('rateLimit', {
  id: id(), key: required().unique(), count: integer().notNull(), lastRequest: integer().notNull(),
})
