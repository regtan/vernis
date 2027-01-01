// @vitest-environment jsdom
import {
  act,
  cleanup,
  fireEvent,
  render,
  screen,
} from "@testing-library/react";
import { afterEach, expect, test, vi } from "vitest";
import { ShareButton } from "./ShareButton";

afterEach(() => {
  cleanup();
  vi.useRealTimers();
  vi.unstubAllGlobals();
});

function setup(writeText: () => Promise<void>) {
  vi.stubGlobal("navigator", { clipboard: { writeText } });
  render(<ShareButton shareId="s1" />);
  return screen.getByRole("button", { name: "URLをコピーして共有する" });
}
const url = `${location.origin}/w/s1`;

test("共有URLをコピーし、最後の成功から2秒で案内を消す", async () => {
  vi.useFakeTimers();
  const writeText = vi.fn().mockResolvedValue(undefined);
  const button = setup(writeText);
  for (let i = 0; i < 2; i++) {
    await act(async () => {
      fireEvent.click(button);
    });
    expect(writeText).toHaveBeenCalledWith(url);
    act(() => {
      vi.advanceTimersByTime(1500);
    });
    expect(screen.getByRole("status").textContent).toBe("URLをコピーしました");
  }
  act(() => {
    vi.advanceTimersByTime(500);
  });
  expect(screen.getByRole("status").textContent).toBe("");
});

test("拒否されたらURLを選択し、閉じるボタンとEscapeでフォーカスを戻す", async () => {
  const button = setup(vi.fn().mockRejectedValue(new Error("denied")));
  for (const keyboard of [false, true]) {
    await act(async () => {
      fireEvent.click(button);
    });
    await screen.findByText(url);
    expect(window.getSelection()?.toString()).toBe(url);
    const close = screen.getByRole("button", { name: "閉じる" });
    close.focus();
    if (keyboard) fireEvent.keyDown(close, { key: "Escape" });
    else fireEvent.click(close);
    expect(screen.queryByText(url)).toBeNull();
    expect(document.activeElement).toBe(button);
  }
});
