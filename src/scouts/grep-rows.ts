/** Rows of `git grep -n -z`: `<file>\0<line>\0<text>`, so a path or a text may hold a colon. */
export function parseGrepRows(out: string): { file: string; line: number; text: string }[] {
  return out
    .split("\n")
    .filter(Boolean)
    .map((row) => {
      const [file = "", line = "", ...text] = row.split("\0");
      return { file, line: Number(line), text: text.join("\0") };
    });
}
