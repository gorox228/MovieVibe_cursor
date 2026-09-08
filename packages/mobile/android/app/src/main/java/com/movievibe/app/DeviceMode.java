package com.movievibe.app;

import android.app.UiModeManager;
import android.content.Context;
import android.content.pm.PackageManager;
import android.content.res.Configuration;

/**
 * Определение типа устройства для единого APK.
 *
 * UiModeManager — основной признак: система сама сообщает, что работает в
 * телевизионном режиме. Флаги PackageManager нужны как запасной вариант для
 * дешёвых TV-боксов, где UiModeManager иногда возвращает NORMAL.
 */
final class DeviceMode {

    private DeviceMode() {
    }

    static boolean isTelevision(Context context) {
        UiModeManager uiModeManager = (UiModeManager) context.getSystemService(Context.UI_MODE_SERVICE);
        if (uiModeManager != null
                && uiModeManager.getCurrentModeType() == Configuration.UI_MODE_TYPE_TELEVISION) {
            return true;
        }

        PackageManager packageManager = context.getPackageManager();
        return packageManager.hasSystemFeature(PackageManager.FEATURE_LEANBACK)
                || packageManager.hasSystemFeature("android.software.leanback_only")
                || packageManager.hasSystemFeature("android.hardware.type.television");
    }

    static boolean hasTouchscreen(Context context) {
        return context.getPackageManager().hasSystemFeature(PackageManager.FEATURE_TOUCHSCREEN);
    }
}
