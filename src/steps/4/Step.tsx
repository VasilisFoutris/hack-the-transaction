import { useState } from 'react';
import type { Decision, SignedMandate } from '../../../shared/types';
import { Big, Failure, Panel, StepFrame, cosignButton, secondaryButton } from '../../components/Shell';
import { AnswerBadge } from '../../components/SimulatedBadge';
import { Chat, MandateView } from '../agent-parts';
import { STEPS } from '../steps';
import { MARIA_PAYS, OUTCOME_WORDS, PURCHASE, UPGRADE_PROMPT, errorText, whyNot, post, signForAgent, useScene } from '../scene';

const PRICE = 12000;

type AgentAnswer = { reply: string; decision?: Decision };
type Run =
  | { phase: 'idle' }
  | { phase: 'signing' | 'asking'; signed?: SignedMandate; valid?: boolean }
  | { phase: 'done'; signed: SignedMandate; valid: boolean; answer: AgentAnswer; replayed: boolean; seed: boolean }
  | { phase: 'failed'; message: string; signed?: SignedMandate; valid?: boolean };
type Answer = { phase: 'none' } | { phase: 'declined' } | { phase: 'buying' } | { phase: 'bought'; decision: Decision } | { phase: 'failed'; message: string };

/** Step 4: the agent goes for a €120 ticket over the €80 mandate and Maria gets an approval request. */
export function Step4() {
  const scene = useScene(4);
  const [run, setRun] = useState<Run>({ phase: 'idle' });
  const [holding, setHolding] = useState<boolean | undefined>();
  const [answer, setAnswer] = useState<Answer>({ phase: 'none' });
  const maria = scene.phase === 'ready' ? scene.scene.maria : undefined;

  const go = async () => {
    if (!maria) return;
    setRun({ phase: 'signing' });
    let signed: SignedMandate | undefined;
    let valid: boolean | undefined;
    let holding: boolean | undefined;
    try {
      ({ signed, valid, holding } = await signForAgent(maria.passToken, maria.passId));
      setHolding(holding);
      setRun({ phase: 'asking', signed, valid });
      const { data, replayed, seed } = await post<AgentAnswer>('/api/agent', { prompt: UPGRADE_PROMPT, passToken: maria.passToken, signed, priceCents: PRICE });
      setRun({ phase: 'done', signed, valid, answer: data, replayed, seed });
    } catch (e) { setRun({ phase: 'failed', message: errorText(e), signed, valid }); }
  };

  // Maria says yes on her phone: she buys the seat herself, with the ticket her mandate holds.
  const approve = async () => {
    if (!maria) return;
    setAnswer({ phase: 'buying' });
    try {
      const approves = run.phase === 'done' ? run.signed.mandate.mandateId : undefined;
      const { data } = await post<Decision>('/api/checkout', { ...PURCHASE, ...MARIA_PAYS, passToken: maria.passToken, priceCents: PRICE, actor: 'person', approves });
      setAnswer({ phase: 'bought', decision: data });
    } catch (e) { setAnswer({ phase: 'failed', message: errorText(e) }); }
  };

  const signed = run.phase === 'idle' ? null : run.signed ?? null;
  const valid = run.phase === 'idle' ? null : run.valid ?? null;
  const decision = run.phase === 'done' ? run.answer.decision : undefined;
  const asked = decision?.outcome === 'ask';
  const seed = (scene.phase === 'ready' && scene.seed) || (run.phase === 'done' && run.seed);
  const replayed = (scene.phase === 'ready' && scene.replayed) || (run.phase === 'done' && run.replayed);

  return (
    <StepFrame step={STEPS[3]} badge={<AnswerBadge replayed={replayed} seed={seed} />}>
      <Panel title="Her mandate, with the same €80 limit">
        <MandateView maxPriceCents={8000} signed={signed} valid={valid} holding={holding} />
      </Panel>
      <Panel title="Her agent at the shop">
        <Chat prompt={UPGRADE_PROMPT} reply={run.phase === 'done' ? run.answer.reply : run.phase === 'asking' ? 'Asking the shop' : <span className="text-slate-400">Waiting for the signed mandate</span>} />
      </Panel>
      <Panel title="The checkout's answer">
        <div className="flex flex-wrap items-center justify-between gap-x-8 gap-y-4">
          <div className="flex flex-wrap items-baseline gap-x-6 gap-y-2">
            <Big tone="muted">€120</Big>
            <Big testId="decision" tone={decision ? 'ink' : 'muted'}>{!decision ? 'Not asked yet'
              : answer.phase === 'bought' && answer.decision.outcome === 'allowed' ? 'Approved and bought'
              : answer.phase === 'declined' ? 'Declined'
              : OUTCOME_WORDS[decision.outcome]}</Big>
          </div>
          {asked && answer.phase === 'none' && (
            <div className="flex flex-wrap items-center gap-3">
              <span className="text-lg text-slate-600">On Maria's phone</span>
              <button type="button" data-testid="approve" className={cosignButton} onClick={approve}>Approve</button>
              <button type="button" data-testid="decline" className={secondaryButton} onClick={() => setAnswer({ phase: 'declined' })}>Decline</button>
            </div>
          )}
        </div>
        <p className="mt-4 text-lg text-slate-600 sm:text-xl">
          {answer.phase === 'declined' ? 'Maria declined, so nothing was bought or charged.'
            : answer.phase === 'buying' ? 'Maria approved and the seat is being bought.'
            : answer.phase === 'bought' ? (answer.decision.outcome === 'allowed' ? `Maria approved and bought it herself, so her cap is now ${answer.decision.used} of ${answer.decision.cap}.` : `Maria approved, but ${whyNot('her purchase', answer.decision)}`)
            : asked ? '€120 is over the €80 Maria signed for, so the agent cannot buy it on its own and nothing was charged.'
            : decision ? whyNot('The agent', decision)
            : 'The agent buys only what Maria signed for.'}
        </p>
      </Panel>
      {scene.phase === 'failed' && <Failure message={scene.message} />}
      {run.phase === 'failed' && <Failure message={run.message} />}
      {answer.phase === 'failed' && <Failure message={answer.message} />}
      {run.phase !== 'done' && <button type="button" data-testid="approval-run" className={cosignButton} disabled={!maria || run.phase === 'signing' || run.phase === 'asking'} onClick={go}>
        {run.phase === 'signing' ? 'Signing' : run.phase === 'asking' ? 'The agent is asking' : 'Sign with her passkey and send her agent'}
      </button>}
    </StepFrame>
  );
}
