import { Button } from "./Button";
import { ErrorNotice } from "./Status";

/** 一覧の失敗と続きの取得。失敗しても、表示済みの行と続きの位置は残る */
export function LoadMore({
  list,
  label = "続きを表示",
}: {
  label?: string;
  list: {
    error: unknown;
    isError: boolean;
    isFetchNextPageError: boolean;
    isFetchingNextPage: boolean;
    hasNextPage: boolean;
    fetchNextPage: () => unknown;
    refetch: () => unknown;
  };
}) {
  if (list.isError && !list.isFetchingNextPage)
    return (
      <ErrorNotice
        error={list.error}
        onRetry={() =>
          void (list.isFetchNextPageError
            ? list.fetchNextPage()
            : list.refetch())
        }
      />
    );
  if (!list.hasNextPage) return null;
  return (
    <Button
      variant="secondary"
      disabled={list.isFetchingNextPage}
      onClick={() => void list.fetchNextPage()}
    >
      {list.isFetchingNextPage ? "読み込んでいます" : label}
    </Button>
  );
}
