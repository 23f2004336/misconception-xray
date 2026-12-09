# Demo video script (about 2 minutes)

`docs/demo.mp4` is a 52-second silent, captioned version made automatically by
`scripts/capture-demo.mjs --video`. Use this script to record a longer, narrated version
yourself, for example with the Windows Game Bar (Win+Alt+R) or OBS.

**Before recording:** open the app in a fresh browser window (or use *My map → Delete my data*
first), so the map starts empty. Zoom the browser to 110–125% so the maths is easy to read.

| # | Time | On screen | Say |
|---|------|-----------|-----|
| 1 | 0:00 | Landing page | "Students get told *that* an answer is wrong. They rarely find out *why* they believed it was right. Misconception X-Ray finds the mind behind the mistake." |
| 2 | 0:10 | Click **Brackets & signs**, then **X-Ray my working** | "Here is a student's working. Every line is checked against the one before…" |
| 3 | 0:18 | Result: *breaks at step 1* | "…and it pinpoints step 1. Step 2 follows correctly from step 1, so the student's later algebra is fine. The problem is one belief." |
| 4 | 0:28 | Scroll to the misconception card | "It names the belief, squaring each term separately, shows it in the student's own step, explains why it *feels* right, and how to fix it. The same step also dropped a minus sign: it found both mistakes." |
| 5 | 0:45 | **Prove it**: drag the slider to 2, 5, then click the `x = 0` chip | "Prove it: real numbers, live. 25 versus 13, so the two sides are not equal. But at x = 0 they agree. That coincidence is why this mistake survives." |
| 6 | 1:00 | Scroll to the top, click **Powers**, then **X-Ray my working**, then **Was it a one-off? Test yourself** | "Was it a slip or a habit? The Diagnostic Detective investigates." |
| 7 | 1:08 | Question + case board | "Each question is chosen so different beliefs predict different answers. The case board shows the probability of each explanation." |
| 8 | 1:15 | Type the misconception's answer (multiply the powers: for x²·x⁵ type x^10), press Enter | "I'll answer the way this student would…" |
| 9 | 1:22 | Verdict | "Case closed, 99% confident, with the explanation and a numeric proof." |
| 10 | 1:30 | **See my map** | "Everything feeds a personal Misconception Map: what keeps coming back, what is improving, what is secure." |
| 11 | 1:40 | Scroll to the topic map, then point at the privacy footer | "And it is all on the device: no account, no tracking, no AI service calls. Every check is deterministic maths, so it never tells a student that correct work is wrong." |
| 12 | 1:50 | Terminal: `npm test` (496 passing) | "496 tests, including correct workings that must never be flagged." |
| 13 | 1:58 | Back to the landing page | "Misconception X-Ray. Don't just find the mistake. Understand the mind behind it." |

**Tips**

- The Detective's questions are random, so yours may differ. To act out the misconception for
  `xᵐ · xⁿ`, type `x` to the power *m × n*. Use the `^` key for the power.
- If the Detective asks for a second answer, answer it the same way. It closes the case once it
  is 90% sure.
