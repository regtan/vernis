export type Actor =
  | { kind: "user"; userId: string; displayName: string }
  | { kind: "guest"; guestHash: string };

export interface Mailer {
  send(message: {
    to: string;
    subject: string;
    text: string;
    html: string;
  }): Promise<void>;
}

/** 配信できない場合はnull */
export interface ContentResolver {
  resolve(contentKey: string): Promise<{ objectKey: string } | null>;
}
