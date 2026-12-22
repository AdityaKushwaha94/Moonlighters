# Fix task 13: remove two regular expressions SonarQube flagged

SonarQube rule S8786 flags `replace(/\/+$/, "")` in `src/fix/github.ts` and `src/fix/sonar.ts`:
it can backtrack on a long run of slashes.

Change only `src/fix/github.ts` and `src/fix/sonar.ts`. Do not read `node_modules`. Do not change
any test file.

In each file, replace that one `replace(/\/+$/, "")` call with a small local function that uses
no regular expression:

```ts
function withoutTrailingSlashes(url: string): string {
  let end = url.length;
  while (end > 0 && url[end - 1] === "/") end -= 1;
  return url.slice(0, end);
}
```

Keep everything else as it is.

## Done when

`node --test test/fix/github.test.ts test/fix/sonar.test.ts` and `npm run typecheck` pass, and
`grep -n "replace(/" src/fix/github.ts src/fix/sonar.ts` prints nothing.
