# Scouts 16: drop RUF100 from the lint rules

Change only `src/scouts/config.ts`, and `test/scouts/lint.test.ts` if a test names the rule.
Do not read `node_modules`. Do not open `.env` or `.env.example`.

Remove `"RUF100"` from `config.lint.rules`, and add this comment line directly above `rules`:

```ts
    // Not RUF100: run with only these rules selected, ruff calls every `# noqa` for the target's
    // own rules unused (30 hits on mealie, 28 of them false).
```

Measured on the fork: with RUF100 the scout reports 163 items, 30 of them RUF100. Removing those
suppression comments would break the target's own lint.

## Done when

`node --test test/scouts/lint.test.ts`, `npm test` and `npm run typecheck` pass, and
`grep -c RUF100 src/scouts/config.ts` prints 1 (the comment only).
