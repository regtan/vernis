import { expect, test } from "./fixtures/account";
import {
  openAsGuest,
  openFeedback,
  publish,
  react,
  reaction,
  versionHtml,
} from "./fixtures/work";

const labels = [
  "いいね",
  "大好き",
  "すごい",
  "笑った",
  "考えさせられた",
  "気になる",
];

test("TC-14-01 TC-14-02 6種類を付け、もう一度押すと取り消せる", async ({
  page,
  newContext,
}) => {
  const work = await publish(page, versionHtml(1));
  const other = await openAsGuest(newContext, work.url);
  await react(other, "いいね", 0);
  const guest = await openAsGuest(newContext, work.url);
  await openFeedback(guest);
  await expect(reaction(guest, "いいね", 1)).toHaveAttribute(
    "aria-pressed",
    "false",
  );
  for (const [i, label] of labels.entries())
    await react(guest, label, i === 0 ? 1 : 0);
  await guest.reload();
  await openFeedback(guest);
  for (const [i, label] of labels.entries())
    await expect(reaction(guest, label, i === 0 ? 2 : 1)).toHaveAttribute(
      "aria-pressed",
      "true",
    );
  await react(guest, "いいね", 2);
  await guest.reload();
  await openFeedback(guest);
  await expect(reaction(guest, "いいね", 1)).toHaveAttribute(
    "aria-pressed",
    "false",
  );
  await expect(reaction(guest, "大好き", 1)).toHaveAttribute(
    "aria-pressed",
    "true",
  );
});
