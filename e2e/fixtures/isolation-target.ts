/** 攻撃を模したテストを、手元の環境以外には向けない */
export function assertLoopback(...urls: string[]) {
  for (const url of urls) {
    const { hostname, protocol } = new URL(url);
    if (
      protocol !== "http:" ||
      !["localhost", "127.0.0.1", "[::1]"].includes(hostname)
    )
      throw new Error("隔離のテストは、手元の環境にだけ実行できます");
  }
}
