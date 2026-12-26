# ACR Helper design

Binding. Change this file first, then the screen. Colors, type, and the logo
rule are in `AGENT-NOTES.md`, "Binding design doc".

## Sizes to design for

Measured in a real Meet call on a laptop, panel open:

| Surface | Size |
|---|---|
| Side panel | about 310 by 443 (up to 357 by 516) |
| Main stage | about 816 by 455 |

A change is not done until every state fits at these sizes:
`node tools/dev/drive.mjs OUT tools/dev/screens.json` (three panels and a
stage) and `tools/stage_screens.sh OUT "row=4&votes=revealed"`.

## Rules

1. **The vote result is visible without scrolling**: the split line, how the
   chair voted, who did not vote, and each choice that got a vote. On a panel
   480px high or less, a choice with no votes is left out. The stage always
   shows all four.
2. **The next step is in the footer**: vote again or decide, record, next
   applicant, generate report. One filled button per view.
3. **Two buttons never share a label.** "Change" changes the decision;
   "Change chair" changes the chair.
4. **The applicant's facts stay on the stage** after votes are revealed:
   scores, profile, and financial aid above the vote strip.
5. **Context is one press away**, never first, and is never called a
   comparison. Counts on the left; score
   context and the averages on the right.
6. **Only essential words.** A state the controls already show gets no
   sentence.
