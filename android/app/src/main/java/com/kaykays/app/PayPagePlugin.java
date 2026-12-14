package com.kaykays.app;

import android.content.ActivityNotFoundException;
import android.content.Intent;
import android.net.Uri;
import android.os.Bundle;
import com.getcapacitor.Plugin;
import com.getcapacitor.PluginCall;
import com.getcapacitor.PluginMethod;
import com.getcapacitor.annotation.CapacitorPlugin;

/**
 * Opens Paystack's page over the app (a Custom Tab of the phone's browser) and closes it when the
 * payment is settled. Used by src/core/native/payPage.ts.
 */
@CapacitorPlugin(name = "PayPage")
public class PayPagePlugin extends Plugin {

    /** A browser that gets this extra opens the page as a Custom Tab inside this app's task. */
    private static final String CUSTOM_TAB_SESSION = "android.support.customtabs.extra.SESSION";

    @PluginMethod
    public void open(PluginCall call) {
        String url = call.getString("url", "");
        if (url == null || !url.startsWith("https://")) {
            call.reject("Only a secure page can be opened.");
            return;
        }
        Intent intent = new Intent(Intent.ACTION_VIEW, Uri.parse(url));
        Bundle extras = new Bundle();
        extras.putBinder(CUSTOM_TAB_SESSION, null);
        intent.putExtras(extras);
        try {
            getActivity().startActivity(intent);
            call.resolve();
        } catch (ActivityNotFoundException e) {
            call.reject("This phone has no browser to open the payment page.");
        }
    }

    /** Back to the app: closes the payment page sitting above it. Does nothing when the app is in front. */
    @PluginMethod
    public void close(PluginCall call) {
        Intent intent = new Intent(getContext(), MainActivity.class);
        intent.addFlags(Intent.FLAG_ACTIVITY_CLEAR_TOP | Intent.FLAG_ACTIVITY_SINGLE_TOP);
        getActivity().startActivity(intent);
        call.resolve();
    }
}
