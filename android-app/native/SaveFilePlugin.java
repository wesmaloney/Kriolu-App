package app.kriolu.learn;

import android.app.Activity;
import android.content.ActivityNotFoundException;
import android.content.ContentResolver;
import android.content.Intent;
import android.net.Uri;
import android.provider.DocumentsContract;
import androidx.activity.result.ActivityResult;
import com.getcapacitor.Plugin;
import com.getcapacitor.PluginCall;
import com.getcapacitor.PluginMethod;
import com.getcapacitor.annotation.ActivityCallback;
import com.getcapacitor.annotation.CapacitorPlugin;
import java.io.File;
import java.io.FileInputStream;
import java.io.IOException;
import java.io.InputStream;
import java.io.OutputStream;

/**
 * "Save to this phone" for a file the page has just written to the app's cache (the progress backup). Opens Android's own
 * save screen, where the person picks the folder (Downloads, Drive...), and copies the file there. Needs no permission.
 * The page passes only the file's name, never its contents: Android keeps a copy of a waiting call while the save screen
 * is open and closes the app when that copy is too big. Copied into the Android project by scripts/patch-android.js.
 */
@CapacitorPlugin(name = "SaveFile")
public class SaveFilePlugin extends Plugin {

    @PluginMethod
    public void save(PluginCall call) {
        File source = cacheFile(call);
        if (source == null) {
            call.reject("The file to save was not found", "NOT_FOUND");
            return;
        }
        Intent intent = new Intent(Intent.ACTION_CREATE_DOCUMENT);
        intent.addCategory(Intent.CATEGORY_OPENABLE);
        intent.setType("application/json");
        intent.putExtra(Intent.EXTRA_TITLE, source.getName());
        try {
            startActivityForResult(call, intent, "saved");
        } catch (ActivityNotFoundException e) {
            call.reject("This phone has no save screen", "UNAVAILABLE");
        }
    }

    @ActivityCallback
    private void saved(PluginCall call, ActivityResult result) {
        if (call == null) return;
        Uri target = result.getData() == null ? null : result.getData().getData();
        if (result.getResultCode() != Activity.RESULT_OK || target == null) {
            call.reject("Save canceled", "CANCELED");
            return;
        }
        // Not on the main thread: the chosen folder can be online (Drive)
        getBridge().execute(() -> copy(call, target));
    }

    private void copy(PluginCall call, Uri target) {
        File source = cacheFile(call);
        ContentResolver resolver = getContext().getContentResolver();
        try {
            if (source == null) throw new IOException("The file to save was not found");
            try (InputStream in = new FileInputStream(source); OutputStream out = resolver.openOutputStream(target)) {
                if (out == null) throw new IOException("The chosen folder cannot be written to");
                byte[] buffer = new byte[16384];
                for (int n; (n = in.read(buffer)) > 0;) out.write(buffer, 0, n);
            }
            source.delete();   // the page may be gone by now (Android can close it behind the save screen)
            call.resolve();
        } catch (IOException | RuntimeException e) {
            // Do not leave an empty or half-written backup behind that looks like a good one
            try {
                DocumentsContract.deleteDocument(resolver, target);
            } catch (Exception ignored) {}
            call.reject("Could not write the file: " + e.getMessage(), "FAILED");
        }
    }

    // Only a file directly inside the app's cache folder: a name, never a path
    private File cacheFile(PluginCall call) {
        String name = call.getString("name", "");
        if (name.isEmpty() || !name.equals(new File(name).getName())) return null;
        File file = new File(getContext().getCacheDir(), name);
        return file.isFile() ? file : null;
    }
}
