import { useMemo, useSyncExternalStore } from 'react';
import { evaluateAll } from '../math/engine';
import { preciseVersion, subscribePrecise } from '../math/preciseIntegral';
import { useStore } from './project';

export function useResolved() {
  const objects = useStore((s) => s.objects);
  const digits = useStore((s) => s.settings.digits);
  const sigFigs = useStore((s) => s.settings.sigFigs);
  const angle = useStore((s) => s.settings.angle);
  const sheet = useStore((s) => s.sheet);
  // a longer integral computation ("Compute more precisely") finished: evaluate again to show its result
  const precise = useSyncExternalStore(subscribePrecise, preciseVersion, preciseVersion);
  // eslint-disable-next-line react-hooks/exhaustive-deps -- precise: only a trigger, evaluateAll reads the kept results
  return useMemo(() => evaluateAll(objects, digits, sheet, { sigFigs, angle }), [objects, digits, sheet, sigFigs, angle, precise]);
}
