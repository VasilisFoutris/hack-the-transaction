import { useState } from 'react';
import type { Decision, Pass } from '../../../shared/types';
import { Big, Failure, Field, Panel, StepFrame, cosignButton, secondaryButton } from '../../components/Shell';
import { AnswerBadge } from '../../components/SimulatedBadge';
import { STEPS } from '../steps';
import { MARIA_DOC, MARIA_PAYS, PURCHASE, decisionText, errorText, euros, post, useScene } from '../scene';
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
        <div className="grid grid-cols-2 gap-x-6 gap-y-4 sm:grid-cols-5">
          <Field label="Name" value={MARIA_DOC.name} />
          <Field label="Country" value="Italy" />
          <Field label="Document" value="Identity card" />
          <Field label="Number" value={MARIA_DOC.docNumber} />
          <Field label="Born" value="12 March 1994" />
        </div>
      </Panel>

      <Panel title="Her Human Pass" brand aside={done ? <span className="text-base text-slate-500 sm:text-lg">Checked by her bank</span> : null}>
        <div className="flex flex-wrap items-center gap-x-10 gap-y-3">
          <Big testId="pass-status" tone={done ? 'accent' : 'muted'}>{done ? (done.enrolled.pass.status === 'active' ? 'Active' : 'Revoked') : 'Not issued'}</Big>
          {claims && (
            <p className="text-lg text-slate-700 sm:text-xl">One person, {claims.over18 ? 'over 18' : 'under 18'}, from {claims.country === 'IT' ? 'Italy' : claims.country}</p>
          )}
        </div>
      </Panel>

      <Panel title="What the shop sees" testId="merchant-view">
        <div className="grid grid-cols-1 gap-5 sm:grid-cols-[1.4fr_1fr_1fr] sm:items-end sm:gap-8">
          <div className="flex flex-col gap-2">
            <span className="text-lg text-slate-600">Her code at this shop</span>
            <span className="font-mono text-[24px] font-semibold break-all text-slate-900 sm:text-[32px]">{done ? done.decision.pseudonym : 'Not yet'}</span>
          </div>
          <div className="flex flex-col gap-2">
            <span className="text-lg text-slate-600">Name</span>
            <span className="text-[24px] font-semibold text-slate-400 sm:text-[32px]">Never shared</span>
          </div>
          <div className="flex flex-col gap-2">
            <span className="text-lg text-slate-600">Tickets for the derby</span>
            <span className="text-[24px] font-semibold tabular-nums text-slate-900 sm:text-[32px]">{done ? `${done.decision.used} of ${done.decision.cap}` : `0 of 2`}</span>
          </div>
        </div>
      </Panel>

      {done && (
        <div className="flex flex-col items-start gap-3 sm:flex-row sm:items-center sm:gap-6">
          <button type="button" data-testid="signin-cosign" className={secondaryButton} disabled={signingIn} onClick={signIn}>
            Sign in to Inter Tickets with Cosign
          </button>
          <span className="text-lg text-slate-600">The shop learns her code and that she is a verified person. Never her name.</span>
        </div>
      )}

      {scene.phase === 'failed' && <Failure message={scene.message} />}
      {run.phase === 'failed' && <Failure message={run.message} />}
      {done && done.decision.outcome !== 'allowed' && <Failure message={`The checkout did not allow it. ${decisionText(done.decision)}`} />}
      {!done && <button type="button" data-testid="pass-run" className={cosignButton} disabled={scene.phase !== 'ready' || run.phase === 'running'} onClick={go}>
        {run.phase === 'running' ? 'Checking with her bank' : `Check with her bank and buy one ticket for ${euros(DEMO.faceCents)}`}
      </button>}
    </StepFrame>
  );
}
