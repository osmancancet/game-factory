# tooling — reusable ship scripts (from the GeoRush build)

Helpers used to publish via the App Store Connect API. See **../PUBLISH-RUNBOOK.md** for the
full flow. All ASC scripts need these env vars:

    export EXPO_ASC_API_KEY_PATH=~/Downloads/AuthKey_<KEYID>.p8
    export EXPO_ASC_KEY_ID=<KEYID>
    export EXPO_ASC_ISSUER_ID=<ISSUER_UUID>

| file | what it does |
| --- | --- |
| `asc.js` | generic ASC API client: `node asc.js GET|POST|PATCH <path> [bodyFile]` |
| `asc-get.js` | quick GET helper for a path |
| `asc-write-meta.js` | PATCH description/keywords/subtitle/URLs/category (edit IDs+copy inside) |
| `asc-upload-screenshots.js` | upload App Store screenshots (reserve→PUT→commit) |
| `asc-submit.js` | clean drafts → create reviewSubmission → add version → submit for review |
| `promo-render.js` | Playwright: record an HTML/Canvas promo to .webm (→ ffmpeg to MP4) |
| `ios-build.exp` | `expect` driver for the first interactive `eas build -p ios` (creds setup) |

> The IDs/copy inside are GeoRush's — treat them as filled-in examples and swap per app.
