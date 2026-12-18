# CI/CD templates (trackable project assets)

These files are deliberately kept outside `.codex/` and `.agents/` so they can be reviewed and committed. Unlike local Codex instructions, CI workflows must be in the repository for GitHub Actions to execute them.

## Quality-gates template

1. Confirm the actual default branch name and edit `github-actions/quality-gates.yml.template` if needed.
2. Create `scripts/ci.sh` (or `scripts/ci.ps1`) from the matching script template.
3. Replace the example commands with the exact commands used by this repository. Do not leave placeholder commands.
4. Copy the customized workflow to `.github/workflows/quality-gates.yml`.
5. Open a pull request and verify the workflow executes the intended checks.

The workflow fails when no CI entrypoint exists. This is intentional: an unconfigured check must not appear green.

## CodeQL template

1. Customize the `languages` list for the languages actually present in the repository.
2. Review GitHub Advanced Security availability and repository permissions.
3. Copy the customized file to `.github/workflows/codeql.yml`.
4. Review alerts and tune the configuration based on real findings; do not suppress alerts without documented justification.

## Protect deployments

These templates do not deploy. Configure deployments separately using protected GitHub Environments, required reviewers, least-privilege credentials, and explicit release approvals. Never expose deployment secrets to untrusted pull-request workflows.
