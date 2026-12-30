import { expect, test } from "vitest";
import { assertLoopback } from "./fixtures/isolation-target";

test("接続先のどれかが外部なら、始める前に中止する", () => {
  const local = "http://localhost:5173";
  expect(() => assertLoopback(local, "http://127.0.0.1:8787")).not.toThrow();
  for (const url of [
    "https://vernis.cc",
    "https://localhost.example.com",
    "http://localhost.example.com",
    "http://localhost@example.com",
    "http://192.0.2.1:8787",
  ]) {
    expect(() => assertLoopback(local, url)).toThrow();
    expect(() => assertLoopback(url, local)).toThrow();
  }
});
