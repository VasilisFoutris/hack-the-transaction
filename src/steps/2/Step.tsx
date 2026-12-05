import { useState } from 'react';
import type { Decision, Pass } from '../../../shared/types';
import { Big, Chip, Failure, Field, Panel, StepFrame, primaryButton, secondaryButton } from '../../components/Shell';
import { AnswerBadge } from '../../components/SimulatedBadge';
import { STEPS } from '../steps';
import { MARIA_DOC, MARIA_PAYS, PURCHASE, errorText, euros, post, useScene } from '../scene';
import { DEMO } from '../../../shared/types';
import { saveShopView, saveWallet, startSignIn } from '../../signin/flow';

type Enrolled = { pass: Omit<Pass, 'personKey'>; passToken: string; obp: { accountId: string; bankId: string; status: string } };
type Done = { enrolled: Enrolled; decision: Decision; replayed: boolean; seed: boolean; bank: 'live' | 'replayed' | 'simulated' };

/** Step 2: Maria enrols once at the bank, gets her Human Pass and buys one ticket. The shop sees a pseudonym. */
export function Step2() {
  const scene = useScene(2);
  const [run, setRun] = useState<{ phase: 'idle' | 'running' } | ({ phase: 'done' } & Done) | { phase: 'failed'; message: string }>({ phase: 'idle' });

  const go = async () => {
    setRun({ phase: 'running' });
    try {
      const pass = await post<Enrolled>('/api/pass', { action: 'enrol', ...MARIA_DOC });
      // This browser now holds Maria's Pass: "Sign in with Cosign" below uses it.
      saveWallet({ passToken: pass.data.passToken, passId: pass.data.pass.passId });
      const buy = await post<Decision>('/api/checkout', {
        ...PURCHASE, ...MARIA_PAYS, passToken: pass.data.passToken, priceCents: DEMO.faceCents, actor: 'person',
      });
      setRun({ phase: 'done', enrolled: pass.data, decision: buy.data, replayed: pass.replayed || buy.replayed, seed: pass.seed || buy.seed, bank: pass.seed ? 'simulated' : pass.replayed ? 'replayed' : 'live' });
    } catch (e) { setRun({ phase: 'failed', message: errorText(e) }); }
  };

  const [signingIn, setSigningIn] = useState(false);
  const signIn = async () => {
    setSigningIn(true);
    saveShopView('inter-tickets', null);
    saveShopView('milan-store', null);
    await startSignIn('inter-tickets');
  };

  const done = run.phase === 'done' ? run : null;
  const claims = done?.enrolled.pass.claims;

  return (
    <StepFrame step={STEPS[1]} badge={done ? <AnswerBadge replayed={done.replayed} seed={done.seed} /> : null}>
      <Panel title="Maria's identity document, checked once by her bank">
        <div className="grid grid-cols-5 gap-6">
          <Field label="Name" value={MARIA_DOC.name} />
          <Field label="Country" value="Italy" />
          <Field label="Document" value="Identity card" />
          <Field label="Number" value={MARIA_DOC.docNumber} />
          <Field label="Born" value="12 March 1994" />
        </div>
      </Panel>

      <Panel title="Human Pass" aside={done ? <span className="text-lg text-slate-500">Bank check: account {done.enrolled.obp.status} at {done.enrolled.obp.bankId}{done.bank === 'live' ? '' : ` (${done.bank})`}</span> : null}>
        <div className="flex items-center gap-10">
          <Big testId="pass-status" tone={done ? 'accent' : 'muted'}>{done ? (done.enrolled.pass.status === 'active' ? 'Active' : 'Revoked') : 'Not issued'}</Big>
          {claims && (
            <div className="flex flex-wrap gap-2">
              <Chip tone="accent">Unique person</Chip>
              <Chip tone="accent">{claims.over18 ? 'Over 18' : 'Under 18'}</Chip>
              <Chip tone="accent">Country {claims.country}</Chip>
            </div>
          )}
        </div>
      </Panel>

      <Panel title="What the shop sees" testId="merchant-view">
        <div className="grid grid-cols-[1.4fr_1fr_1fr] items-end gap-8">
          <div className="flex flex-col gap-2">
            <span className="text-lg text-slate-600">Pseudonym</span>
            <span className="font-mono text-[32px] font-semibold text-slate-900">{done ? done.decision.pseudonym : 'Not yet'}</span>
          </div>
          <div className="flex flex-col gap-2">
            <span className="text-lg text-slate-600">Name</span>
            <span className="text-[32px] font-semibold text-slate-400">Never shared</span>
          </div>
          <div className="flex flex-col gap-2">
            <span className="text-lg text-slate-600">Tickets for the derby</span>
            <span className="text-[32px] font-semibold tabular-nums text-slate-900">{done ? `${done.decision.used} of ${done.decision.cap}` : `0 of 2`}</span>
          </div>
        </div>
      </Panel>

      {done && (
        <div className="flex items-center gap-6">
          <button type="button" data-testid="signin-cosign" className={secondaryButton} disabled={signingIn} onClick={signIn}>
            Sign in to Inter Tickets with Cosign
          </button>
          <span className="text-lg text-slate-600">The shop gets a code for Maria at this shop and that she is a verified person. No name.</span>
        </div>
      )}

      {scene.phase === 'failed' && <Failure message={scene.message} />}
      {run.phase === 'failed' && <Failure message={run.message} />}
      {done && done.decision.outcome !== 'allowed' && <Failure message={`The checkout said ${done.decision.outcome}: ${done.decision.reason}`} />}
      {!done && <button type="button" data-testid="pass-run" className={primaryButton} disabled={scene.phase !== 'ready' || run.phase === 'running'} onClick={go}>
        {run.phase === 'running' ? 'Checking at the bank' : `Check at the bank and buy one ticket for ${euros(DEMO.faceCents)}`}
      </button>}
    </StepFrame>
  );
}
