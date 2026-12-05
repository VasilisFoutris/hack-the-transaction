import { useState } from 'react';
import type { Decision, SignedMandate } from '../../../shared/types';
import { DEMO, SECOND_SHOP } from '../../../shared/types';
import { Big, Failure, Panel, StepFrame, cosignButton, secondaryButton } from '../../components/Shell';
import { AnswerBadge } from '../../components/SimulatedBadge';
import { Chat, MandateView } from '../agent-parts';
import { STEPS } from '../steps';
import { MARIA_PAYS, MARIA_PROMPT, PURCHASE, decisionText, errorText, post, signForAgent, useScene } from '../scene';


type AgentAnswer = { reply: string; decision?: Decision };
type Run =
  | { phase: 'idle' }
  | { phase: 'signing' | 'buying'; signed?: SignedMandate; valid?: boolean }
  | { phase: 'done'; signed: SignedMandate; valid: boolean; answer: AgentAnswer; replayed: boolean; seed: boolean }
  | { phase: 'failed'; message: string; signed?: SignedMandate; valid?: boolean };

/** Step 3: Maria signs a mandate, her agent buys one more ticket inside it, her cap reads 2 of 2. */
export function Step3() {
  const scene = useScene(3);
  const [run, setRun] = useState<Run>({ phase: 'idle' });
  const [holding, setHolding] = useState<boolean | undefined>();
  const [other, setOther] = useState<{ phase: 'idle' | 'trying' } | { phase: 'done'; decision: Decision } | { phase: 'failed'; message: string }>({ phase: 'idle' });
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
      setRun({ phase: 'buying', signed, valid });
      const { data, replayed, seed } = await post<AgentAnswer>('/api/agent', { prompt: MARIA_PROMPT, passToken: maria.passToken, signed });
      setRun({ phase: 'done', signed, valid, answer: data, replayed, seed });
    } catch (e) { setRun({ phase: 'failed', message: errorText(e), signed, valid }); }
  };

  // The same person at a second shop for the same match: the cap counts per person, not per shop.
  const tryOtherShop = async () => {
    if (!maria) return;
    setOther({ phase: 'trying' });
    try {
      const { data } = await post<Decision>('/api/checkout', { ...PURCHASE, merchant: SECOND_SHOP, passToken: maria.passToken, priceCents: DEMO.faceCents, actor: 'person', ...MARIA_PAYS });
      setOther({ phase: 'done', decision: data });
    } catch (e) { setOther({ phase: 'failed', message: errorText(e) }); }
  };

  const signed = run.phase === 'idle' ? null : run.signed ?? null;
  const valid = run.phase === 'idle' ? null : run.valid ?? null;
  const decision = run.phase === 'done' ? run.answer.decision : undefined;
  const used = decision?.used ?? maria?.used ?? 1;
  const seed = (scene.phase === 'ready' && scene.seed) || (run.phase === 'done' && run.seed);
  const replayed = (scene.phase === 'ready' && scene.replayed) || (run.phase === 'done' && run.replayed);

  return (
    <StepFrame step={STEPS[2]} badge={<AnswerBadge replayed={replayed} seed={seed} />}>
      <Panel title="Her mandate: the limits her agent must stay within">
        <MandateView maxPriceCents={8000} signed={signed} valid={valid} holding={holding} />
      </Panel>
      <Panel title="Her agent at the shop">
        <Chat prompt={MARIA_PROMPT} reply={run.phase === 'done' ? run.answer.reply : run.phase === 'buying' ? 'Buying within the mandate' : <span className="text-slate-400">Waiting for the signed mandate</span>} />
      </Panel>
      <Panel title="Maria's cap for the derby. Her tickets and her agent's tickets count together." brand>
        <div className="flex flex-wrap items-baseline gap-x-6 gap-y-2">
          <Big testId="cap" tone={decision?.outcome === 'allowed' ? 'accent' : 'ink'}>{`${used} of ${maria?.cap ?? 2}`}</Big>
          <span className="text-lg text-slate-600 sm:text-xl">{decision ? (decision.outcome === 'allowed' ? 'The agent bought 1 ticket. The cap is full.' : `The agent did not buy. ${decisionText(decision)}`) : 'Maria bought 1 ticket herself in step 2.'}</span>
        </div>
      </Panel>
      {run.phase === 'done' && decision?.outcome === 'allowed' && (
        <Panel title="Maria tries a second shop for the same match">
          {other.phase === 'done'
            ? <p data-testid="second-shop" className="text-lg sm:text-xl">{other.decision.outcome === 'refused' && other.decision.reason === 'cap_full'
              ? `Milan Store refused it. Maria already has ${other.decision.used} of ${other.decision.cap} tickets for this match across all shops. Milan Store sees her as ${other.decision.pseudonym}, a different code from the one Inter Tickets sees.`
              : `Milan Store: ${decisionText(other.decision)}`}</p>
            : <button type="button" data-testid="second-shop-run" className={secondaryButton} disabled={other.phase === 'trying'} onClick={tryOtherShop}>{other.phase === 'trying' ? 'Trying Milan Store' : 'Try one more ticket at Milan Store'}</button>}
          {other.phase === 'failed' && <Failure message={other.message} />}
        </Panel>
      )}
      {scene.phase === 'failed' && <Failure message={scene.message} />}
      {run.phase === 'failed' && <Failure message={run.message} />}
      {run.phase !== 'done' && <button type="button" data-testid="agent-run" className={cosignButton} disabled={!maria || run.phase === 'signing' || run.phase === 'buying'} onClick={go}>
        {run.phase === 'signing' ? 'Signing' : run.phase === 'buying' ? 'The agent is buying' : 'Sign with her passkey and send her agent'}
      </button>}
    </StepFrame>
  );
}
