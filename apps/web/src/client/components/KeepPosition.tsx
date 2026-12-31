import { Component, createRef, type ReactNode } from "react";

interface Props {
  ids: string[];
  children: ReactNode;
}
type Anchor = { id: string; top: number; panel: HTMLElement } | null;

/**
 * 一覧が入れ替わっても、読んでいる行の位置を保つ。
 * 更新の直前の位置を測れるのはクラスのコンポーネントだけのため、これだけ形が違う
 */
export class KeepPosition extends Component<Props> {
  private readonly root = createRef<HTMLDivElement>();

  private rows() {
    return this.root.current?.querySelectorAll<HTMLElement>("[data-row]") ?? [];
  }

  override getSnapshotBeforeUpdate(previous: Props): Anchor {
    if (previous.ids.join() === this.props.ids.join()) return null;
    const panel = this.root.current?.closest<HTMLElement>(
      "[data-scroll-region]",
    );
    if (!panel || panel.closest("[hidden]")) return null;
    const bounds = panel.getBoundingClientRect();
    const rows = [...this.rows()];
    // 一覧の先頭が見えているときは、上に隠れた行がなく、ずれない
    if (!rows[0] || rows[0].getBoundingClientRect().top >= bounds.top)
      return null;
    const remaining = new Set(this.props.ids);
    for (const row of rows) {
      const { top, bottom } = row.getBoundingClientRect();
      const id = row.dataset.row;
      if (bottom > bounds.top && top < bounds.bottom && id && remaining.has(id))
        return { id, top: top - bounds.top, panel };
    }
    return null;
  }

  override componentDidUpdate(_: Props, __: unknown, anchor: Anchor) {
    if (!anchor || anchor.panel.closest("[hidden]")) return;
    const row = [...this.rows()].find(
      ({ dataset }) => dataset.row === anchor.id,
    );
    if (row)
      anchor.panel.scrollTop +=
        row.getBoundingClientRect().top -
        anchor.panel.getBoundingClientRect().top -
        anchor.top;
  }

  override render() {
    // ブラウザ自身の位置の補正と、二重に動かさない
    return (
      <div ref={this.root} className="[overflow-anchor:none]">
        {this.props.children}
      </div>
    );
  }
}
