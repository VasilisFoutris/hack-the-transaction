# V5 designs: usability review

Reviewed at 13:50 on 5 December. Covers the canvas pages "V5 · Maria's phone" (6 screens) and "V5 · Shop dashboard" (Check off, Check on, Audit log). The question for each screen: does a person who has never heard of Cosign know what is happening, what to do next and why they can trust it?

## What works

- One clear action per screen, at the bottom where a thumb reaches it. The blue rule holds: blue only on the buttons that sign (Check with my bank, Sign with Touch ID, Approve).
- The progress bar replaces "Step 1 of 6" text and still says it to screen readers.
- The small line under each button answers the worry at that moment: "The key never leaves your phone", "You decide anything outside the mandate".
- The approval screen is the strongest. Price, limit and the €60 gap are all on one card. "Nothing is charged unless you approve" sits right above the two buttons.
- The shop's "Check on" screen tells the scalper story at a glance: one green tile, the rest red, "2 tickets" in blue.

## Problems, most serious first

1. **The facts disagree with the app and with each other.** The judges will see both, so this matters most.

   | Fact | V5 | App and video |
   | --- | --- | --- |
   | Mandate | Up to 2 tickets, at most €60 each, 2 hours | 1 ticket, up to €80, 1 hour |
   | Over the limit | €120 is €60 over a €60 limit | €120 is €40 over an €80 limit |
   | Seat | Tribuna Rossa, row 8 | Tribuna Centrale |
   | Scalper | 34 accounts, 68 tickets | 1,500 accounts, 3,000 tickets (video) |
   | Steps | 6 segments | 7 steps |

   Pick one set and use it everywhere. The app's set already runs and is tested.

2. **Step 3 stops before the agent acts.** The screen shows only a suggested message and a send button. The moment that sells the product is missing: the checks passing one by one (real person, within the limit, ticket 2 of 2) and the meter going to 2 of 2. Add that result state.

3. **Jargon on Maria's screens.** "KYC status", "Identity document", "pseudonyms" and the "Human Pass" chip above the first title mean nothing to a fan. Say "Your bank confirms you are a real person" and "the shop sees a code, never your name". Keep "Human Pass" but explain it once, where she gets it.

4. **"Price change €60 → €120" is wrong.** The price did not change: the agent picked a dearer seat. Say "This seat €120, your limit €60" or show the two numbers side by side without the arrow.

5. **"The shop stopped and asked you".** It was Cosign that stopped the purchase and asked her. The shop only sees the result. Say "Cosign paused it and asked you".

6. **Screen 6 mixes two audiences.** It is titled "What the shop saw" but sits in Maria's phone flow, with a decision log and a pseudonym. Either move it to the shop dashboard, or turn it into Maria's own receipt: "2 of 2 for this match, 1 bought by your agent".

7. **The logo tile in the top right looks like a button.** A blue square with a tick, at the size of a tap target, invites a tap. Make it smaller, or move it to the left of the title.

8. **Nothing confirms that a step worked.** No screen shows its done state: bank checked, mandate signed, ticket sent. Each needs one: a tick, a status chip that changes ("Draft" to "Signed", "Not sent" to "Sent"). The button then moves on to the next step.

9. **Text is too small for the room.** At 390 wide, footnotes and chips are 11 to 12 px in light grey. On a projector they disappear. Grey footnotes also look close to the AA contrast limit. Use 13 px at least and the darker grey.

10. **Shop dashboard switch.** The On and Off switch next to the logo is not clear about what it switches. Label it "Cosign check: On". The card "One card behind ten Passes" is good, but "step-up check" needs plain words: "must prove who they are".

## What to build from this today

Already in the app or in the polish going on now: the brand blue and the blue rule, the logo, the segmented progress bar, plain words in place of "pseudonym" and reason codes, a done state on signing ("1 ticket held from her cap").

For the designers, before the slides: fix problem 1 in the canvas (use the app's facts), add the step 3 result state. Then reword problems 3 to 5.
