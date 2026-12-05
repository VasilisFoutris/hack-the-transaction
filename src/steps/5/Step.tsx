import { useState } from 'react';
import { Big, Chip, Failure, Panel, Stat, StepFrame, primaryButton } from '../../components/Shell';
import { SimulatedBadge } from '../../components/SimulatedBadge';
import { STEPS } from '../steps';
import { errorText, post, useScene } from '../scene';
import { useCount } from '../useCount';

type Scalper = { tickets: number; accounts: number; flagged: number; cardRing?: { passes: number; bought: number; flagged: number } };

/** Step 5: the same scalper with Cosign on. 34 accounts are one person, so the counter stops at 2. The card ring is flagged. */
export function Step5() {
  const scene = useScene(5);
  const [run, setRun] = useState<{ phase: 'idle' | 'running' } | { phase: 'done'; scalper: Scalper } | { phase: 'failed'; message: string }>({ phase: 'idle' });
  const done = run.phase === 'done' ? run.scalper : null;
  const shown = useCount(done ? done.tickets : null, 900);
  const counted = done !== null && shown === done.tickets;
  const ring = done?.cardRing;

  const go = async () => {
    setRun({ phase: 'running' });
    try {
      const { data } = await post<Scalper>('/api/scalper', { cosign: true });
      setRun({ phase: 'done', scalper: data });
    } catch (e) { setRun({ phase: 'failed', message: errorText(e) }); }
  };

  return (
    <StepFrame step={STEPS[4]} badge={<SimulatedBadge kind="simulated" />}>
      <Panel title="34 accounts, one identity document, so one person">
        <div className="grid grid-cols-1 gap-6 sm:grid-cols-3 sm:gap-8">
          <Stat label="accounts, each enrolling again"><Big>34</Big></Stat>
          <Stat label="tickets bought, one person's cap"><Big testId="scalper-tickets">{shown}</Big></Stat>
          <Stat label="without Cosign, from step 1"><Big tone="muted">68</Big></Stat>
        </div>
        <p className="mt-5 text-lg text-slate-600 sm:text-xl">
          {counted ? 'Every new account revokes the same person\'s previous Pass. The cap stays with the person, so accounts 2 to 34 buy nothing.' : 'Each account enrols with the same document and tries to buy 2 tickets.'}
        </p>
      </Panel>
      <Panel title="Ten Passes from bought documents, all paying with one card" aside={done ? <Chip tone="alert" testId="card-flag">Flagged</Chip> : null}>
        <div className="grid grid-cols-1 gap-6 sm:grid-cols-3 sm:gap-8">
          <Stat label="Passes on one card"><Big>{ring?.passes ?? 10}</Big></Stat>
          <Stat label="paid before the card was flagged"><Big tone={ring ? 'ink' : 'muted'}>{ring ? ring.bought : 0}</Big></Stat>
          <Stat label="sent to an extra check instead"><Big tone={ring ? 'ink' : 'muted'}>{ring ? ring.flagged : 0}</Big></Stat>
        </div>
        <p className="mt-5 text-lg text-slate-600 sm:text-xl">
          {done ? 'Stripe gives each card one fingerprint. From the 4th Pass on, every payment with that card needs an extra check.' : 'Every bought identity still has to pass a real bank check, while the shared card gives the ring away.'}
        </p>
      </Panel>
      {scene.phase === 'failed' && <Failure message={scene.message} />}
      {run.phase === 'failed' && <Failure message={run.message} />}
      <button type="button" data-testid="scalper-run" className={primaryButton} disabled={scene.phase !== 'ready' || run.phase === 'running'} onClick={go}>
        {run.phase === 'running' ? 'Running the scalper' : done ? 'Run it again' : 'Run the scalper with Cosign'}
      </button>
    </StepFrame>
  );
}
