export interface Gate {
  status: string;
  conditions: { metric: string; status: string; actual?: string }[];
}

export interface IssueList {
  total: number;
  first: { rule: string; message: string; file: string; line?: number }[];
}

export interface Sonar {
  pullRequestGate(pullRequest: number): Promise<Gate>;
  pullRequestIssues(pullRequest: number): Promise<IssueList>;
  analysedCommit(pullRequest: number): Promise<string | undefined>;
  baseline(): Promise<Record<string, string>>;
}

export interface SonarOptions {
  organization: string;
  projectKey: string;
  token: string;
  baseUrl?: string;
  fetch?: typeof fetch;
}

interface RawCondition {
  metricKey: string;
  status: string;
  actualValue?: string;
}

interface RawIssue {
  rule: string;
  message: string;
  component: string;
  line?: number;
}

interface RawPullRequest {
  key: string;
  analysisDate?: string;
  commit?: { sha?: string };
}

const DEFAULT_BASE_URL = "https://sonarcloud.io";
const TIMEOUT_MS = 30000;
const BASELINE_METRICS = "ncloc,bugs,vulnerabilities,code_smells,security_hotspots,coverage,duplicated_lines_density";

function withoutTrailingSlashes(url: string): string {
  let end = url.length;
  while (end > 0 && url[end - 1] === "/") end -= 1;
  return url.slice(0, end);
}

/** Read-only SonarQube Cloud calls. SonarQube analyses our pull requests by itself. */
export function createSonar(options: SonarOptions): Sonar {
  const { organization, projectKey, token } = options;
  const baseUrl = withoutTrailingSlashes(options.baseUrl ?? DEFAULT_BASE_URL);
  const doFetch = options.fetch ?? fetch;

  async function get<T>(endpoint: string, query: Record<string, string>): Promise<T> {
    const path = `${endpoint}?${new URLSearchParams(query).toString()}`;
    const response = await doFetch(`${baseUrl}${path}`, {
      method: "GET",
      headers: { Authorization: `Bearer ${token}` },
      signal: AbortSignal.timeout(TIMEOUT_MS),
    });
    if (!response.ok) throw new Error(`SonarQube GET ${path} failed: ${response.status}`);
    return (await response.json()) as T;
  }

  return {
    async pullRequestGate(pullRequest) {
      const data = await get<{ projectStatus: { status: string; conditions?: RawCondition[] } }>(
        "/api/qualitygates/project_status",
        { projectKey, pullRequest: String(pullRequest) },
      );
      return {
        status: data.projectStatus.status,
        conditions: (data.projectStatus.conditions ?? []).map((raw) => {
          const condition: Gate["conditions"][number] = { metric: raw.metricKey, status: raw.status };
          if (raw.actualValue !== undefined) condition.actual = raw.actualValue;
          return condition;
        }),
      };
    },

    async pullRequestIssues(pullRequest) {
      const data = await get<{ total: number; issues?: RawIssue[] }>("/api/issues/search", {
        organization,
        componentKeys: projectKey,
        pullRequest: String(pullRequest),
        resolved: "false",
        ps: "10",
      });
      return {
        total: data.total,
        first: (data.issues ?? []).map((raw) => {
          const colon = raw.component.indexOf(":");
          const issue: IssueList["first"][number] = {
            rule: raw.rule,
            message: raw.message,
            file: colon === -1 ? raw.component : raw.component.slice(colon + 1),
          };
          if (raw.line !== undefined) issue.line = raw.line;
          return issue;
        }),
      };
    },

    async analysedCommit(pullRequest) {
      const data = await get<{ pullRequests?: RawPullRequest[] }>("/api/project_pull_requests/list", {
        project: projectKey,
      });
      const entry = (data.pullRequests ?? []).find((raw) => raw.key === String(pullRequest));
      if (entry === undefined || !entry.analysisDate) return undefined;
      return entry.commit?.sha;
    },

    async baseline() {
      const data = await get<{ component: { measures?: { metric: string; value: string }[] } }>(
        "/api/measures/component",
        { component: projectKey, metricKeys: BASELINE_METRICS },
      );
      const result: Record<string, string> = {};
      for (const measure of data.component.measures ?? []) result[measure.metric] = measure.value;
      return result;
    },
  };
}
