import { z } from "zod";
import { LIMITS, REACTIONS } from "./limits";
import {
  commentBodySchema,
  displayNameSchema,
  guestNameSchema,
  passwordSchema,
  titleSchema,
  usernameSchema,
} from "./validation";

export const isoDateTimeSchema = z.iso.datetime();
export type IsoDateTime = z.infer<typeof isoDateTimeSchema>;

export const errorCodeSchema = z.enum([
  "VALIDATION_ERROR",
  "UNAUTHENTICATED",
  "FORBIDDEN_ORIGIN",
  "NOT_FOUND",
  "INVITATION_INVALID",
  "INVITATION_LIMIT",
  "USERNAME_TAKEN",
  "EMAIL_TAKEN",
  "FILE_TOO_LARGE",
  "FILE_EMPTY",
  "FILE_NOT_HTML",
  "VERSION_LIMIT",
  "LAST_VERSION",
  "VERSION_DELETED",
  "RATE_LIMITED",
  "INTERNAL_ERROR",
]);
export type ErrorCode = z.infer<typeof errorCodeSchema>;
export const apiErrorSchema = z.object({
  error: z.object({
    code: errorCodeSchema,
    message: z.string(),
    fields: z.record(z.string(), z.string()).optional(),
  }),
});
export type ApiError = z.infer<typeof apiErrorSchema>;

export function pageSchema<T extends z.ZodType>(item: T) {
  return z.object({ items: z.array(item), nextCursor: z.string().nullable() });
}
export type Page<T> = z.infer<ReturnType<typeof pageSchema<z.ZodType<T>>>>;

const requiredCode = z.string().trim().min(1, "招待コードを入力してください");
export const signupRequestSchema = z.object({
  invitationCode: requiredCode,
  username: usernameSchema,
  password: passwordSchema,
  displayName: displayNameSchema,
  email: z
    .string()
    .trim()
    .pipe(z.email("メールアドレスを正しく入力してください")),
});
export type SignupRequest = z.infer<typeof signupRequestSchema>;

export const invitationStatusSchema = z.enum([
  "unused",
  "used",
  "revoked",
  "expired",
]);
export type InvitationStatus = z.infer<typeof invitationStatusSchema>;
export const invitationSchema = z.object({
  id: z.string(),
  codeHint: z.string(),
  status: invitationStatusSchema,
  createdAt: isoDateTimeSchema,
  expiresAt: isoDateTimeSchema,
});
export type Invitation = z.infer<typeof invitationSchema>;
export const invitationPageSchema = pageSchema(invitationSchema).extend({
  available: z.int().min(0).max(LIMITS.activeInvitationsPerUser),
});
export type InvitationPage = z.infer<typeof invitationPageSchema>;
export const createdInvitationSchema = invitationSchema.extend({
  code: requiredCode,
});
export type CreatedInvitation = z.infer<typeof createdInvitationSchema>;

const versionNo = z.int().positive();
const count = z.int().nonnegative();
export const ownedVersionSchema = z.object({
  versionNo,
  byteSize: count,
  createdAt: isoDateTimeSchema,
  deleted: z.boolean(),
});
export type OwnedVersion = z.infer<typeof ownedVersionSchema>;
export const ownedWorkSchema = z.object({
  id: z.string(),
  shareUrl: z.url(),
  title: titleSchema,
  latestVersionNo: versionNo,
  commentCount: count,
  reactionCount: count,
  hidden: z.boolean(),
  createdAt: isoDateTimeSchema,
  updatedAt: isoDateTimeSchema,
});
export type OwnedWork = z.infer<typeof ownedWorkSchema>;
export const ownedWorkDetailSchema = ownedWorkSchema.extend({
  versions: z.array(ownedVersionSchema),
});
export type OwnedWorkDetail = z.infer<typeof ownedWorkDetailSchema>;

export const sharedVersionSchema = z.object({
  versionNo,
  contentUrl: z.url(),
  createdAt: isoDateTimeSchema,
});
export type SharedVersion = z.infer<typeof sharedVersionSchema>;
export const sharedWorkSchema = z.object({
  title: titleSchema,
  ownerName: displayNameSchema,
  isOwner: z.boolean(),
  latestVersionNo: versionNo,
  versions: z.array(sharedVersionSchema),
});
export type SharedWork = z.infer<typeof sharedWorkSchema>;

export const reactionKeySchema = z.enum(
  Object.keys(REACTIONS) as (keyof typeof REACTIONS)[],
);
export type ReactionKey = z.infer<typeof reactionKeySchema>;
export const reactionSummarySchema = z.object({
  key: reactionKeySchema,
  count,
  reacted: z.boolean(),
});
export type ReactionSummary = z.infer<typeof reactionSummarySchema>;

export const commentSchema = z.object({
  id: z.string(),
  authorName: displayNameSchema,
  body: commentBodySchema,
  versionNo,
  versionDeleted: z.boolean(),
  createdAt: isoDateTimeSchema,
  canDelete: z.boolean(),
});
export type Comment = z.infer<typeof commentSchema>;
export const createCommentRequestSchema = z.object({
  body: commentBodySchema,
  versionNo,
  guestName: guestNameSchema.optional(),
});
export type CreateCommentRequest = z.infer<typeof createCommentRequestSchema>;
export const guestCommentRequestSchema = createCommentRequestSchema.extend({
  guestName: guestNameSchema,
});

export const updateWorkRequestSchema = z.object({ title: titleSchema });
export type UpdateWorkRequest = z.infer<typeof updateWorkRequestSchema>;
