package com.kaykays.app;

import android.Manifest;
import android.app.DownloadManager;
import android.content.ActivityNotFoundException;
import android.content.ClipData;
import android.content.ContentResolver;
import android.content.ContentValues;
import android.content.Intent;
import android.content.pm.PackageManager;
import android.media.MediaScannerConnection;
import android.net.Uri;
import android.os.Build;
import android.os.Environment;
import android.provider.MediaStore;
import android.util.Base64;
import androidx.core.content.FileProvider;
import com.getcapacitor.JSObject;
import com.getcapacitor.PermissionState;
import com.getcapacitor.Plugin;
import com.getcapacitor.PluginCall;
import com.getcapacitor.PluginMethod;
import com.getcapacitor.annotation.CapacitorPlugin;
import com.getcapacitor.annotation.Permission;
import com.getcapacitor.annotation.PermissionCallback;
import java.io.File;
import java.io.FileOutputStream;
import java.io.IOException;
import java.io.OutputStream;

/**
 * Saves a file the app made into the phone's own Downloads folder, then opens it, shares it,
 * sends it on WhatsApp or shows the folder. Used by src/core/native/FileService.ts.
 */
@CapacitorPlugin(
    name = "SavedFiles",
    permissions = { @Permission(alias = "storage", strings = { Manifest.permission.WRITE_EXTERNAL_STORAGE }) }
)
public class SavedFilesPlugin extends Plugin {

    private static final String WHATSAPP = "com.whatsapp";
    private static final String WHATSAPP_BUSINESS = "com.whatsapp.w4b";

    @PluginMethod
    public void save(PluginCall call) {
        // Android 10+ needs no permission to add to Downloads; older phones ask once.
        if (Build.VERSION.SDK_INT < Build.VERSION_CODES.Q && getPermissionState("storage") != PermissionState.GRANTED) {
            requestPermissionForAlias("storage", call, "storageAnswered");
            return;
        }
        write(call);
    }

    @PermissionCallback
    private void storageAnswered(PluginCall call) {
        if (getPermissionState("storage") == PermissionState.GRANTED) write(call);
        else call.reject("Allow storage for this app to save files.");
    }

    private void write(PluginCall call) {
        String name = call.getString("name", "");
        String mime = call.getString("mime", "application/octet-stream");
        String data = call.getString("data");
        if (data == null || name == null || !name.matches("[A-Za-z0-9_-][A-Za-z0-9._-]{0,119}")) {
            call.reject("That file can't be saved.");
            return;
        }
        execute(() -> {
            try {
                byte[] bytes = Base64.decode(data, Base64.DEFAULT);
                Uri uri = Build.VERSION.SDK_INT >= Build.VERSION_CODES.Q ? toMediaStore(name, mime, bytes) : toFolder(name, mime, bytes);
                JSObject out = new JSObject();
                out.put("uri", uri.toString());
                call.resolve(out);
            } catch (Exception e) {
                call.reject("The file could not be saved. Check the space left on the phone.", e);
            }
        });
    }

    @android.annotation.TargetApi(Build.VERSION_CODES.Q)
    private Uri toMediaStore(String name, String mime, byte[] bytes) throws IOException {
        ContentResolver resolver = getContext().getContentResolver();
        ContentValues values = new ContentValues();
        values.put(MediaStore.Downloads.DISPLAY_NAME, name);
        values.put(MediaStore.Downloads.MIME_TYPE, mime);
        values.put(MediaStore.Downloads.RELATIVE_PATH, Environment.DIRECTORY_DOWNLOADS);
        values.put(MediaStore.Downloads.IS_PENDING, 1);
        Uri uri = resolver.insert(MediaStore.Downloads.EXTERNAL_CONTENT_URI, values);
        if (uri == null) throw new IOException("No place in Downloads");
        try (OutputStream out = resolver.openOutputStream(uri)) {
            if (out == null) throw new IOException("Downloads can't be written");
            out.write(bytes);
        } catch (IOException e) {
            resolver.delete(uri, null, null);
            throw e;
        }
        values.clear();
        values.put(MediaStore.Downloads.IS_PENDING, 0);
        resolver.update(uri, values, null, null);
        return uri;
    }

    private Uri toFolder(String name, String mime, byte[] bytes) throws IOException {
        File dir = Environment.getExternalStoragePublicDirectory(Environment.DIRECTORY_DOWNLOADS);
        if (!dir.exists() && !dir.mkdirs()) throw new IOException("No Downloads folder");
        int dot = name.lastIndexOf('.');
        String stem = dot > 0 ? name.substring(0, dot) : name;
        String ext = dot > 0 ? name.substring(dot) : "";
        File file = new File(dir, name);
        for (int i = 1; file.exists(); i++) file = new File(dir, stem + "-" + i + ext);
        try (FileOutputStream out = new FileOutputStream(file)) {
            out.write(bytes);
        }
        MediaScannerConnection.scanFile(getContext(), new String[] { file.getAbsolutePath() }, new String[] { mime }, null);
        return FileProvider.getUriForFile(getContext(), getContext().getPackageName() + ".fileprovider", file);
    }

    /** The saved file's link, or null (after rejecting) when it isn't one. */
    private Uri savedUri(PluginCall call) {
        Uri uri = Uri.parse(call.getString("uri", ""));
        if ("content".equals(uri.getScheme())) return uri;
        call.reject("That file can't be opened.");
        return null;
    }

    @PluginMethod
    public void open(PluginCall call) {
        Uri uri = savedUri(call);
        if (uri == null) return;
        Intent view = new Intent(Intent.ACTION_VIEW);
        view.setDataAndType(uri, call.getString("mime", "*/*"));
        view.addFlags(Intent.FLAG_GRANT_READ_URI_PERMISSION);
        start(call, view, "No app on this phone opens this kind of file.");
    }

    @PluginMethod
    public void share(PluginCall call) {
        Uri uri = savedUri(call);
        if (uri == null) return;
        if (!Boolean.TRUE.equals(call.getBoolean("whatsapp", false))) {
            start(call, chooser(send(call, uri, null)), "Nothing on this phone can share it.");
            return;
        }
        boolean personal = installed(WHATSAPP);
        boolean business = installed(WHATSAPP_BUSINESS);
        if (!personal && !business) {
            call.reject("WhatsApp is not on this phone.");
            return;
        }
        if (personal && business) {
            Intent pick = chooser(send(call, uri, WHATSAPP));
            pick.putExtra(Intent.EXTRA_INITIAL_INTENTS, new Intent[] { send(call, uri, WHATSAPP_BUSINESS) });
            start(call, pick, "WhatsApp did not open.");
            return;
        }
        start(call, send(call, uri, personal ? WHATSAPP : WHATSAPP_BUSINESS), "WhatsApp did not open.");
    }

    @PluginMethod
    public void showFolder(PluginCall call) {
        start(call, new Intent(DownloadManager.ACTION_VIEW_DOWNLOADS), "Open the Files app, then Downloads.");
    }

    private Intent send(PluginCall call, Uri uri, String app) {
        Intent send = new Intent(Intent.ACTION_SEND);
        send.setType(call.getString("mime", "*/*"));
        send.putExtra(Intent.EXTRA_STREAM, uri);
        String text = call.getString("text", "");
        if (text != null && !text.isEmpty()) send.putExtra(Intent.EXTRA_TEXT, text);
        // The clip carries the read permission through the share menu.
        send.setClipData(ClipData.newRawUri("", uri));
        send.addFlags(Intent.FLAG_GRANT_READ_URI_PERMISSION);
        if (app != null) send.setPackage(app);
        return send;
    }

    private Intent chooser(Intent intent) {
        Intent chooser = Intent.createChooser(intent, null);
        chooser.addFlags(Intent.FLAG_GRANT_READ_URI_PERMISSION);
        return chooser;
    }

    /** Needs the app listed under queries in AndroidManifest.xml. */
    private boolean installed(String app) {
        try {
            getContext().getPackageManager().getPackageInfo(app, 0);
            return true;
        } catch (PackageManager.NameNotFoundException e) {
            return false;
        }
    }

    private void start(PluginCall call, Intent intent, String ifNone) {
        try {
            getActivity().startActivity(intent);
            call.resolve();
        } catch (ActivityNotFoundException e) {
            call.reject(ifNone);
        }
    }
}
