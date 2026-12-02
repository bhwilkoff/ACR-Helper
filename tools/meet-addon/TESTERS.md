# Adding a tester before Google approves the listing

Measured November 19, 2026, with benwilkoff@gmail.com (an account outside
minerva.edu; Minerva's organization did not block it). Up to 100 testers
(the consent screen's limit while the app is in Testing).

For each tester, as the project owner (ben.wilkoff@minerva.edu):

1. **Cloud project roles** (IAM, project `acr-helper`, Grant access):
   - Google Workspace Add-ons Tester (has `gsuiteaddons.deployments.install`)
   - Google Workspace Add-ons Reader (lets the console list the deployment)
   - Viewer (lets the console page load at all)

   The project holds no applicant data; the sheets live in Drive.
2. **Consent screen test user:** Google Auth Platform > Audience > Test
   users > Add users.
3. **Share the spreadsheet** with the tester (view is enough to vote;
   the chair needs edit to record). Use the TEST sheet for testing.

Then the tester, signed in to Chrome as that account:

4. Opens https://console.cloud.google.com/apis/api/appsmarket-component.googleapis.com/googleapps_sdk_gsao?project=acr-helper,
   scrolls to Deployments, and presses **Install** on `acr-helper`
   ("Deployment installed successfully").
5. In a Meet call: Activities > Add-ons > ACR Helper. The first sign-in
   shows Google's permission window once (drive.file), then the file picker
   in the side panel. A tester the sheet isn't shared with presses **Ask the
   chair for access**; the chair presses **Share** in their panel (v0.9.0).

Testers so far (Nov 19, 2026): benwilkoff@gmail.com; samantha@minerva.edu and cintia.kussuda@minerva.edu (roles, test users, and TEST sheet read access all read back). Dec 1, 2026 (roles only, read back with get-iam-policy; consent screen is in production, no sheet shared): gwoodspuckett, msheskin, dwilson, jwilkins, amberfeatherstone (all @minerva.edu) and ben@learningischange.com. Send testers https://acr.humanshaped.org/testers/ for steps 4 and 5.

Measured Dec 1, 2026: ben@learningischange.com, with all three roles (read back), gets "There was an error installing the deployment: permission denied" on Install 15+ minutes after the grant. Not the Marketplace allowlist: its Workspace allows any app (All Users and the Learning is Change OU, read only). Cause unknown; an account in another Workspace organization may not be able to install. benwilkoff@gmail.com could install (Nov 19).

Dec 2, 2026: acr-reviewer@learningischange.com (all three roles read back, Cloud terms accepted) gets the same "permission denied" on Install, so it is every learningischange.com account. Also ruled out: Meet's Supplemental add-ons (Google and third-party both on). learningischange.com Chrome policy changed by Ben's choice so Claude in Chrome can drive its profiles: Developer tools = allow except force-installed (DeveloperToolsAvailability 0, was 2), and chrome://policy added to Blocked URL exceptions.

**Root cause, Dec 2, 2026** (APIs Explorer, projects.deployments.install as acr-reviewer): 403 PERMISSION_DENIED, "Add-ons owned by users outside of your organization may not be installed." Google refuses test installs for any account in a Workspace organization other than the Cloud project's (Minerva). No Admin console setting in the tester's domain changes this (Google Cloud Platform Sharing Options was tried, no effect, put back to Disabled). Testers must be minerva.edu accounts or personal Google accounts (gmail).

Steps 1 to 3 are what the agent can do in the console; step 4 needs the
tester's own signed-in browser; step 5's first Allow is the tester's.
Remove a tester by deleting their roles and test-user entry and unsharing
the sheet.
