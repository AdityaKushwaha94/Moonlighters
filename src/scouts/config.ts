// What the scouts run in the target. Edit these values to point at another repository.
// "{source}" in a command is replaced with sourceDir.
export const config = {
  sourceDir: "mealie",
  commentedCode: {
    command: ["uv", "run", "ruff", "check", "--select", "ERA001", "--output-format", "json", "."]
  },
  unusedCode: {
    command: ["uvx", "vulture@2.16", "{source}", "tests", "--min-confidence", "60"]
  },
  // fixRules: the rule keys the crew may fix overnight. While empty, findings are only reported.
  sonar: { host: "https://sonarcloud.io", pageSize: 500, fixRules: [] as string[] }
};
