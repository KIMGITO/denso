// Starts the backup runner workflow through the GitHub API. GitHub's own schedule is late or skipped
// in busy hours; Cloudflare cron fires on time. If GitHub refuses, the next trigger tries again, and the
// database watchdog rings Telegram if no verified backup exists for 2 hours.

interface Env {
  GITHUB_TOKEN: string;
  RUNNER_REPO: string;
  RUNNER_REF: string;
}

const JOB_BY_CRON: Record<string, string> = {
  '7 * * * *': 'backup',
  '30 1 * * *': 'files',
  '40 2 * * 1': 'restore-test',
};

// Both databases get the same jobs. Each runs in its own GitHub Environment (live / test) with its own
// secrets and bucket, and its own lock, so a slow test run never delays live.
const TARGETS = ['live', 'test'] as const;

async function dispatch(env: Env, job: string, target: string): Promise<Response> {
  return fetch(`https://api.github.com/repos/${env.RUNNER_REPO}/actions/workflows/backup.yml/dispatches`, {
    method: 'POST',
    headers: {
      Authorization: `Bearer ${env.GITHUB_TOKEN}`,
      Accept: 'application/vnd.github+json',
      'X-GitHub-Api-Version': '2022-11-28',
      'User-Agent': 'denso-backup-trigger',
      'Content-Type': 'application/json',
    },
    body: JSON.stringify({ ref: env.RUNNER_REF, inputs: { job, target } }),
  });
}

export default {
  async scheduled(event: ScheduledEvent, env: Env): Promise<void> {
    const job = JOB_BY_CRON[event.cron];
    if (!job) return;
    for (const target of TARGETS) {
      // Test has no Storage S3 key yet, so its files copy would fail every night. Remove this line once the
      // SUPABASE_S3_* secrets are in the runner's "test" environment.
      if (job === 'files' && target === 'test') continue;
      // Try twice: a short GitHub hiccup should not cost an hour.
      for (let attempt = 1; attempt <= 2; attempt++) {
        const res = await dispatch(env, job, target);
        if (res.status === 204) break;
        console.error(`dispatch ${job} ${target} attempt ${attempt}: ${res.status} ${await res.text()}`);
        if (attempt === 1) await new Promise((r) => setTimeout(r, 5000));
      }
    }
  },

  // Open the Worker's address to see it is alive. It never starts anything from a web request.
  async fetch(): Promise<Response> {
    return new Response('denso-backup-trigger: runs on a schedule only.', { status: 200 });
  },
};
