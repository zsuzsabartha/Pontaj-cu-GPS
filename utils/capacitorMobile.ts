import { Capacitor } from '@capacitor/core';
import { App as CapApp } from '@capacitor/app';
import { Browser } from '@capacitor/browser';
import { LocalNotifications } from '@capacitor/local-notifications';
import { SQLService } from '../services/sqlService';

export const isNativeAndroidApp = (): boolean =>
    typeof window !== 'undefined' && Capacitor.isNativePlatform() && Capacitor.getPlatform() === 'android';

export interface MobileUpdateStatus {
    hasUpdate: boolean;
    latestVersionName: string;
    apkUrl: string;
    releaseNotes?: string;
}

/**
 * Checks whether a newer signed Android APK is published on the PontajSmart portal.
 */
export async function checkMobileAppUpdate(): Promise<MobileUpdateStatus | null> {
    if (!isNativeAndroidApp()) return null;
    try {
        const [info, remote] = await Promise.all([
            CapApp.getInfo(),
            SQLService.getMobileVersion()
        ]);
        const localCode = parseInt(String(info.build || '0'), 10) || 0;
        if (!remote?.apkAvailable || !remote.versionCode) return null;
        return {
            hasUpdate: remote.versionCode > localCode,
            latestVersionName: remote.versionName || String(remote.versionCode),
            apkUrl: remote.apkUrl.startsWith('http') ? remote.apkUrl : `https://apps.bioeel.ro${remote.apkUrl}`,
            releaseNotes: remote.releaseNotes
        };
    } catch {
        return null;
    }
}

/**
 * Opens the self-service APK download URL using the system browser on Android or a new tab on web.
 */
export async function openApkDownload(url: string): Promise<void> {
    if (isNativeAndroidApp()) {
        await Browser.open({ url });
    } else if (typeof window !== 'undefined') {
        window.open(url, '_blank', 'noopener,noreferrer');
    }
}

/**
 * Schedules an immediate local notification on native Android (e.g. geofence entry/exit confirmation).
 */
export async function sendNativeLocalNotification(title: string, body: string): Promise<void> {
    if (!isNativeAndroidApp()) return;
    try {
        const perm = await LocalNotifications.checkPermissions();
        if (perm.display !== 'granted') {
            const req = await LocalNotifications.requestPermissions();
            if (req.display !== 'granted') return;
        }
        await LocalNotifications.schedule({
            notifications: [
                {
                    id: Math.floor(Date.now() % 2147483647),
                    title,
                    body,
                    schedule: { at: new Date(Date.now() + 250) }
                }
            ]
        });
    } catch {
        // Ignore notification errors so clocking flow is never blocked
    }
}
