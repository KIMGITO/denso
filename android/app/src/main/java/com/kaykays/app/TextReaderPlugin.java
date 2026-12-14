package com.kaykays.app;

import android.graphics.Bitmap;
import android.graphics.BitmapFactory;
import android.util.Base64;
import com.getcapacitor.JSArray;
import com.getcapacitor.JSObject;
import com.getcapacitor.Plugin;
import com.getcapacitor.PluginCall;
import com.getcapacitor.PluginMethod;
import com.getcapacitor.annotation.CapacitorPlugin;
import com.google.mlkit.vision.common.InputImage;
import com.google.mlkit.vision.text.Text;
import com.google.mlkit.vision.text.TextRecognition;
import com.google.mlkit.vision.text.TextRecognizer;
import com.google.mlkit.vision.text.latin.TextRecognizerOptions;
import java.util.concurrent.ExecutorService;
import java.util.concurrent.Executors;

/**
 * Reads the words in a picture on the phone (Google ML Kit), so a product code written on paper
 * can be scanned at the till. The reader ships inside the app: free, offline, nothing is sent.
 *
 * read({ image: base64 JPEG/PNG }) resolves { lines: string[] }.
 */
@CapacitorPlugin(name = "TextReader")
public class TextReaderPlugin extends Plugin {

    private final ExecutorService worker = Executors.newSingleThreadExecutor();
    private TextRecognizer reader;

    private synchronized TextRecognizer reader() {
        if (reader == null) reader = TextRecognition.getClient(TextRecognizerOptions.DEFAULT_OPTIONS);
        return reader;
    }

    @PluginMethod
    public void read(PluginCall call) {
        String image = call.getString("image");
        if (image == null || image.isEmpty()) {
            call.reject("No picture was given.");
            return;
        }
        worker.execute(() -> {
            try {
                String data = image.contains(",") ? image.substring(image.indexOf(',') + 1) : image;
                byte[] bytes = Base64.decode(data, Base64.DEFAULT);
                Bitmap bitmap = BitmapFactory.decodeByteArray(bytes, 0, bytes.length);
                if (bitmap == null) {
                    call.reject("Could not read the picture.");
                    return;
                }
                reader()
                    .process(InputImage.fromBitmap(bitmap, 0))
                    .addOnSuccessListener(worker, text -> {
                        JSArray lines = new JSArray();
                        for (Text.TextBlock block : text.getTextBlocks()) {
                            for (Text.Line line : block.getLines()) lines.put(line.getText());
                        }
                        JSObject out = new JSObject();
                        out.put("lines", lines);
                        call.resolve(out);
                    })
                    .addOnFailureListener(worker, e -> call.reject("Could not read the picture."))
                    .addOnCompleteListener(worker, task -> bitmap.recycle());
            } catch (Throwable t) {
                call.reject("Could not read the picture.");
            }
        });
    }

    @Override
    protected void handleOnDestroy() {
        worker.shutdown();
        if (reader != null) reader.close();
    }
}
