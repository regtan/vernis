export const LIMITS = {
  htmlBytes: 5_242_880,
  activeVersionsPerWork: 20,
  activeInvitationsPerUser: 5,
  invitationDays: 30,
  titleChars: 100,
  nameChars: 30,
  commentChars: 1000,
  passwordMinChars: 8,
  passwordMaxChars: 128,
  guestCommentsPerMinute: 5,
  feedRefreshMs: 30_000,
} as const;

export const USERNAME_PATTERN = /^[A-Za-z0-9_-]{3,30}$/;

export const REACTIONS = {
  like: "👍",
  love: "❤️",
  fire: "🔥",
  laugh: "😂",
  think: "🤔",
  eyes: "👀",
} as const;
