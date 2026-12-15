<div align="center">

<img src="docs/logo.svg" width="96" alt="Forkline">

# Forkline

[![npm](https://img.shields.io/npm/v/forkline.svg)](https://www.npmjs.com/package/forkline)

**Git に残るのはコード。Forkline には、選ばなかった案とその理由も残ります。**

[English](README.md) · [简体中文](README.zh-CN.md) · [Deutsch](README.de.md) · **日本語** · [Español](README.es.md) · [Français](README.fr.md) · [한국어](README.ko.md) · [Русский](README.ru.md)

<img src="docs/demo.gif" width="820" alt="Git に残るのはコード。Forkline には、選ばなかった案とその理由も残ります。">

</div>

実装を進めてから、最初の案ではうまくいかないと分かったら？ Forkline なら、別のエージェントに切り替えた後でも、以前の選択肢と判断の根拠をたどれます。

## 1. AI エージェントに設定を依頼する

> https://github.com/Init-Blank-Studio/forkline/blob/main/AGENT_SETUP.md に従ってこのプロジェクトに Forkline を設定し、マップを開いてください。

## 2. デスクトップアプリを試す

[ダウンロード](https://github.com/Init-Blank-Studio/forkline/releases/latest) から Windows x64（`.exe`）または Linux x86_64（`.AppImage`）を選びます。配布ファイルは未署名です。Linux では `chmod +x Forkline-*.AppImage` で実行権限を付けます。

初回起動時に言語を選択します。右上の本のアイコンから、6 つの操作アニメーションをいつでも見直せます。

上部で **日本語** を選び、**デモを試す** をクリックしてスペースキーで再生します。失敗した案を開くと、理由を確認し、次のエージェントへの指示をコピーできます。デモは開くたびに初期化されます。

## 3. 手動でインストールする

Node.js 18 以上と npm を用意し、プロジェクトのフォルダーで次のコマンドを実行します。macOS でも CLI から起動できます。

```bash
npm install -g forkline
forkline setup
forkline init
forkline ui
```

`forkline setup --dry-run` で設定変更を事前に確認できます。設定後、エージェントを再起動して MCP サーバーを読み込んでください。初回起動時に必要に応じて `npx` で Electron を取得します。

## マップの使い方

**?** でショートカットを表示、**A** で整列、**H** で各分岐の末端に移動できます。複数の分岐を同じノードに接続して合流させることもできます。エクスポートから PR 用の Mermaid をコピーするか、PNG を保存します。

**F5** で履歴を更新します。更新ボタンを右クリックすると、プロジェクトごとに 3 分または 5 分間隔の自動更新を設定できます。未確認の会話の抜粋と最近のノード名を対応する Claude Code、Codex、Antigravity の CLI に送るため、ログイン中のアカウントの利用枠を消費します。

イベントは `.forkline/events.jsonl` に保存され、配置は端末に残ります。過去の会話から決定事項を取り込むには `forkline backfill` を使います。

```bash
forkline show --lang ja
forkline resume
forkline context D1.A
forkline export --md
```

[プロトコル](docs/PROTOCOL.md) · [英語の詳細ガイド](README.md) · [MIT](LICENSE)
