# Support — SIMOPS Guard for Jira

**Repository & Issue Tracker:** https://github.com/ZentobeW/codegeast/issues  
**Documentation:** See [README.md](https://github.com/ZentobeW/codegeast/blob/main/README.md)

## Quick Troubleshooting

1. **Workflow Validator is not blocking Jira transitions:**
   - Open your Company-managed Jira project -> **Space/Project Settings** -> **Workflows** -> edit the workflow -> select the incoming transition to **In Progress** (or **Approved**) -> **Add Rule / Validator** -> choose **SIMOPS Guard Approval Gate** -> **Update workflow**.
2. **Testing on a fresh Jira site:**
   - Open **SIMOPS Guard** from the project top tab bar and click **Seed 6 Industrial Permits**.
   - To reset existing demo permits without creating duplicate Jira tickets, click **Reset Demo Windows**.
3. **Enabling Atlassian MCP (`rovo:mcp`) tools:**
   - Open **Atlassian Administration (`admin.atlassian.com`)** -> **Sites** -> select your site -> **Connected apps** -> **SIMOPS Guard** -> enable tool exposure for `check-simops-collision`, `find-safe-window`, and `get-site-simops-summary`.
4. **Reporting bugs or feature requests:**
   - Open a GitHub issue with steps to reproduce at https://github.com/ZentobeW/codegeast/issues.
