import { create } from 'zustand';
import { PadDesk } from '../data/padDesk';
import { signPadRequest } from '../wallet/padRequest';
import { PadBle, type BleState, type Radio } from './ble';
import { readDeskInfo, type DeskInfo } from '../data/padDeskInfo';
import { pressedAction } from './keyTest';
import type { FoundPad } from './scanList';
import { clearSettings, readSettings, saveSettings, validateSettings, type PadSettings } from './settings';
import { canAnswer, emptySignals, isSignal, reduceSignals, type SignalState, type WalletRequest } from './signals';
import { noticeFor } from './notificationModel';
import { postPadNotice, preparePadNotifications } from './notifications';
import { PadRelay } from './relay';

type State = {
  link: BleState; radio: Radio; found: FoundPad[];
  /** When each key last went down on the paired pad, for the key test. */
  presses: Record<string, number>;
  desk: string; relay: string; url: string; queue: SignalState;
  /** The linked desk's own report (host, pads behind it) and when it last answered. */
  deskInfo?: DeskInfo; deskInfoError?: string;
  busy?: string; error?: string;
};
export const usePadState = create<State>(() => ({ link: { state: 'disconnected' }, radio: 'idle', found: [], presses: {}, desk: 'disconnected', relay: 'disconnected', url: '', queue: emptySignals() }));

class PadRuntime {
  private desk?: PadDesk;
  private generation = 0;
  private running = false;
  private noticed = new Set<string>();
  private relay = new PadRelay(bytes => this.ble.write(bytes), relay => usePadState.setState({ relay }));
  private settings?: PadSettings;
  private deskTimer?: ReturnType<typeof setInterval>;
  private ble = new PadBle({
    state: link => {
      usePadState.setState(s => ({ link, presses: link.state === 'connected' ? s.presses : {} }));
      if (link.state !== 'connected') this.relay.close();
    },
    record: (record, bytes) => {
      const action = pressedAction(record);
      if (action) usePadState.setState(s => ({ presses: { ...s.presses, [action]: Date.now() } }));
      this.relay.fromPad(this.desk, record, bytes);
    },
    radio: radio => usePadState.setState({ radio }),
    found: found => usePadState.setState({ found }),
    signal: rssi => usePadState.setState(s => ({ link: { ...s.link, rssi } })),
  });
  private event = (event: unknown) => {
    usePadState.setState(s => ({ queue: reduceSignals(s.queue, event) }));
    for (const signal of Object.values(usePadState.getState().queue.signals)) {
      const notice = noticeFor(signal);
      if (!notice || this.noticed.has(notice.key)) continue;
      this.noticed.add(notice.key);
      if (this.noticed.size > 1024) this.noticed.delete(this.noticed.values().next().value!);
      void postPadNotice(notice).catch(() => this.error(new Error('Setup required: allow local notifications in phone settings')));
    }
  };
  async start() {
    if (this.running) return;
    this.running = true;
    const generation = ++this.generation;
    try { const settings = await readSettings(); if (settings && generation === this.generation) this.connect(settings); }
    catch { usePadState.setState({ error: 'Setup required: save the desk URL and pad token again' }); }
  }
  async save(settings: PadSettings) {
    try {
      const checked = validateSettings(settings);
      await saveSettings(checked);
      this.generation++;
      this.connect(checked);
      await preparePadNotifications(true);
    } catch (error) { this.error(error); }
  }
  private connect(settings: PadSettings) {
    this.relay.close();
    this.desk?.close();
    this.settings = settings;
    usePadState.setState({ url: settings.url, queue: emptySignals(), error: undefined, deskInfo: undefined, deskInfoError: undefined });
    this.desk = new PadDesk(settings, this.event, desk => usePadState.setState({ desk }));
    this.desk.connect();
    clearInterval(this.deskTimer);
    void this.readDesk();
    this.deskTimer = setInterval(() => void this.readDesk(), 10000);
  }
  /** The desk's name and the pads it sees, re-read every ten seconds while a desk is linked. */
  async readDesk() {
    const settings = this.settings, generation = this.generation;
    if (!settings) return;
    try {
      const deskInfo = await readDeskInfo(settings);
      if (settings === this.settings && generation === this.generation) usePadState.setState({ deskInfo, deskInfoError: undefined });
    } catch (error) {
      if (settings === this.settings && generation === this.generation) usePadState.setState({ deskInfoError: error instanceof Error ? error.message : 'Setup required: a reachable desk' });
    }
  }
  async answerNotification(id: string, action: 'accept' | 'refuse') {
    try {
      const settings = await readSettings();
      if (!settings) throw new Error('Setup required: save the desk URL and pad token');
      if (!this.desk) this.connect(settings);
      const desk = this.desk!;
      const event = await desk.snapshot();
      if (desk !== this.desk) return;
      this.event(event);
      await this.answer(id, action, true);
    } catch (error) { this.error(error); }
  }
  async forget() {
    this.relay.close();
    this.generation++; this.desk?.close(); this.desk = undefined; this.settings = undefined; clearInterval(this.deskTimer);
    usePadState.setState({ url: '', queue: emptySignals(), error: undefined, deskInfo: undefined, deskInfoError: undefined });
    try { await clearSettings(); } catch { this.error(new Error('Setup required: unlock SecureStore to forget the desk')); }
  }
  scan = () => this.ble.scan();
  choose = (id: string) => this.ble.choose(id);
  stopScan = () => this.ble.stopScan();
  disconnect = () => this.ble.stop();
  async answer(id: string, action: 'accept' | 'refuse', refreshed = false) {
    const current = usePadState.getState();
    const signal = current.queue.signals[id];
    if (current.busy || !signal || !canAnswer(signal) || (!refreshed && current.desk !== 'connected') || !this.desk) return;
    const desk = this.desk;
    usePadState.setState({ busy: id, error: undefined });
    try {
      const value = await desk.answer(id, action);
      if (this.desk !== desk) return;
      if (isSignal(value)) this.event({ type: 'signal', signal: value });
      const execution = ('execution' in value ? value.execution : undefined) as WalletRequest | undefined;
      if (execution?.ok === false) throw new Error(execution.error?.startsWith('Setup required:') ? execution.error : 'Desk execution failed; review the signal');
      if (execution?.handoff) {
        this.event({ type: 'wallet_request', id, ...execution });
        await this.sign(id, execution, desk);
      }
    } catch (error) { this.error(error); }
    finally { usePadState.setState({ busy: undefined }); }
  }
  async signPending(id: string) {
    const state = usePadState.getState(), request = state.queue.requests[id];
    if (!request || state.busy || !this.desk || state.desk !== 'connected') return;
    usePadState.setState({ busy: id, error: undefined });
    try { await this.sign(id, request, this.desk); } catch (error) { this.error(error); }
    finally { usePadState.setState({ busy: undefined }); }
  }
  private async sign(id: string, request: WalletRequest, desk: PadDesk) {
    const signal = usePadState.getState().queue.signals[id];
    if (!signal || signal.state !== 'accepted' || Date.now() >= signal.expiresAt) throw new Error('Signal is no longer awaiting a wallet signature');
    const signedTx = await signPadRequest(request, signal.proposal.routing?.best?.network);
    if (this.desk !== desk) throw new Error('Desk changed; signed transaction was not submitted');
    const value = await desk.post(`/signals/${encodeURIComponent(id)}/sign`, { signedTx });
    if (value.receipt) this.event({ type: 'receipt', receipt: value.receipt });
  }
  private error(error: unknown) { usePadState.setState({ error: error instanceof Error ? error.message : 'Setup required: reconnect the desk' }); }
  stop() { this.running = false; this.generation++; clearInterval(this.deskTimer); this.relay.close(); this.desk?.close(); this.desk = undefined; void this.ble.stop(); }
}
export const padRuntime = new PadRuntime();
