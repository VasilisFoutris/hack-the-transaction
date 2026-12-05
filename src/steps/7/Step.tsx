import { useCallback, useEffect, useState } from 'react';
import type { AuditEvent } from '../../../shared/types';
import { Big, Failure, Panel, Stat, StepFrame, secondaryButton } from '../../components/Shell';
import { AnswerBadge } from '../../components/SimulatedBadge';
import { api } from '../../lib/api';
import { STEPS } from '../steps';
import { OUTCOME_WORDS, REASON_WORDS, errorText, useScene, type ScalperSummary } from '../scene';

type Audit = { items: AuditEvent[]; scalper: ScalperSummary | null };

const time = (iso: string) => new Date(iso).toLocaleTimeString('en-GB', { hour: '2-digit', minute: '2-digit', second: '2-digit' });

/** Step 7: the whole story in three numbers and the audit log, with pseudonyms only. */
export function Step7() {
  const scene = useScene(7);
  const [audit, setAudit] = useState<{ phase: 'loading' } | { phase: 'ready'; data: Audit } | { phase: 'failed'; message: string }>({ phase: 'loading' });

  const load = useCallback(() => {
    api<Audit>('/api/audit').then((r) => setAudit({ phase: 'ready', data: r.data }), (e: unknown) => setAudit({ phase: 'failed', message: errorText(e) }));
  }, []);
  useEffect(() => { if (scene.phase === 'ready') load(); }, [scene.phase, load]);

  const story = scene.phase === 'ready' ? scene.scene : null;
  const items = audit.phase === 'ready' ? audit.data.items : [];
  const scalper = (audit.phase === 'ready' ? audit.data.scalper : null) ?? story?.scalper ?? null;
  const known = story !== null && audit.phase === 'ready';

  return (
    <StepFrame step={STEPS[6]} badge={scene.phase === 'ready' ? <AnswerBadge replayed={scene.replayed} seed={scene.seed} /> : null}>
      <Panel title="The derby, from start to finish">
        <div className="grid grid-cols-1 gap-6 sm:grid-cols-3 sm:gap-8">
          <Stat label="scalper tickets, without and with Cosign">
            <Big testId="result-scalper" size={64}>{scalper?.off !== undefined && scalper.on !== undefined ? `${scalper.off} to ${scalper.on}` : '…'}</Big>
          </Stat>
          <Stat label="bought by Maria and her agent, one cap">
            <Big testId="result-maria" size={64} tone="accent">{story?.mariaBought !== undefined ? `${story.mariaBought} of ${story.maria?.cap ?? 2}` : '…'}</Big>
          </Stat>
          <Stat label="decisions in the audit log">
            <Big testId="result-decisions" size={64}>{known ? items.length : '…'}</Big>
          </Stat>
        </div>
      </Panel>
      <Panel title="Every checkout decision, logged with a code in place of a name">
        <div className="-mx-5 overflow-x-auto px-5 sm:mx-0 sm:px-0">
        <table data-testid="audit-table" className="w-full min-w-[560px] text-left text-base sm:text-lg">
          <thead className="border-b border-slate-200 text-base text-slate-500">
            <tr>
              <th className="py-2 pr-6 font-medium">Time</th>
              <th className="py-2 pr-6 font-medium">Code at the shop</th>
              <th className="py-2 pr-6 font-medium">Who</th>
              <th className="py-2 pr-6 font-medium">Decision</th>
              <th className="py-2 font-medium">Reason</th>
            </tr>
          </thead>
          <tbody>
            {items.map((e, i) => (
              <tr key={`${e.at}-${i}`} className="border-b border-slate-100 last:border-0">
                <td className="py-2.5 pr-6 tabular-nums text-slate-600">{time(e.at)}</td>
                <td className="py-2.5 pr-6 font-mono text-slate-900">{e.pseudonym || 'None'}</td>
                <td className="py-2.5 pr-6">{e.kind === 'transfer' ? 'Transfer' : e.actor === 'agent' ? 'Agent' : 'Person'}</td>
                <td className={`py-2.5 pr-6 font-semibold ${e.outcome === 'allowed' ? 'text-slate-900' : e.outcome === 'refused' ? 'text-rose-700' : 'text-amber-700'}`}>{OUTCOME_WORDS[e.outcome]}</td>
                <td className="py-2.5 text-slate-600">{REASON_WORDS[e.reason]}</td>
              </tr>
            ))}
            {known && items.length === 0 && (
              <tr><td colSpan={5} className="py-3 text-slate-500">No decisions yet.</td></tr>
            )}
          </tbody>
        </table>
        </div>
        <p className="mt-4 text-base text-slate-500">The scalper's runs in steps 1 and 5 are simulations with their own accounts, so only their totals appear here.</p>
      </Panel>
      {scene.phase === 'failed' && <Failure message={scene.message} />}
      {audit.phase === 'failed' && <Failure message={audit.message} />}
      <button type="button" data-testid="audit-run" className={`self-start ${secondaryButton}`} disabled={scene.phase !== 'ready'} onClick={load}>
        Reload the audit log
      </button>
      <a
        href="/organiser"
        data-testid="result-organiser"
        onClick={(e) => { e.preventDefault(); window.history.pushState(null, '', '/organiser'); window.dispatchEvent(new PopStateEvent('popstate')); window.scrollTo(0, 0); }}
        className="self-start text-lg text-slate-700 underline underline-offset-4 hover:text-slate-900"
      >
        See the organiser's bill
      </a>
    </StepFrame>
  );
}
