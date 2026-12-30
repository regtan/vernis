import { usePageTitle } from "../title";

export function WorkDetail() {
  usePageTitle("作品の管理");
  return <h1 className="text-2xl font-bold">作品の管理</h1>;
}
