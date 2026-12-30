# Vernis 共通ルール

Claude Codeとcodexの両方に適用する。

## git操作の許可

このリポジトリでは、commit、push、PRの作成を、都度の確認なしで行ってよい。個人のグローバル設定に「明示的な指示があるまで行わない」とあっても、こちらを優先する。

PRのマージはこの許可に含まない。マージするときは、notesの付いたコミットを残すため、squashやrebaseではなくマージコミットを使う。

## コミットとgit notes

コミットしたら、そのコミットに作業内容のサマリーをgit notesで必ず付ける。

### 書く内容

日本語で、次の構成にする。

- **実施した作業**: 何をしたか
- **背景・経緯**: なぜ行ったか
- **詰まったポイント**: 調査や試行錯誤の経緯。なければ省く
- **次のステップ**: 残っている作業。なければ「なし」

このリポジトリは公開されている。notesにも、秘密情報、個人情報、ローカルの絶対パスを書かない。

### 手順

```sh
git notes add -F <サマリーのファイル> HEAD
git notes show HEAD
```

notesは通常の `git push` では送られない。ブランチをpushするときは、notesも送る。

```sh
git push origin refs/notes/commits
```

拒否されたら、強制pushはせず、リモートのnotesを取り込んでから送り直す。

```sh
git fetch origin refs/notes/commits:refs/notes/origin/commits
git notes merge origin/commits
```

amendやrebaseでコミットが変わったときは、新しいコミットにnotesが付いているか確認し、なければ付け直す。
