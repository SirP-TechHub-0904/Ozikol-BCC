import { Injectable } from '@angular/core';
import { BehaviorSubject } from 'rxjs';
import { ApiService } from './api.service';

export interface PlatformAlertTone {
  id: string;
  name: string;
  slug: string;
  category: string;
  description?: string;
  fileUrl: string;
  contentType?: string;
  fileSizeBytes?: number;
  isDefaultForCategory: boolean;
}

export interface AlertSoundPreference {
  eventKey: string;
  masterAlertToneId: string | null;
  isEnabled: boolean;
  repeatMode: 'Once' | 'RepeatUntilAcknowledged';
  repeatIntervalSeconds: number;
  volumePercent: number;
}

export interface IncomingOrderAlert {
  id: string;
  orderNumber: string;
  pickupCode?: string;
  customerName: string;
  fulfillmentType: string;
  totalAmount: number;
  currencySymbol: string;
  receivedAt: Date;
}

/**
 * Platform-wide reusable audio alert and device-ringing engine.
 * Consumes Ozikol Central's shared alert tones (Cloudflare R2) and per-tenant event preferences
 * for Store Orders, Workforce Shifts, Chat, Support Tickets, and Forms.
 */
@Injectable({ providedIn: 'root' })
export class PlatformAlertAudioService {
  private readonly MUTE_STORAGE_KEY = 'ozikol_device_alert_muted';

  private audioCtx: AudioContext | null = null;
  private activeHtmlAudio: HTMLAudioElement | null = null;
  private repeatTimer: any = null;
  private catalogLoaded = false;

  public tones$ = new BehaviorSubject<PlatformAlertTone[]>([]);
  public preferences$ = new BehaviorSubject<Record<string, AlertSoundPreference>>({});
  public audioUnlocked$ = new BehaviorSubject<boolean>(false);
  public deviceMuted$ = new BehaviorSubject<boolean>(false);
  public isRinging$ = new BehaviorSubject<boolean>(false);
  public activeOrderAlerts$ = new BehaviorSubject<IncomingOrderAlert[]>([]);

  constructor(private api: ApiService) {
    try {
      this.deviceMuted$.next(localStorage.getItem(this.MUTE_STORAGE_KEY) === 'true');
    } catch {}

    this.attachAutoplayUnlockListeners();
  }

  private attachAutoplayUnlockListeners(): void {
    const unlock = () => {
      this.unlockAudio();
      window.removeEventListener('pointerdown', unlock, true);
      window.removeEventListener('keydown', unlock, true);
    };
    window.addEventListener('pointerdown', unlock, true);
    window.addEventListener('keydown', unlock, true);
  }

  /**
   * Unlocks the browser audio context on user gesture so incoming orders can ring immediately.
   */
  public unlockAudio(): void {
    try {
      if (!this.audioCtx) {
        const Ctx = window.AudioContext || (window as any).webkitAudioContext;
        if (Ctx) this.audioCtx = new Ctx();
      }
      if (this.audioCtx && this.audioCtx.state === 'suspended') {
        this.audioCtx.resume().catch(() => {});
      }
      this.audioUnlocked$.next(true);
    } catch {
      this.audioUnlocked$.next(true);
    }
  }

  /**
   * Loads active Central alert tones and the current tenant's event sound preferences.
   */
  public loadCatalog(force = false): void {
    if (this.catalogLoaded && !force) return;
    this.api.get<any>('AlertTonesApi/catalog').subscribe({
      next: (res) => {
        this.catalogLoaded = true;
        const tones: PlatformAlertTone[] = Array.isArray(res?.data?.tones) ? res.data.tones : [];
        const prefsList: AlertSoundPreference[] = Array.isArray(res?.data?.preferences) ? res.data.preferences : [];
        const prefMap: Record<string, AlertSoundPreference> = {};
        for (const p of prefsList) {
          if (p?.eventKey) prefMap[p.eventKey] = p;
        }
        this.tones$.next(tones);
        this.preferences$.next(prefMap);
      },
      error: () => {}
    });
  }

  public getPreference(eventKey: string): AlertSoundPreference {
    const existing = this.preferences$.value[eventKey];
    if (existing) return existing;
    return {
      eventKey,
      masterAlertToneId: null,
      isEnabled: true,
      repeatMode: eventKey === 'StoreNewOrder' ? 'RepeatUntilAcknowledged' : 'Once',
      repeatIntervalSeconds: 8,
      volumePercent: 90
    };
  }

  public updateCachedPreference(pref: AlertSoundPreference): void {
    const current = { ...this.preferences$.value };
    current[pref.eventKey] = pref;
    this.preferences$.next(current);
  }

  public toggleDeviceMute(): boolean {
    const next = !this.deviceMuted$.value;
    this.deviceMuted$.next(next);
    try {
      localStorage.setItem(this.MUTE_STORAGE_KEY, String(next));
    } catch {}
    if (next) {
      this.stopAudioLoop();
    }
    return next;
  }

  public async requestDesktopNotificationPermission(): Promise<boolean> {
    if (typeof Notification === 'undefined') return false;
    if (Notification.permission === 'granted') return true;
    try {
      const perm = await Notification.requestPermission();
      return perm === 'granted';
    } catch {
      return false;
    }
  }

  /**
   * Plays a one-shot preview of a Central alert tone URL (or the built-in chime when null).
   */
  public previewTone(fileUrl: string | null, volumePercent = 90): void {
    this.unlockAudio();
    this.stopCurrentPlayback();
    this.playSoundOnce(fileUrl, volumePercent);
  }

  /**
   * Triggers a real-time alert for any platform event key (e.g. "StoreNewOrder", "WorkforceShiftAlert").
   */
  public triggerAlert(eventKey: string, payload?: any): void {
    if (!this.catalogLoaded) {
      this.loadCatalog();
    }

    const pref = this.getPreference(eventKey);

    // Queue incoming order alerts into the persistent floating banner
    if (eventKey === 'StoreNewOrder' && payload) {
      const alert: IncomingOrderAlert = {
        id: payload.id || payload.Id || payload.orderNumber || String(Date.now()),
        orderNumber: payload.orderNumber || payload.OrderNumber || 'NEW ORDER',
        pickupCode: payload.pickupCode || payload.PickupCode,
        customerName: payload.customerName || payload.CustomerName || 'Customer',
        fulfillmentType: payload.fulfillmentType || payload.FulfillmentType || 'ClickAndCollect',
        totalAmount: Number(payload.totalAmount ?? payload.TotalAmount ?? 0),
        currencySymbol: payload.currencySymbol || '',
        receivedAt: new Date()
      };
      const existing = this.activeOrderAlerts$.value.filter(a => a.id !== alert.id);
      this.activeOrderAlerts$.next([alert, ...existing]);

      this.trySendBrowserNotification(
        `New Order ${alert.orderNumber}`,
        `${alert.customerName} · ${alert.currencySymbol}${alert.totalAmount.toFixed(2)} (${alert.fulfillmentType === 'ClickAndCollect' ? 'Pickup' : 'Delivery'})`
      );
    }

    if (!pref.isEnabled || this.deviceMuted$.value) {
      return;
    }

    const toneUrl = this.resolveToneUrl(eventKey, pref);
    this.playSoundOnce(toneUrl, pref.volumePercent);

    if (pref.repeatMode === 'RepeatUntilAcknowledged') {
      this.startRepeatLoop(toneUrl, pref.volumePercent, Math.max(4, pref.repeatIntervalSeconds || 8));
    }
  }

  public acknowledgeOrderAlert(orderId: string): void {
    const remaining = this.activeOrderAlerts$.value.filter(a => a.id !== orderId);
    this.activeOrderAlerts$.next(remaining);
    if (remaining.length === 0) {
      this.stopAudioLoop();
    }
  }

  public silenceAll(): void {
    this.stopAudioLoop();
  }

  public dismissAllOrderAlerts(): void {
    this.activeOrderAlerts$.next([]);
    this.stopAudioLoop();
  }

  private resolveToneUrl(eventKey: string, pref: AlertSoundPreference): string | null {
    const tones = this.tones$.value;
    if (pref.masterAlertToneId) {
      const exact = tones.find(t => t.id === pref.masterAlertToneId);
      if (exact?.fileUrl) return exact.fileUrl;
    }

    const category = eventKey.startsWith('Store')
      ? 'Order'
      : eventKey.startsWith('Workforce')
        ? 'Shift'
        : eventKey.startsWith('Chat')
          ? 'Chat'
          : eventKey.startsWith('Support')
            ? 'Support'
            : 'General';

    const catDefault = tones.find(t => t.category === category && t.isDefaultForCategory)
      || tones.find(t => t.category === category)
      || tones.find(t => t.category === 'General' && t.isDefaultForCategory);

    return catDefault?.fileUrl || null;
  }

  private startRepeatLoop(fileUrl: string | null, volumePercent: number, intervalSec: number): void {
    this.stopAudioLoop();
    this.isRinging$.next(true);
    this.repeatTimer = setInterval(() => {
      if (this.deviceMuted$.value || this.activeOrderAlerts$.value.length === 0) {
        this.stopAudioLoop();
        return;
      }
      this.playSoundOnce(fileUrl, volumePercent);
    }, intervalSec * 1000);
  }

  private stopAudioLoop(): void {
    if (this.repeatTimer) {
      clearInterval(this.repeatTimer);
      this.repeatTimer = null;
    }
    this.stopCurrentPlayback();
    this.isRinging$.next(false);
  }

  private stopCurrentPlayback(): void {
    if (this.activeHtmlAudio) {
      try {
        this.activeHtmlAudio.pause();
        this.activeHtmlAudio.currentTime = 0;
      } catch {}
      this.activeHtmlAudio = null;
    }
  }

  private playSoundOnce(fileUrl: string | null, volumePercent: number): void {
    const vol = Math.max(0.1, Math.min(1, (Number(volumePercent) || 90) / 100));

    if (fileUrl) {
      try {
        this.stopCurrentPlayback();
        const audio = new Audio(fileUrl);
        audio.volume = vol;
        this.activeHtmlAudio = audio;
        audio.play().catch(() => {
          this.playBuiltInBellFallback(vol);
        });
        return;
      } catch {
        this.playBuiltInBellFallback(vol);
        return;
      }
    }

    this.playBuiltInBellFallback(vol);
  }

  /**
   * Built-in clear triple-chime Web Audio fallback so orders always ring even before
   * custom MP3/WAV tones are uploaded in Ozikol Central.
   */
  private playBuiltInBellFallback(volume: number): void {
    try {
      this.unlockAudio();
      if (!this.audioCtx) return;
      if (this.audioCtx.state === 'suspended') {
        this.audioCtx.resume().catch(() => {});
      }

      const now = this.audioCtx.currentTime;
      const notes = [
        { freq: 880, start: 0.0, dur: 0.22 },
        { freq: 1174.66, start: 0.2, dur: 0.24 },
        { freq: 1318.51, start: 0.42, dur: 0.38 }
      ];

      for (const n of notes) {
        const osc = this.audioCtx.createOscillator();
        const gain = this.audioCtx.createGain();
        osc.type = 'triangle';
        osc.frequency.setValueAtTime(n.freq, now + n.start);
        gain.gain.setValueAtTime(0.001, now + n.start);
        gain.gain.linearRampToValueAtTime(Math.min(0.45, volume * 0.4), now + n.start + 0.02);
        gain.gain.exponentialRampToValueAtTime(0.001, now + n.start + n.dur);
        osc.connect(gain);
        gain.connect(this.audioCtx.destination);
        osc.start(now + n.start);
        osc.stop(now + n.start + n.dur + 0.02);
      }
    } catch {}
  }

  private trySendBrowserNotification(title: string, body: string): void {
    try {
      if (typeof Notification !== 'undefined' && Notification.permission === 'granted' && document.hidden) {
        new Notification(title, { body });
      }
    } catch {}
  }
}
