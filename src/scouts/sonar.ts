import type { Item, Scout } from "../contracts.ts";
import { config } from "./config.ts";

interface SonarIssue {
  key: string;
  rule: string;
  severity: string;
  component: string;
  message: string;
  line?: number;
  textRange?: { startLine: number; endLine: number };
}

interface SonarPage {
  paging: { total: number };
  issues: SonarIssue[];
}

/** One Item per issue of one page of api/issues/search. Only rules in fixRules may be fixed. */
export function parseSonarIssues(json: string, fixRules: string[]): Item[] {
  const updatedAt = new Date().toISOString();
  return (JSON.parse(json) as SonarPage).issues.map((issue) => {
    const startLine = issue.textRange?.startLine ?? issue.line ?? 1;
    return {
      id: issue.key,
      chore: "sonar-finding",
      mode: fixRules.includes(issue.rule) ? "fix" : "report",
      // component is "<project key>:<path>".
      file: issue.component.slice(issue.component.indexOf(":") + 1),
      startLine,
      endLine: issue.textRange?.endLine ?? startLine,
      source: { tool: "sonarqube", rule: issue.rule, message: `${issue.severity}: ${issue.message}` },
      status: "queued",
      attempts: 0,
      checks: [],
      updatedAt
    };
  });
}

function env(name: string): string {
  const value = process.env[name];
  if (!value) throw new Error(`${name} is not set`);
  return value;
}

/** The unresolved SonarQube issues of the target project. It ignores targetRoot. */
export function sonarScout(fetchFn: typeof fetch = fetch): Scout {
  return {
    chore: "sonar-finding",
    async find() {
      const token = env("SONAR_TOKEN");
      const key = env("SONAR_PROJECT_KEY_TARGET");
      const { host, pageSize, fixRules } = config.sonar;
      const found: Item[] = [];
      for (let page = 1; ; page++) {
        const url = `${host}/api/issues/search?componentKeys=${encodeURIComponent(key)}&resolved=false&ps=${pageSize}&p=${page}`;
        let body: string;
        try {
          const response = await fetchFn(url, {
            headers: { Authorization: `Bearer ${token}` },
            signal: AbortSignal.timeout(20000)
          });
          if (!response.ok) throw new Error(`HTTP ${response.status}`);
          body = await response.text();
        } catch (error) {
          // fetch quotes an invalid header value in its message, so the token is masked.
          const why = error instanceof Error ? error.message : String(error);
          throw new Error(`SonarQube issue search failed: ${why.replaceAll(token, "***")}`);
        }
        const items = parseSonarIssues(body, fixRules);
        found.push(...items);
        const { total } = (JSON.parse(body) as SonarPage).paging;
        if (found.length >= total) return found;
        // An empty page before the total would otherwise loop for ever.
        if (items.length === 0) throw new Error(`SonarQube returned ${found.length} of ${total} issues`);
      }
    }
  };
}
