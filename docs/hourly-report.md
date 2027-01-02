# Hourly failure reports

[Report failed hourly checks](../.github/workflows/hourly-report.yml) runs at minute 23
of each hour, independently of pull requests. It reads public Woodpecker history for
`hourly` on `main`, and the runs of [browser.yml](../.github/workflows/browser.yml) for pushes to
`main`.
A failed run of either opens a `p1-critical` issue as `github-actions[bot]`.
The owner must triage bot reports. Check the linked runs and close the issue after verifying
the fix. Later failures go into comments while the issue stays open.

Keep the hidden markers in the issue and comments. They record reported run numbers
even after closure. A new failure after closure opens a new issue. A successful run leaves
existing reports alone. If a request fails, check the Actions log. The next scheduled run
reads history and reports again before writing.

To roll back reporting, disable **Report failed hourly checks** in GitHub Actions and cancel
any running report job. Woodpecker continues to run. Re-enable the workflow to resume,
including any unreported failures still in history.
