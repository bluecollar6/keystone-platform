---
name: human-pr-review
description: Use for every request to add or change code, tests, configuration or workflows in this repository. Deliver changes on a task branch through a pull request and wait for explicit human approval.
---

1. Before editing, identify the intended base branch and create a task branch from its current remote tip. Preserve unrelated local work. For requested revisions to an existing PR, use its existing branch.
2. Implement the requested changes, run appropriate checks, commit the scoped files and push the branch. Open a PR against the intended base, or update the existing PR. Describe the behavior change, checks and any remaining limitations.
3. Give the user the direct PR URL and wait for explicit human approval of the current revision. Passing checks, silence and bot reviews do not count. Never approve on the human’s behalf, enable auto-merge or move on to merge, deployment or dependent work while approval is pending.
4. If the user is stuck, provide the PR URL again and explain the next review action. They can approve through GitHub or explicitly approve the linked PR and current commit in the conversation, subject to repository protections. If they request changes, push the revisions to the same PR and seek fresh approval.
5. Once the human approves, continue only with actions the user has authorized and honor the repository’s merge requirements.
