# 薬局業務日誌

薬局業務日誌をクラウドDB (Firestore) で管理し、どの端末からでも閲覧・修正できるようにするプロジェクト。

- 公開ページ: https://fukuchik05-maker.github.io/pharmacy-log/

本人のGoogleアカウントでログインした場合のみデータを表示する。
コードは公開されているが、データは Firestore のセキュリティルールで保護されている。

## ローカルでの動作確認

```bash
node scripts/dev-server.js
```

http://localhost:8430 で開く。

## 設計

- [設計書](docs/superpowers/specs/2026-08-25-pharmacy-log-db-migration-design.md)
- [フェーズ1 実装計画](docs/superpowers/plans/2026-08-25-phase1-parsers.md)

## 構成

| ディレクトリ | 内容 |
|---|---|
| `src/model/` | データ構造の定義 |
| `src/parse/` | 入力ファイルのパーサー |
| `tests/` | 単体テスト |
| `scripts/` | 実行用スクリプト |

各モジュールは Node とブラウザの双方で動作する。追加の依存パッケージは使用しない。

## テスト

```bash
node tests/daily-log.test.js
```

```bash
node tests/filename.test.js
```

```bash
node tests/hospital-csv.test.js
```

```bash
node tests/accum-csv.test.js
```

```bash
node tests/checklist.test.js
```

```bash
node tests/daily-qr.test.js
```

```bash
node tests/dept-report.test.js
```

```bash
node tests/doctor-field.test.js
```

```bash
node tests/draft-merge.test.js
```

```bash
node tests/entry-sections.test.js
```

```bash
node tests/holidays.test.js
```

```bash
node tests/hospital-import-core.test.js
```

```bash
node tests/month.test.js
```

```bash
node tests/monthly-report.test.js
```

## 実データによる検証

リポジトリには患者情報を含むデータを置かない。手元の実データに対しては次で検証する。

```bash
node scripts/verify-real-data.js "C:/Users/GM/Desktop/業務日誌"
```
