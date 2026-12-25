# Semester 7 email alert

The GitHub Action checks the October 2026 Semester 7 result lookup at minute 17 and 47 of each hour (UTC). It sends one email only after two checks show the Semester 7 seat-number and OTP form. HTTP errors or unfamiliar pages do not trigger an alert. It never generates an OTP or fetches a PDF.

## Set up

Add these four **repository secrets** in GitHub → Settings → Secrets and variables → Actions:

- `SIT_PRN`: your PRN, without quotes or spaces
- `ALERT_TO`: the destination email address
- `ALERT_FROM`: an address on a domain verified in Resend, such as `Results <alerts@yourdomain.example>`
- `RESEND_API_KEY`: a Resend API key with Sending access for that domain

Push the workflow and script, then run **SIT Semester 7 result alert** once from GitHub Actions → Run workflow with the test checkbox off. While results are undeclared, the log should show `Monitor status: not-declared` without emailing. To test email delivery, run it manually with **Test email using released April 2026 Semester 6** checked. That run sends a clearly labeled test email, leaves the real alert tag unchanged, and cannot be activated by the schedule. The schedule runs only on the default branch and GitHub may delay or occasionally skip scheduled runs.

After the email is accepted, the Action pushes the `sit-sem7-alerted` tag. Later runs see the tag and skip the portal. If the email succeeds but pushing that tag fails, a later run could repeat the alert; Resend's idempotency key prevents duplicate sends within its 24-hour window. To reset deliberately, delete the remote tag. Stop the checks after release by disabling the workflow or removing its schedule.

Keep the PRN, recipient, and API key out of code and GitHub logs. If the college changes its response HTML, the checker fails closed and needs an update.
