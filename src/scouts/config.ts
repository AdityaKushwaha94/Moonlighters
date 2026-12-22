// Prints the line range of every function and class in the files given as arguments.
// An unreadable or unparsable file is left out, so its items are dropped.
const RANGES_SCRIPT = `
import ast, json, sys
out = {}
for path in sys.argv[1:]:
    try:
        with open(path, "rb") as source:
            tree = ast.parse(source.read())
    except (OSError, SyntaxError, ValueError, RecursionError):
        continue
    out[path] = [
        {"name": n.name, "first": min([n.lineno] + [d.lineno for d in n.decorator_list]), "def": n.lineno, "end": n.end_lineno}
        for n in ast.walk(tree)
        if isinstance(n, (ast.FunctionDef, ast.AsyncFunctionDef, ast.ClassDef))
    ]
print(json.dumps(out))
`;

// What the scouts run in the target. Edit these values to point at another repository.
// "{source}" in a command is replaced with sourceDir.
export const config = {
  sourceDir: "mealie",
  commentedCode: {
    command: ["uv", "run", "ruff", "check", "--select", "ERA001", "--output-format", "json", "."],
    // Regex sources, case-sensitive, matched per line: comments a tool reads, never offered for deletion.
    markers: [
      "CODE_GEN_ID",
      "^\\s*#\\s*END:",
      "^\\s*#\\s*(ruleid|ok|todoruleid|todook|nosemgrep)\\b",
      "\\bnoqa\\b",
      "type:\\s*ignore",
      "pragma:",
      "fmt:\\s*(off|on)",
      "pylint:",
      "mypy:"
    ]
  },
  unusedCode: {
    command: ["uvx", "vulture@2.16", "{source}", "tests", "--min-confidence", "60"],
    // The flagged files are appended.
    rangesCommand: ["uv", "run", "python", "-c", RANGES_SCRIPT]
  },
  // Behaviour-preserving ruff rules beyond the target's own rule set. One finding is one item.
  // "{rules}" in the command is replaced with the rules, joined by commas.
  lint: {
    // Not RUF100: run with only these rules selected, ruff calls every `# noqa` for the target's
    // own rules unused (30 hits on mealie, 28 of them false).
    rules: [
      "RET501", "RET502", "RET503", "RET504", "RET505", "RET506", "RET507",
      "RSE102",
      "PIE790", "PIE804", "PIE810",
      "PLR0402", "PLR1711", "PLR1714", "PLR1730", "PLR5501",
      "PERF102", "PERF401", "PERF402",
      "SIM102", "SIM103", "SIM105", "SIM108", "SIM110", "SIM114", "SIM117", "SIM118", "SIM201", "SIM300", "SIM910",
      "FLY002",
      "FURB110", "FURB188"
    ],
    command: ["uv", "run", "ruff", "check", "{source}", "--select", "{rules}", "--output-format", "json", "--no-fix"]
  },
  // fixRules: the rule keys the crew may fix overnight. While empty, findings are only reported.
  sonar: { host: "https://sonarcloud.io", pageSize: 500, fixRules: [] as string[] },
  // Report only: an extended regex and the pathspecs `git grep` searches for switched-off tests.
  skippedTests: { pattern: "pytest\\.mark\\.(skip|skipif|xfail)|pytest\\.skip\\(|unittest\\.skip", paths: ["*.py"] },
  // Report only: whole words `git grep` reports as notes left in the code, with their age.
  todoNotes: { pattern: "(TODO|FIXME|HACK|XXX)", paths: ["{source}/*.py"] }
};
