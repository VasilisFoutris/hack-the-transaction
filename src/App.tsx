import { useCallback, useEffect, useState, type ComponentType } from 'react';
import { Shell } from './components/Shell';
import { LandingLinear } from './landing/LandingLinear';
import { Step1 } from './steps/1/Step';
import { Step2 } from './steps/2/Step';
import { Step3 } from './steps/3/Step';
import { Step4 } from './steps/4/Step';
import { Step5 } from './steps/5/Step';
import { Step6 } from './steps/6/Step';
import { Step7 } from './steps/7/Step';
import { STEPS, stepAt } from './steps/steps';
import { Organiser } from './organiser/Organiser';
import { Consent } from './signin/Consent';
import { ShopCallback } from './signin/ShopCallback';

const SCREENS: Record<number, ComponentType> = { 1: Step1, 2: Step2, 3: Step3, 4: Step4, 5: Step5, 6: Step6, 7: Step7 };
const FIRST = STEPS[0].path;

/** Sign in with Cosign: Cosign's consent page and the demo shops' callbacks, outside the seven steps. */
const CONSENT = '/cosign/authorize';
const isCallback = (path: string) => /^\/shop\/[a-z-]+\/callback$/.test(path);
/** The organiser's registration and bill, reached from step 7, outside the seven steps. */
const ORGANISER = '/organiser';

/** Unknown paths fall back to the first demo step. */
const known = (path: string) => (path === '/' || stepAt(path) || path === CONSENT || path === ORGANISER || isCallback(path) ? path : FIRST);

export function App() {
  const [path, setPath] = useState(() => known(window.location.pathname));

  const go = useCallback((to: string) => {
    if (to === window.location.pathname) return;
    window.history.pushState(null, '', to);
    setPath(known(to));
    window.scrollTo(0, 0);
  }, []);

  useEffect(() => {
    if (window.location.pathname !== path) window.history.replaceState(null, '', path);
    const onPop = () => setPath(known(window.location.pathname));
    window.addEventListener('popstate', onPop);
    return () => window.removeEventListener('popstate', onPop);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  const step = stepAt(path);

  // The presenter's clicker: right arrow for the next step, left for the previous one. Off outside the steps.
  useEffect(() => {
    if (!step) return;
    const onKey = (e: KeyboardEvent) => {
      if (e.altKey || e.ctrlKey || e.metaKey || e.shiftKey) return;
      const t = e.target as HTMLElement | null;
      if (t && (t.isContentEditable || ['INPUT', 'TEXTAREA', 'SELECT'].includes(t.tagName))) return;
      const target = e.key === 'ArrowRight' ? STEPS[step.n] : e.key === 'ArrowLeft' ? STEPS[step.n - 2] : undefined;
      if (target) { e.preventDefault(); go(target.path); }
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [step, go]);

  if (path === '/') return <LandingLinear go={go} />;
  if (path === ORGANISER) return <Organiser go={go} />;
  if (!step) return path === CONSENT ? <Consent /> : <ShopCallback path={path} go={go} />;
  const Screen = SCREENS[step.n];
  return (
    <Shell step={step} go={go}>
      <Screen key={step.path} />
    </Shell>
  );
}
