/** The seven demo steps, in order: route, short name and the sentence the judge reads. */
export type Step = { n: number; path: string; name: string; say: string };

export const STEPS: readonly Step[] = [
  { n: 1, path: '/problem', name: 'Problem', say: 'Without Cosign, one scalper with 34 accounts buys 68 derby tickets.' },
  { n: 2, path: '/pass', name: 'Pass', say: 'Maria passes the bank check once, gets one Human Pass and buys one ticket. The shop sees only a code, never her name.' },
  { n: 3, path: '/agent', name: 'Agent', say: 'Maria signs a mandate with her passkey. Her agent buys one more ticket within it. Her cap shows 2 of 2.' },
  { n: 4, path: '/approval', name: 'Approval', say: 'The agent tries a €120 ticket. That is more than her mandate allows, so Maria gets an approval request.' },
  { n: 5, path: '/scalper', name: 'Scalper', say: 'The same scalper with Cosign on: 34 accounts stop at 2 tickets. One card shared by ten Passes is flagged.' },
  { n: 6, path: '/transfer', name: 'Transfer', say: "Maria passes a ticket to a friend at face value. It now counts against his cap." },
  { n: 7, path: '/result', name: 'Result', say: 'The result: scalper 68 to 2, Maria 2 of 2, every decision in the audit log.' },
];

export const stepAt = (path: string): Step | undefined => STEPS.find((s) => s.path === path);
