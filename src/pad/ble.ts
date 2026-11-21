import type { PadRecord } from './protocol';
import type { FoundPad } from './scanList';

/** The link to one pad. `pairing` is connected but waiting for the encrypted hello, i.e. the passkey the pad shows. */
export type BleState = {
  state: 'disconnected' | 'scanning' | 'connecting' | 'pairing' | 'connected';
  firmware?: string;
  device?: string;
  rssi?: number | null;
  error?: string;
};
/** The phone's radio: `unavailable` is a device without Bluetooth (the simulator, the web), never a fake search. */
export type Radio = 'idle' | 'checking' | 'unavailable' | 'unauthorized' | 'off' | 'on';
export type BleCallbacks = {
  state: (state: BleState) => void;
  record: (record: PadRecord, bytes: Uint8Array) => void;
  radio: (radio: Radio) => void;
  found: (pads: FoundPad[]) => void;
  /** A fresh RSSI reading for the connected pad. */
  signal: (rssi: number | null) => void;
};

/** The web and any platform without a Bluetooth module. */
export class PadBle {
  constructor(private callbacks: BleCallbacks) {}
  async scan(): Promise<void> {
    this.callbacks.radio('unavailable');
  }
  async choose(_id: string): Promise<void> {
    this.callbacks.radio('unavailable');
  }
  async stopScan(): Promise<void> {}
  async write(_bytes: Uint8Array): Promise<void> {
    throw new Error('Setup required: Bluetooth on a phone');
  }
  async stop(): Promise<void> {
    this.callbacks.state({ state: 'disconnected' });
  }
}
