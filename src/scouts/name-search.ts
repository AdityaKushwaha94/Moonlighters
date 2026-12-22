import { exec } from "./exec.ts";

/** Every whole-word, literal hit for name in the target's tracked text files. */
export async function nameSearch(
  name: string,
  targetRoot: string
): Promise<{ file: string; line: number; text: string }[]> {
  // -z keeps paths with colons parseable; -I skips binary files. Exit 1 means no hits.
  const out = await exec(["git", "grep", "-nwF", "-z", "-I", "--no-color", "--", name], targetRoot, [0, 1]);
  return out
    .split("\n")
    .filter(Boolean)
    .map((row) => {
      const [file = "", line = "", ...text] = row.split("\0");
      return { file, line: Number(line), text: text.join("\0") };
    });
}
