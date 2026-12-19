# Synthetic checkout release proof

This test-only branch cannot deploy the application. Do not merge the temporary Vercel and package build guards into `master`. It contains no Jira connection, hosted staging data, or payment integration.

## Reproduce from a clean checkout

```sh
node --test qa/synthetic-checkout-import.test.mjs
npm --prefix qa ci
npm --prefix qa exec -- playwright install --with-deps chromium --only-shell
```

The `Release Signal checkout CI` workflow runs the same Playwright checkout against two local fixtures: `reference` and `drop-discount`. The reference must retain the discount ($115.00); the deliberately faulty checkout must show exactly $130.00 and fail the intended assertion. Both are synthetic. The proof must fail on timeouts, setup errors, unrelated failures, or missing or modified reports.

## Review the evidence

Open the Actions run for the exact commit; download the `synthetic-checkout-proof` artifact for that run and attempt. Its raw directory contains the JSON results, exit statuses, and provenance; its result directory contains the classified proof. Check the run URL and exact SHA in GitHub as well as the artifact. The passing reference is the sole row eligible for the sample CSV. The broken fixture demonstrates a release hold; it is not evidence that a production checkout failed.

A green proof job is not an app release approval. It does not verify hosted sign-in, staging database access, app evidence import, or readiness in production. Never infer a deploy or use production credentials here.
