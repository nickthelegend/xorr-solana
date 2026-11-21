import { PermissionsAndroid, Platform } from 'react-native';
import { Buffer } from 'buffer';
import type { BleManager, Device, Subscription } from 'react-native-ble-plx';
import { chunkBytes, encodeRecord, PadFramer, RX, SERVICE, TX } from './protocol';
import type { BleCallbacks } from './ble';
import { freshPads, upsertPad, type FoundPad } from './scanList';

/**
 * Phone ↔ pad over Bluetooth LE: bring the radio up, list the pads advertising the xorrpad service with their signal,
 * connect to the one picked, and wait in `pairing` until the encrypted hello arrives. The pad only notifies after
 * passkey pairing (firmware link.h: DISPLAY_ONLY, the six digits on its screen), so the hello is the proof.
 */
export class PadBle {
  private manager?: BleManager;
  private device?: Device;
  private monitor?: Subscription;
  private disconnect?: Subscription;
  private radioWatch?: Subscription;
  private radioTimer?: ReturnType<typeof setTimeout>;
  private idle?: ReturnType<typeof setTimeout>;
  private sweep?: ReturnType<typeof setInterval>;
  private rssiTimer?: ReturnType<typeof setInterval>;
  private framer = new PadFramer();
  private tail = Promise.resolve();
  private queued = 0;
  private generation = 0;
  private scanning = false;
  private found: FoundPad[] = [];
  private hello = false;
  constructor(private callbacks: BleCallbacks) {}

  /** Ask for Bluetooth and list nearby pads. Nothing connects until `choose`. */
  async scan(): Promise<void> {
    if (this.device) return;
    await this.stopScan();
    const generation = ++this.generation;
    this.callbacks.radio('checking');
    try {
      if (Platform.OS === 'android') {
        const permissions =
          Number(Platform.Version) >= 31
            ? [PermissionsAndroid.PERMISSIONS.BLUETOOTH_SCAN, PermissionsAndroid.PERMISSIONS.BLUETOOTH_CONNECT]
            : [PermissionsAndroid.PERMISSIONS.ACCESS_FINE_LOCATION];
        const result = await PermissionsAndroid.requestMultiple(permissions);
        if (Object.values(result).some((v) => v !== PermissionsAndroid.RESULTS.GRANTED)) {
          this.callbacks.radio('unauthorized');
          return;
        }
      }
      let manager = this.manager;
      if (!manager) {
        const { BleManager: Manager } = await import('react-native-ble-plx');
        if (generation !== this.generation) return;
        manager = this.manager = new Manager();
      }
      const radio = manager;
      // A radio that never reports a state (no Bluetooth hardware behind the module) is not a search.
      this.radioTimer = setTimeout(() => {
        if (generation === this.generation && !this.scanning) this.callbacks.radio('unavailable');
      }, 10000);
      this.radioWatch = radio.onStateChange((state) => {
        if (generation !== this.generation) return;
        if (state === 'PoweredOn') {
          clearTimeout(this.radioTimer);
          this.callbacks.radio('on');
          this.startScan(radio, generation);
        } else if (state === 'Unsupported') {
          clearTimeout(this.radioTimer);
          this.callbacks.radio('unavailable');
        } else if (state === 'Unauthorized') {
          clearTimeout(this.radioTimer);
          this.callbacks.radio('unauthorized');
        } else if (state === 'PoweredOff') {
          clearTimeout(this.radioTimer);
          this.callbacks.radio('off');
          void this.haltScan(); // keep watching: the scan resumes when the radio comes back on
        }
      }, true);
    } catch {
      // The module is missing from this build, or the radio threw on start: this phone cannot search.
      if (generation === this.generation) this.callbacks.radio('unavailable');
    }
  }

  private startScan(manager: BleManager, generation: number) {
    if (this.scanning) return;
    this.scanning = true;
    this.found = [];
    this.callbacks.found([]);
    this.callbacks.state({ state: 'scanning' });
    void manager
      .startDeviceScan([SERVICE], { allowDuplicates: true }, (error, device) => {
        if (generation !== this.generation || !this.scanning) return;
        if (error) {
          this.scanning = false;
          this.callbacks.state({ state: 'disconnected', error: 'Setup required: allow Bluetooth for XORR and turn it on' });
          return;
        }
        if (!device) return;
        this.found = upsertPad(this.found, {
          id: device.id,
          name: device.localName ?? device.name ?? 'xorrpad',
          rssi: device.rssi ?? null,
          seenAt: Date.now(),
        });
      })
      .catch(() => undefined);
    clearInterval(this.sweep);
    this.sweep = setInterval(() => {
      if (generation !== this.generation) return;
      this.found = freshPads(this.found, Date.now());
      this.callbacks.found(this.found);
    }, 700);
  }

  private async haltScan(): Promise<boolean> {
    clearInterval(this.sweep);
    const was = this.scanning;
    this.scanning = false;
    if (was) await this.manager?.stopDeviceScan().catch(() => undefined);
    return was;
  }

  /** Stop listing pads (leaving the screen). A connected pad stays connected. */
  async stopScan(report = true): Promise<void> {
    clearTimeout(this.radioTimer);
    this.radioWatch?.remove();
    this.radioWatch = undefined;
    const was = await this.haltScan();
    if (was && report && !this.device) this.callbacks.state({ state: 'disconnected' });
  }

  /** Connect to a listed pad, then wait for the passkey pairing to finish. */
  async choose(id: string): Promise<void> {
    const manager = this.manager;
    const pad = this.found.find((p) => p.id === id);
    if (!manager || !pad) return;
    await this.stopScan(false);
    const generation = ++this.generation;
    this.callbacks.state({ state: 'connecting', device: pad.name, rssi: pad.rssi });
    try {
      let device = await manager.connectToDevice(id, { requestMTU: 247, timeout: 10000 });
      if (generation !== this.generation) {
        await device.cancelConnection().catch(() => undefined);
        return;
      }
      this.device = device;
      device = await device.discoverAllServicesAndCharacteristics();
      if (generation !== this.generation) return;
      this.device = device;
      this.listen(device, pad.name, generation);
    } catch {
      if (generation === this.generation) await this.fail('Setup required: the pad did not accept the connection; move closer and try again');
    }
  }

  private listen(device: Device, name: string, generation: number) {
    this.hello = false;
    this.disconnect = device.onDisconnected(() => {
      void this.fail('Setup required: the pad disconnected; pair it again');
    });
    this.monitor = device.monitorCharacteristicForService(SERVICE, TX, (error, characteristic) => {
      if (generation !== this.generation) return;
      if (error) {
        void this.fail(this.hello ? 'Setup required: reconnect the pad' : 'Setup required: pairing was not finished; enter the code the pad shows');
        return;
      }
      if (!characteristic?.value) return;
      clearTimeout(this.idle);
      this.idle = setTimeout(() => {
        void this.fail('Setup required: pad link timed out; reconnect');
      }, 15000);
      try {
        for (const { record, bytes } of this.framer.feed(Buffer.from(characteristic.value, 'base64'))) {
          if (record.type === 'hello') {
            this.hello = true;
            this.callbacks.state({ state: 'connected', firmware: String(record.fw), device: String(record.device), rssi: device.rssi });
          }
          this.callbacks.record(record, bytes);
        }
      } catch {
        void this.fail('Setup required: reconnect after an invalid pad record');
      }
    });
    // Subscribing starts the pad's passkey pairing; the phone asks for the six digits on the pad's screen.
    this.callbacks.state({ state: 'pairing', device: name, rssi: device.rssi });
    this.idle = setTimeout(() => {
      void this.fail('Setup required: pairing timed out; enter the code the pad shows when your phone asks');
    }, 60000);
    clearInterval(this.rssiTimer);
    this.rssiTimer = setInterval(() => {
      void device
        .readRSSI()
        .then((read) => {
          if (generation === this.generation && this.hello) this.callbacks.signal(read.rssi ?? null);
        })
        .catch(() => undefined);
    }, 4000);
    // The pad sends its own hello every five seconds once paired; a ping asks for one now.
    void this.write(encodeRecord({ v: 1, type: 'ping' })).catch(() => undefined);
  }

  write(bytes: Uint8Array): Promise<void> {
    const device = this.device,
      generation = this.generation;
    if (!device) return Promise.reject(new Error('Setup required: connect the pad'));
    if (this.queued + bytes.length > 65536) return Promise.reject(new Error('Pad write buffer overflow'));
    this.queued += bytes.length;
    const operation = this.tail
      .then(async () => {
        for (const chunk of chunkBytes(bytes, device.mtu)) {
          if (generation !== this.generation) throw new Error('Pad disconnected; input was not replayed');
          await device.writeCharacteristicWithResponseForService(SERVICE, RX, Buffer.from(chunk).toString('base64'));
        }
      })
      .catch(async (error) => {
        if (generation === this.generation && this.hello) await this.fail('Setup required: reconnect after a Bluetooth write failure');
        throw error;
      })
      .finally(() => {
        this.queued -= bytes.length;
      });
    this.tail = operation.catch(() => undefined);
    return operation;
  }

  private async fail(error: string) {
    const generation = this.generation + 1;
    await this.stop();
    if (generation === this.generation) this.callbacks.state({ state: 'disconnected', error });
  }

  async stop(): Promise<void> {
    this.generation++;
    clearTimeout(this.idle);
    clearInterval(this.rssiTimer);
    await this.stopScan(false);
    this.framer.reset();
    this.monitor?.remove();
    this.disconnect?.remove();
    this.monitor = undefined;
    this.disconnect = undefined;
    this.hello = false;
    const device = this.device;
    this.device = undefined;
    await device?.cancelConnection().catch(() => undefined);
    this.callbacks.state({ state: 'disconnected' });
  }
}
