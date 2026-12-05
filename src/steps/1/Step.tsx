import { useState } from 'react';
import { Big, Failure, Panel, Stat, StepFrame, primaryButton } from '../../components/Shell';
import { SimulatedBadge } from '../../components/SimulatedBadge';
import { STEPS } from '../steps';
import { errorText, post, useScene } from '../scene';
import { useCount } from '../useCount';

type Scalper = { tickets: number; accounts: number };

/** Step 1: the scalper with Cosign off. The counter climbs to 68. */
export function Step1() {
  const scene = useScene(1);
  const [run, setRun] = useState<{ phase: 'idle' | 'running' } | { phase: 'done'; scalper: Scalper } | { phase: 'failed'; message: string }>({ phase: 'idle' });
  const shown = useCount(run.phase === 'done' ? run.scalper.tickets : null, 1800);

  const go = async () => {
    setRun({ phase: 'running' });
    try {
      const { data } = await post<Scalper>('/api/scalper', { cosign: false });
      setRun({ phase: 'done', scalper: data });
    } catch (e) { setRun({ phase: 'failed', message: errorText(e) }); }
  };

  return (
    <StepFrame step={STEPS[0]} badge={<SimulatedBadge kind="simulated" />}>
      <Panel title="One scalper, a bot script and a shop with no idea who is buying">
        <div className="grid grid-cols-1 gap-6 sm:grid-cols-3 sm:gap-8">
          <Stat label="accounts, each with its own email and IP"><Big>34</Big></Stat>
          <Stat label="tickets per account, the shop's only rule"><Big>2</Big></Stat>
          <Stat label="derby tickets bought by one person"><Big testId="tickets-total">{shown}</Big></Stat>
        </div>
      </Panel>
      <p className="max-w-[900px] text-lg text-slate-600 sm:text-xl">
        The shop counts accounts instead of people. Fans who queue for the derby find it sold out and end up paying double on resale sites.
      </p>
      {scene.phase === 'failed' && <Failure message={scene.message} />}
      {run.phase === 'failed' && <Failure message={run.message} />}
      <button type="button" data-testid="scalper-run" className={primaryButton} disabled={scene.phase !== 'ready' || run.phase === 'running'} onClick={go}>
        {run.phase === 'running' ? 'Running the scalper' : run.phase === 'done' ? 'Run it again' : 'Run the scalper without Cosign'}
      </button>
    </StepFrame>
  );
}
