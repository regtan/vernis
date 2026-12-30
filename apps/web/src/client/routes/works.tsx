import { usePageTitle } from "../title";

export function Works() {
  usePageTitle("作品一覧");
  return <h1 className="text-2xl font-bold">作品一覧</h1>;
}
