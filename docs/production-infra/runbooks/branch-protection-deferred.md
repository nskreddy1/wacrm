# Runbook: deferred branch protection (GitHub Pro gap)

**Status:** OPEN GAP — deferred by decision on repo split (Task 8/9).
**Repo:** `nskreddy1/auxelon-app` (private)

## What is missing and why

Three controls could not be applied because `nskreddy1/auxelon-app` is a
**private repo on the GitHub Free plan**. All three are Pro/Team/Enterprise
features on private repositories; the API returns `HTTP 403 Upgrade to GitHub
Pro or make this repository public to enable this feature.`

| Control | State | Blocker |
| --- | --- | --- |
| `main` branch protection (required status checks) | NOT APPLIED | Pro-only on private repos |
| `prod` ruleset (`deletion`, `non_fast_forward`) | NOT APPLIED | Pro-only on private repos |
| `production` / `db-production` required reviewers | PARTIAL — environments exist, reviewer gate stripped | Pro-only on private repos |

### What still works today

- Both environments **do exist**, so `promote-to-prod.yml` resolves its
  `environment:` blocks and reads env-scoped secrets/vars normally.
- Secret isolation still holds: `SUPABASE_DB_URL` lives **only** in
  `db-production`, so app-deploy jobs cannot read it.
- CI still runs on every PR; it is simply **advisory** — nothing mechanically
  blocks a merge or a force-push until the rules below are applied.

**Residual risk:** `main` accepts direct pushes and red CI; `prod` accepts
force-push and deletion. Until this is closed, branch integrity is convention
only, enforced by reviewer discipline rather than by GitHub.

## How to close the gap

Upgrade the account to **GitHub Pro**, then run the block below. It is
idempotent — safe to re-run.

```bash
set -a && source /vercel/share/.env.project && set +a
export GH_TOKEN="$GITHUB_PAT"
R=nskreddy1/auxelon-app
REVIEWER_ID=47708056   # nskreddy1

# 1. Restore required reviewers on both deploy gates
for ENV_NAME in production db-production; do
  gh api -X PUT "repos/$R/environments/$ENV_NAME" --input - <<JSON
{ "reviewers": [ { "type": "User", "id": $REVIEWER_ID } ],
  "deployment_branch_policy": null }
JSON
done

# 2. Protect main
gh api -X PUT "repos/$R/branches/main/protection" --input - <<'JSON'
{
  "required_status_checks": {
    "strict": true,
    "contexts": ["CI / check", "Security / security", "AI Review / review"]
  },
  "enforce_admins": true,
  "required_pull_request_reviews": { "required_approving_review_count": 0 },
  "restrictions": null,
  "allow_force_pushes": false,
  "allow_deletions": false
}
JSON

# 3. Protect prod
gh api -X POST "repos/$R/rulesets" --input - <<'JSON'
{
  "name": "prod-bot-only",
  "target": "branch",
  "enforcement": "active",
  "conditions": { "ref_name": { "include": ["refs/heads/prod"], "exclude": [] } },
  "rules": [ { "type": "deletion" }, { "type": "non_fast_forward" } ],
  "bypass_actors": []
}
JSON
```

### Verify

```bash
gh api "repos/$R/branches/main/protection" --jq '.required_status_checks.contexts'
gh api "repos/$R/rulesets" --jq '.[].name'
gh api "repos/$R/environments" --jq '.environments[] | {name, reviewers: (.protection_rules[]?|select(.type=="required_reviewers")|.reviewers|length)}'
```

## Two deviations from `scripts/infra/task9-github-settings.sh`

Apply the block above, **not** the original script. It contains two settings
that would break this repo:

1. **`Architecture / architecture` removed from required contexts.**
   The script lists four required checks, but no Architecture workflow exists
   in this repo — only `ci.yml` (`CI / check`), `security.yml`
   (`Security / security`) and `ai-review.yml` (`AI Review / review`).
   Requiring a check that no workflow ever reports would leave every PR
   permanently pending and unmergeable. Re-add it only once an
   `Architecture` workflow actually exists and has reported once.

2. **No `update` rule on the `prod` ruleset.**
   `promote-to-prod.yml` pushes to `prod` using the default `GITHUB_TOKEN`,
   not a GitHub App installation token. There is therefore no `Integration`
   actor to put in `bypass_actors`, and an `update` rule would block the
   promotion workflow itself. `deletion` + `non_fast_forward` give the
   protection that matters (no history rewrite, no accidental delete) while
   still allowing the fast-forward promotion push.

## Alternative: make the repo public

Making `auxelon-app` public enables all three controls at no cost, but
publishes the full CRM source and all 203 branches of history. Rejected —
this is a private commercial codebase.
