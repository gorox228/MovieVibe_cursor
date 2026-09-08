package com.movievibe.app;

import com.getcapacitor.JSObject;
import com.getcapacitor.Plugin;
import com.getcapacitor.PluginCall;
import com.getcapacitor.PluginMethod;
import com.getcapacitor.annotation.CapacitorPlugin;

import java.net.Inet4Address;
import java.net.InetAddress;
import java.net.NetworkInterface;
import java.util.Collections;

/**
 * Небольшой мост между WebView и Android:
 *  - авторитетно сообщает, ТВ это или телефон (эвристики по user-agent ненадёжны);
 *  - отдаёт локальный IPv4 устройства, чтобы фронтенд знал, какую подсеть сканировать
 *    в поисках сервера MovieVibe.
 */
@CapacitorPlugin(name = "MovieVibeNative")
public class MovieVibeNativePlugin extends Plugin {

    @PluginMethod
    public void getDeviceInfo(PluginCall call) {
        JSObject result = new JSObject();
        result.put("isTV", DeviceMode.isTelevision(getContext()));
        result.put("hasTouchscreen", DeviceMode.hasTouchscreen(getContext()));
        result.put("lanIp", firstSiteLocalIpv4());
        call.resolve(result);
    }

    private static String firstSiteLocalIpv4() {
        try {
            for (NetworkInterface iface : Collections.list(NetworkInterface.getNetworkInterfaces())) {
                if (iface.isLoopback() || !iface.isUp()) {
                    continue;
                }
                for (InetAddress address : Collections.list(iface.getInetAddresses())) {
                    if (address instanceof Inet4Address && address.isSiteLocalAddress()) {
                        return address.getHostAddress();
                    }
                }
            }
        } catch (Exception ignored) {
            // Нет доступа к списку интерфейсов — фронтенд просто попросит ввести адрес вручную.
        }
        return null;
    }
}
