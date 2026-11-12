import { create } from 'zustand';
/** Session-only user representation; the server separately verifies region on prepare and send. */
export const usePredictionEligibility = create<{
  accepted: boolean;
  setAccepted: (accepted: boolean) => void;
}>((set) => ({ accepted: false, setAccepted: (accepted) => set({ accepted }) }));
