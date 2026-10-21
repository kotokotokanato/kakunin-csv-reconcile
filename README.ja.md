# KAKUNIN CSV Reconcile

CSV更新後のデータが、指示どおりに変わり、保護する列が維持されているかを検査する小さなJavaScriptライブラリです。

**バージョン0.1.0のソースを[GitHub](https://github.com/kotokotokanato/kakunin-csv-reconcile)でMITライセンスとして公開しています。** npmには未公開です。`private: true`でnpmへの公開を止めています。npm上のパッケージ名は確保していません。

## 特徴

- 更新指示・変更前・変更後の3つを照合。
- 複合キー、重複キー、意図しない追加・削除・変更、保護列の変更を検出。
- 商品コードなどの先頭ゼロを保持。小数は浮動小数点に変換せず比較。
- 一致、不一致、入力不正、確認不足を区別。
- 実行時の外部依存・AI接続・通信なし。
- ES Modules、CommonJS、TypeScript、ブラウザ用の入口を用意。

## 動かす

Node.js 22以上で実行します。

```sh
npm ci --ignore-scripts
npm run check
npm run example
```

別プロジェクトから試す場合は、ここで`npm pack --ignore-scripts`を実行し、生成したtgzを利用先で`npm install /path/to/kakunin-csv-reconcile-0.1.0.tgz`します。npmレジストリへの公開は必要ありません。

具体例は[examples/reconcile.mjs](examples/reconcile.mjs)。架空の在庫データについて、数量だけを変更した結果が`MATCH`、別商品の価格まで変えた結果が`MISMATCH / protected-change`になることを確認できます。

## 最小例

```js
import { parseCSV, compare } from 'kakunin-csv-reconcile';

const expected = parseCSV('sku,price\n001,100.00').rows;
const actual = parseCSV('sku,price\n001,100').rows;

const result = compare({
  expected, actual,
  config: {
    scope: 'targets',
    keyFields: ['sku'],
    fields: [{ key: 'price', type: 'decimal', required: true }],
    scopeConfirmed: true,
    timeConfirmed: true,
  },
});
console.log(result.status); // MATCH
```

`scopeConfirmed`と`timeConfirmed`は、対象範囲・出力時点を利用者が確認したという入力です。ライブラリがその事実を自動確認するものではありません。

## 結果の意味

| status | 意味 |
| --- | --- |
| `MATCH` | 指定条件が一致し、必要な確認も揃っている |
| `MISMATCH` | 差異あり。確認不足が同時にある場合もある |
| `INVALID` | 入力や設定が不正、または保護列を変える指示がある |
| `INSUFFICIENT` | 差異は見つからないが、変更前データや確認が足りない |

成功扱いにするのは`MATCH`だけです。`issues`と`errors`を両方確認してください。エラー文言は日本語で、文字列そのものは固定の識別コードではありません。

## 使う前に知っておくこと

- `targets`は指示にあるキーを検査。`ledger`は変更前データに指示の追加・更新を反映した台帳全体を検査します。
- `ledger`と保護列の指定には`before`が必要です。保護列は指示対象外でも既存行の値を検査しますが、`targets`では対象外行の削除は検出しません。
- 指定した比較列は、各入力行に存在する必要があります。`required`は主に空欄の許可を指定します。
- `decimal`は符号・指数・桁区切りなしの0以上の小数。空欄は不可。`text`と`date`の空欄は`required: true`で禁止できます。
- CSV読取は5,000データ行・JavaScript文字列の500万コード単位まで。直接渡す行配列にはこの上限を適用しません。文字コードの変換は呼び出し側で行います。
- `mapRows`の`_row`は内部用です。複数行を含むCSVでも、物理行ではなく見出しを含めた論理的な行番号です。
- `toCSV`は数式対策として一部の文字列の先頭にアポストロフィを追加します。値が変わるため、完全な往復変換には使わないでください。
- 指定していない列、元データの正しさ、実システムへの反映、顧客の承認は判定しません。

完全なAPI仕様と保護列の型推定などの互換仕様は[英語README](README.md)を参照してください。

元製品の照合処理は変更せず、ライブラリとしての入口・型定義・説明・配布物検査を追加しています。第三者による採用実績はまだありません。
