package com.movievibe.app;

import android.content.pm.ActivityInfo;
import android.graphics.Color;
import android.os.Bundle;

import com.getcapacitor.BridgeActivity;

public class MainActivity extends BridgeActivity {

    @Override
    public void onCreate(Bundle savedInstanceState) {
        registerPlugin(MovieVibeNativePlugin.class);
        super.onCreate(savedInstanceState);

        // Единый APK: на ТВ интерфейс всегда ландшафтный, на телефоне — как решит пользователь.
        setRequestedOrientation(
                DeviceMode.isTelevision(this)
                        ? ActivityInfo.SCREEN_ORIENTATION_LANDSCAPE
                        : ActivityInfo.SCREEN_ORIENTATION_UNSPECIFIED);

        // Тёмная подложка вместо белой вспышки при старте и поворотах экрана.
        getWindow().setBackgroundDrawableResource(android.R.color.black);
        if (getBridge() != null && getBridge().getWebView() != null) {
            getBridge().getWebView().setBackgroundColor(Color.BLACK);
        }
    }
}
