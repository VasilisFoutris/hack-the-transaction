/** The seven demo steps, in order: route, short name and the sentence the judge reads. */
export type Step = { n: number; path: string; name: string; say: string };

export const STEPS: readonly Step[] = [
  { n: 1, path: '/problem', name: 'Problem', say: 'Without Cosign, one scalper with 34 accounts buys all 68 derby tickets' },
  { n: 2, path: '/pass', name: 'Pass', say: 'After one bank check Maria gets her Human Pass and buys a ticket without the shop learning her name' },
  { n: 3, path: '/agent', name: 'Agent', say: 'Maria signs a limit with her passkey and her agent buys her second ticket within it' },
  { n: 4, path: '/approval', name: 'Approval', say: 'A €120 seat is over her limit, so her agent has to ask Maria first' },
  { n: 5, path: '/scalper', name: 'Scalper', say: 'With Cosign on, the scalper\'s 34 accounts stop at 2 tickets and his shared card gets flagged' },
  { n: 6, path: '/transfer', name: 'Transfer', say: "Maria gives Luca a ticket at face value and it counts against his cap" },
  { n: 7, path: '/result', name: 'Result', say: 'The scalper ends with 2 tickets instead of 68 and every decision is in the audit log' },
];

export const stepAt = (path: string): Step | undefined => STEPS.find((s) => s.path === path);
