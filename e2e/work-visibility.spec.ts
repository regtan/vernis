import { expect, test } from "./fixtures/account";
import { setVisibility } from "./fixtures/ops";
import {
  comments,
  openAsGuest,
  openFeedback,
  postComment,
  publish,
  react,
  reaction,
  versionHtml,
  workFrame,
} from "./fixtures/work";

test("TC-11-E02 非公開の作品はどの経路でも見られず、解除すると元に戻る", async ({
  page: owner,
  newContext,
}) => {
  const work = await publish(owner, versionHtml(1), versionHtml(2));
  const guest = await openAsGuest(newContext, work.url);
  await postComment(guest, "感想", "ゲストA");
  await react(guest, "いいね", 0);
  const api = `/api/v1/shared/${work.url.split("/").at(-1)}`;
  const { versions } = await (await guest.request.get(api)).json();
  expect(versions).toHaveLength(2);
  const paths = [
    api,
    `${api}/comments`,
    `${api}/reactions`,
    ...versions.map(({ contentUrl }: { contentUrl: string }) => contentUrl),
  ];
  const statuses = () =>
    Promise.all(
      paths.map(async (path) => (await guest.request.get(path)).status()),
    );
  expect(await statuses()).toEqual([200, 200, 200, 200, 200]);

  await setVisibility(work.url, true);
  expect(await statuses()).toEqual([404, 404, 404, 404, 404]);
  await guest.reload();
  await expect(
    guest.getByRole("heading", { name: "Dropを表示できません" }),
  ).toBeVisible();
  await expect(guest.getByText("感想")).toHaveCount(0);
  await owner.goto("/works");
  await expect(owner.getByText("非公開", { exact: true })).toBeVisible();

  await setVisibility(work.url, false);
  await guest.reload();
  await expect(workFrame(guest).getByText("版の目印2。")).toBeVisible();
  await openFeedback(guest);
  await expect(comments(guest)).toContainText("感想");
  await expect(reaction(guest, "いいね", 1)).toHaveAttribute(
    "aria-pressed",
    "true",
  );
});
