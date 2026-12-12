# ChangePact

**Check that a JSON update changed what you meant to change, and nothing else.**

A normal diff tells you what changed. A ChangePact contract also tells you what **should have changed but didn't**. Use it before merging an AI-assisted config edit, checking a generated settings file, or moving JSON between environments. The same engine runs in a browser and in CI.

[Try the live demo](https://kavianpcx.github.io/changepact/) · [Download the offline app](https://github.com/kavianpcx/changepact/archive/refs/heads/main.zip) · [See the example](examples/) · [MIT license](LICENSE)

![ChangePact example: two allowed changes, one unexpected change, and one missing required change](docs/preview.webp)

## Try it in 30 seconds

1. Download the ZIP, extract it, and open **index.html**. No account, install, or Internet connection is needed once downloaded.
2. Click **Load example**. It finds an unexpected debug change and a version update that never happened.
3. Paste or select your own **Before**, **After**, and **Contract** files. **Download receipt** gives you a shareable JSON result; counts only by default.

## Write a contract

```json
{
  "allow": ["/service/port"],
  "allowUnder": ["/labels"],
  "require": ["/release/version"]
}
```

- **allow** permits a change at the exact path.
- **allowUnder** permits a change at the path or any descendant.
- **require** both permits and requires an actual change at the exact path.
- Anything not permitted is **unexpected**. An absent required change is **missing**. Omit unused lists.

Paths are [JSON Pointers](https://www.rfc-editor.org/rfc/rfc6901): use `~1` for `/` inside a key, `~0` for `~`, and the empty string for the root. An added or removed object is one change at its own path; nested keys are compared separately only when the object exists on both sides. Arrays are ordered and compared as whole values. Whitespace, object-key order, and equivalent JSON numbers are ignored; duplicate keys are rejected.

## Run the same check in CI

Use Node.js 20+ (no npm install or dependencies):

```bash
node check.cjs before.json after.json pact.json > receipt.json
```

Exit codes: **0** contract met, **1** contract not met, **2** input error. Append `--paths` to include change paths and operation types. Try the included failing fixture with:

```bash
node check.cjs examples/before.json examples/after.json examples/pact.json --paths
```

Use the engine from Node with `const { check, receipt } = require("./pact.js")`. Pass three JSON strings to `check`, then use `receipt(result)` for a counts-only report. `receipt(result, false)` opts into path details.

## Privacy and limits

The browser reads your input locally and writes no input to browser storage. Nothing is uploaded or tracked. Neither receipt format contains config values. **Key names can still be sensitive**, so path output is opt-in. A receipt is a result, not a signature, an audit guarantee, or proof of how files were generated. Use the source ZIP offline when reviewing sensitive snapshots. Do not share screenshots of editor contents.

Each encoded file is limited to 512 KiB, and the parser rejects overly deep or complex inputs. Browser-pasted text has a separate character limit. This version supports strict UTF-8 JSON, not YAML or JSON with comments. It checks where changes occurred, not whether a new value satisfies a schema; use a JSON Schema validator alongside it for value constraints.

## Tests

```bash
node --test tests/pact.test.cjs
# Optional real browser smoke: install Playwright + Chromium first, then:
python3 tests/browser_smoke.py
```

## فارسی

**ChangePact** بهت می‌گه کدوم تغییر JSON مجاز بوده، کدوم بی‌اجازه اتفاق افتاده، و کدوم تغییر لازم اصلاً انجام نشده. ZIP رو کامل استخراج کن، `index.html` رو باز کن و **Load example** رو بزن. برنامه سرویس بیرونی صدا نمی‌زنه. گزارش پیش‌فرض فقط تعداد تغییرات رو داره و مقدار تنظیمات یا اسم کلیدها رو جدا نمی‌فرسته. کد متن‌بازه و تحت مجوز **MIT** منتشر شده.
